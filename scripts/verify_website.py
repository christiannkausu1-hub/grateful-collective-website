#!/usr/bin/env python3
"""Static release gate for THE GRATEFUL COLLECTIVE website."""
from __future__ import annotations

import json
import re
import subprocess
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit


REQUIRED_FILES = [
    "index.html",
    "gc-app-v1.js",
    "service-worker.js",
    "manifest.webmanifest",
    "gc-192.png",
    "gc-512.png",
    "gc-business-logo.png",
    "school-logo.jpg",
    "search-bar-repair.js",
]
CSS_URL_RE = re.compile(r"""url\(\s*['"]?([^)'"]+)['"]?\s*\)""", re.IGNORECASE)
CSS_IMPORT_RE = re.compile(
    r"""@import\s+["']([^"']+)["']""",
    re.IGNORECASE,
)
SERVICE_WORKER_ASSETS_RE = re.compile(
    r"\b(?:const|let|var)\s+GC_ASSETS\s*=\s*\[(?P<body>.*?)\]",
    re.IGNORECASE | re.DOTALL,
)
JS_STRING_RE = re.compile(r"""(['"])(?P<value>[^'"]*)\1""")


DOM_ID_DEFINITION_PATTERNS = (
    re.compile(r"""(?<![\w-])id\s*=\s*['"]([^'"]+)['"]""", re.IGNORECASE),
    re.compile(r"""\.id\s*=\s*['"]([^'"]+)['"]""", re.IGNORECASE),
    re.compile(r"""setAttribute\(\s*['"]id['"]\s*,\s*['"]([^'"]+)['"]""", re.IGNORECASE),
)
DOM_ID_REFERENCE_PATTERNS = (
    re.compile(r"""(?:document\.)?getElementById\(\s*['"]([A-Za-z][\w:.-]*)['"]\s*\)"""),
    re.compile(r"""\bbyId\(\s*['"]([A-Za-z][\w:.-]*)['"]\s*\)"""),
    re.compile(r"""\$\(\s*['"]([A-Za-z][\w:.-]*)['"]\s*\)"""),
    re.compile(r"""(?:document\.)?querySelector\(\s*['"]#([A-Za-z][\w:.-]*)['"]\s*\)"""),
)


def find_unresolved_dom_references(sources: list[str]) -> list[tuple[str, int]]:
    """Return advisory-only fixed DOM ID references with no literal definition."""
    combined = "\n".join(sources)
    defined: set[str] = set()
    for pattern in DOM_ID_DEFINITION_PATTERNS:
        defined.update(match.group(1) for match in pattern.finditer(combined))

    counts: dict[str, int] = {}
    for pattern in DOM_ID_REFERENCE_PATTERNS:
        for match in pattern.finditer(combined):
            ident = match.group(1)
            counts[ident] = counts.get(ident, 0) + 1

    return sorted(
        ((ident, count) for ident, count in counts.items() if ident not in defined),
        key=lambda item: (-item[1], item[0]),
    )


class PageParser(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=False)
        self.ids: set[str] = set()
        self.duplicates: set[str] = set()
        self.page_targets: list[str] = []
        self.references: list[str] = []
        self.srcsets: list[str] = []
        self.script_sources: list[str] = []
        self.fragment_references: list[str] = []
        self.label_references: list[str] = []
        self.aria_references: list[tuple[str, str]] = []
        self.inline_handlers: list[str] = []
        self.inline_style_attributes: list[str] = []
        self.inline_scripts: list[tuple[str, str]] = []
        self.inline_styles: list[str] = []
        self._script_type: str | None = None
        self._script_data: list[str] = []
        self._in_style = False
        self._style_data: list[str] = []

    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        ident = values.get("id")
        if ident:
            if ident in self.ids:
                self.duplicates.add(ident)
            self.ids.add(ident)

        page_target = (values.get("data-page") or "").strip()
        if page_target:
            self.page_targets.append(page_target)

        for key in ("src", "href", "poster"):
            value = values.get(key)
            if value:
                self.references.append(value)

        if values.get("srcset"):
            self.srcsets.append(values["srcset"])

        if tag.lower() == "a" and values.get("href"):
            link = urlsplit(values["href"])
            if not link.path and link.fragment:
                self.fragment_references.append(unquote(link.fragment))

        if tag.lower() == "label" and values.get("for"):
            self.label_references.append(values["for"])

        for key in (
            "aria-labelledby", "aria-describedby", "aria-controls",
            "aria-owns", "aria-flowto", "aria-details",
        ):
            value = values.get(key)
            if value:
                self.aria_references.extend((key, token) for token in value.split())

        for key, value in attrs:
            if key and key.lower().startswith("on") and value:
                self.inline_handlers.append(value)

        if values.get("style"):
            self.inline_style_attributes.append(values["style"])

        if tag.lower() == "script":
            if values.get("src"):
                self.script_sources.append(values["src"])
            script_type = (values.get("type") or "").strip().lower()
            if not values.get("src") and script_type not in (
                "application/json", "application/ld+json",
                "importmap", "speculationrules"
            ):
                self._script_type = script_type
                self._script_data = []

        if tag.lower() == "style":
            self._in_style = True
            self._style_data = []

    def handle_data(self, data):
        if self._script_type is not None:
            self._script_data.append(data)
        if self._in_style:
            self._style_data.append(data)

    def handle_endtag(self, tag):
        if tag.lower() == "script" and self._script_type is not None:
            body = "".join(self._script_data).strip()
            if body:
                self.inline_scripts.append((self._script_type, body))
            self._script_type = None
            self._script_data = []
        if tag.lower() == "style" and self._in_style:
            self.inline_styles.append("".join(self._style_data))
            self._in_style = False
            self._style_data = []


LIABILITY_MODULE_PATTERN = re.compile(
    r'<script\b(?=[^>]*\bid=["\']gc-liabilities-module-v1["\'])[^>]*>(?P<body>[\s\S]*?)</script\s*>',
    re.IGNORECASE,
)
LIABILITY_BUNDLE_SCRIPT_PATTERN = re.compile(
    r"/\*\s*GC bundle script \d+:\s*gc-liabilities-module-v1\s*\*/(?P<body>[\s\S]*?)(?=/\*\s*GC bundle script \d+:|$)",
    re.IGNORECASE,
)
LIABILITY_FORM_TEXTAREA_IDS = (
    "gcLiabilityTerms", "gcLiabilityNotes", "gcLiabilityPaymentNotes",
)
LIABILITY_LEGACY_NAV_RE_FOR_VERIFY = re.compile(
    r"nav\.textContent\s*=\s*(['\"])Liabilities\1\s*;",
    re.IGNORECASE,
)


def liability_module_markup_issues(html: str, app_bundle: str = "") -> list[str]:
    """Inspect the liabilities module in source HTML or its preserved app-bundle marker."""
    modules = [match.group("body") for match in LIABILITY_MODULE_PATTERN.finditer(html)]
    if not modules and app_bundle:
        modules = [
            match.group("body")
            for match in LIABILITY_BUNDLE_SCRIPT_PATTERN.finditer(app_bundle)
        ]
    if len(modules) != 1:
        return ["Liabilities module script is missing or duplicated."]

    body = modules[0]
    issues: list[str] = []
    for ident in LIABILITY_FORM_TEXTAREA_IDS:
        field = re.search(
            r'<textarea\b(?=[^>]*\bid=["\']' + re.escape(ident)
            + r'["\'])[^>]*?/\s*>',
            body,
            re.IGNORECASE,
        )
        if field:
            issues.append(f"Invalid self-closing textarea in liabilities module: {ident}")
        if not re.search(r'\bid=["\']' + re.escape(ident) + r'["\']', body, re.IGNORECASE):
            issues.append(f"Required liability form field is missing: {ident}")

    nav_html = re.search(
        r"""nav\.innerHTML\s*=\s*(['"])(?P<markup>.*?)\1""",
        body,
        re.DOTALL,
    )
    markup = nav_html.group("markup") if nav_html else ""
    if (
        not nav_html
        or "gc-side-icon" not in markup
        or "gc-side-label" not in markup
        or "⚖" not in markup
    ):
        issues.append("Liabilities navigation is missing its dedicated section icon or label.")
    if LIABILITY_LEGACY_NAV_RE_FOR_VERIFY.search(body):
        issues.append("Liabilities navigation uses textContent and would erase its section icon.")
    return issues



LOGIN_TOGGLE_LABEL_PATTERN = re.compile(
    r"<label\b(?P<attrs>[^>]*)>(?P<body>.*?)</label\s*>",
    re.IGNORECASE | re.DOTALL,
)
LOGIN_TOGGLE_INPUT_PATTERN = re.compile(
    r'<input\b(?=[^>]*\bid=["\']showLoginPassword["\'])(?=[^>]*\btype=["\']checkbox["\'])[^>]*>',
    re.IGNORECASE,
)
LOGIN_TOGGLE_STYLE_PATTERN = re.compile(r'\bstyle\s*=\s*(["\'])(?P<style>.*?)\1', re.IGNORECASE | re.DOTALL)
LOGIN_TOGGLE_MIN_HEIGHT_PATTERN = re.compile(r'(?<![\w-])min-height\s*:\s*([0-9]+(?:\.[0-9]+)?)px', re.IGNORECASE)


def login_password_toggle_markup_issues(html: str) -> list[str]:
    """Require a usable 32px label hit area for the password visibility checkbox."""
    labels = [
        match for match in LOGIN_TOGGLE_LABEL_PATTERN.finditer(html)
        if len(LOGIN_TOGGLE_INPUT_PATTERN.findall(match.group("body"))) == 1
    ]
    if len(labels) != 1:
        return ["Login SHOW PASSWORD checkbox must appear in exactly one label."]

    style = LOGIN_TOGGLE_STYLE_PATTERN.search(labels[0].group("attrs"))
    min_height = LOGIN_TOGGLE_MIN_HEIGHT_PATTERN.search(style.group("style")) if style else None
    if not min_height or float(min_height.group(1)) < 32:
        return ["Login SHOW PASSWORD label tap area is below 32px."]
    return []



DYNAMIC_PAGE_ID_PATTERN = re.compile(
    r"""(?:\.id\s*=\s*|\bid\s*:\s*)["']page-([^"']+)["']""",
    re.IGNORECASE,
)


def find_missing_navigation_targets(html: str) -> list[str]:
    """Find menu targets with no static page or literal dynamic page-section ID."""
    parser = PageParser()
    parser.feed(html)
    parser.close()
    available = {
        ident[len("page-"):]
        for ident in parser.ids
        if ident.startswith("page-")
    }
    available.update(DYNAMIC_PAGE_ID_PATTERN.findall(html))
    return sorted(set(parser.page_targets) - available)



LOGIN_FORM_FIELD_IDS = ("email", "password")


def login_form_label_issues(parser: PageParser) -> list[str]:
    """Require explicit label-for associations for the two login credential fields."""
    issues: list[str] = []
    for ident in LOGIN_FORM_FIELD_IDS:
        if ident not in parser.ids:
            issues.append(f"Login form field is missing: {ident}")
        elif ident not in parser.label_references:
            issues.append(f"Login form field is missing an associated label: {ident}")
    return issues



def inside(path: Path, root: Path) -> bool:
    try:
        path.resolve(strict=False).relative_to(root.resolve())
        return True
    except ValueError:
        return False


def local_file_reference(raw: str, source: Path, root: Path) -> str | None:
    raw = raw.strip()
    parts = urlsplit(raw)
    if parts.scheme or parts.netloc or parts.path.startswith("//") or not parts.path:
        return None
    decoded = unquote(parts.path)
    if not Path(decoded).suffix:
        return None
    target = root / decoded.lstrip("/") if decoded.startswith("/") else source.parent / decoded
    if not inside(target, root):
        return f"Path escapes repository: {raw}"
    if not target.is_file():
        return f"Missing local asset reference: {raw}"
    return None


def check_css(css: str, label: str, errors: list[str]) -> None:
    clean = re.sub(r"/\*.*?\*/", "", css, flags=re.S)
    if clean.count("{") != clean.count("}"):
        errors.append(f"{label}: unbalanced CSS braces")


def manifest_asset_references(data: object) -> list[str]:
    """Collect declared local-resource src paths from a parsed web manifest."""
    found: list[str] = []

    def visit(value: object) -> None:
        if isinstance(value, dict):
            for key, child in value.items():
                if key == "src" and isinstance(child, str):
                    found.append(child)
                else:
                    visit(child)
        elif isinstance(value, list):
            for child in value:
                visit(child)

    visit(data)
    return found


def service_worker_asset_references(source: str) -> list[str]:
    """Collect literal string entries from the static GC_ASSETS cache list."""
    match = SERVICE_WORKER_ASSETS_RE.search(source)
    if not match:
        return []

    return [
        item.group("value")
        for item in JS_STRING_RE.finditer(match.group("body"))
    ]


def main() -> int:
    root = Path(__file__).resolve().parents[1]
    errors: list[str] = []

    for name in REQUIRED_FILES:
        path = root / name
        if not path.is_file() or path.stat().st_size == 0:
            errors.append(f"Required file missing or empty: {name}")

    html_path = root / "index.html"
    parser = PageParser()
    if html_path.is_file():
        try:
            html = html_path.read_text(encoding="utf-8")
            parser.feed(html)
            parser.close()
        except Exception as exc:
            errors.append(f"HTML parser failed: {exc}")

        for issue in login_form_label_issues(parser):
            errors.append(issue)

        for issue in login_password_toggle_markup_issues(html):
            errors.append(issue)

        bundle_path = root / "gc-app-v1.js"
        app_bundle = bundle_path.read_text(encoding="utf-8") if bundle_path.is_file() else ""
        for issue in liability_module_markup_issues(html, app_bundle):
            errors.append(issue)

        for target in find_missing_navigation_targets(html):
            errors.append(f"Navigation target has no matching page section: {target}")

        for ident in sorted(parser.duplicates):
            errors.append(f"Duplicate HTML id: {ident}")

        for ident in parser.fragment_references:
            if ident not in parser.ids:
                errors.append(f"Broken same-page link fragment: #{ident}")

        for ident in parser.label_references:
            if ident not in parser.ids:
                errors.append(f"Label references missing HTML id: {ident}")

        for attribute, ident in parser.aria_references:
            if ident not in parser.ids:
                errors.append(f"{attribute} references missing HTML id: {ident}")

        for ref in parser.references:
            issue = local_file_reference(ref, html_path, root)
            if issue:
                errors.append(issue)

        for srcset in parser.srcsets:
            # Data URLs can contain commas. Skip these declarations rather than
            # applying a lossy comma split to an embedded image payload.
            if re.search(r"\bdata:", srcset, re.IGNORECASE):
                continue
            for candidate in srcset.split(","):
                url = candidate.strip().split(None, 1)[0] if candidate.strip() else ""
                if url:
                    issue = local_file_reference(url, html_path, root)
                    if issue:
                        errors.append(f"srcset: {issue}")

        for number, css in enumerate(parser.inline_styles, 1):
            check_css(css, f"Inline CSS block {number}", errors)
            for match in CSS_URL_RE.finditer(css):
                issue = local_file_reference(match.group(1), html_path, root)
                if issue:
                    errors.append(issue)
            for match in CSS_IMPORT_RE.finditer(css):
                issue = local_file_reference(match.group(1), html_path, root)
                if issue:
                    errors.append(f"CSS @import: {issue}")

        for number, css in enumerate(parser.inline_style_attributes, 1):
            check_css(css, f"Inline style attribute {number}", errors)
            for match in CSS_URL_RE.finditer(css):
                issue = local_file_reference(match.group(1), html_path, root)
                if issue:
                    errors.append(issue)
            for match in CSS_IMPORT_RE.finditer(css):
                issue = local_file_reference(match.group(1), html_path, root)
                if issue:
                    errors.append(f"CSS @import: {issue}")

    for css_path in sorted(root.glob("*.css")):
        css = css_path.read_text(encoding="utf-8")
        check_css(css, css_path.name, errors)
        for match in CSS_URL_RE.finditer(css):
            issue = local_file_reference(match.group(1), css_path, root)
            if issue:
                errors.append(f"{css_path.name}: {issue}")
        for match in CSS_IMPORT_RE.finditer(css):
            issue = local_file_reference(match.group(1), css_path, root)
            if issue:
                errors.append(f"{css_path.name} @import: {issue}")

    manifest = root / "manifest.webmanifest"
    manifest_refs: list[str] = []
    if manifest.is_file():
        try:
            manifest_data = json.loads(manifest.read_text(encoding="utf-8"))
            manifest_refs = manifest_asset_references(manifest_data)
            for raw_ref in manifest_refs:
                issue = local_file_reference(raw_ref, manifest, root)
                if issue:
                    errors.append(f"Manifest asset: {issue}")
        except Exception as exc:
            errors.append(f"Manifest JSON invalid: {exc}")

    service_worker = root / "service-worker.js"
    service_worker_refs: list[str] = []
    if service_worker.is_file():
        worker_source = service_worker.read_text(encoding="utf-8")
        service_worker_refs = service_worker_asset_references(worker_source)
        for raw_ref in service_worker_refs:
            issue = local_file_reference(raw_ref, service_worker, root)
            if issue:
                errors.append(f"Service worker precache asset: {issue}")

    node_files = sorted(root.glob("*.js"))
    source_texts = [html_path.read_text(encoding="utf-8")] if html_path.is_file() else []
    for raw_source in parser.script_sources:
        parts = urlsplit(raw_source)
        if parts.scheme or parts.netloc or parts.path.startswith("//") or not parts.path:
            continue
        candidate = root / unquote(parts.path).lstrip("/")
        if inside(candidate, root) and candidate.is_file() and candidate.suffix.lower() in (".js", ".mjs"):
            source_texts.append(candidate.read_text(encoding="utf-8"))
    unresolved_dom = find_unresolved_dom_references(source_texts)

    with tempfile.TemporaryDirectory(prefix="gc-js-check-") as temp:
        temp_root = Path(temp)
        for js_path in node_files:
            result = subprocess.run(
                ["node", "--check", str(js_path)],
                capture_output=True, text=True
            )
            if result.returncode:
                errors.append(
                    f"JavaScript syntax error in {js_path.name}: "
                    f"{result.stderr.strip() or result.stdout.strip()}"
                )

        for index, (script_type, body) in enumerate(parser.inline_scripts, 1):
            suffix = ".mjs" if script_type == "module" else ".js"
            temp_file = temp_root / f"inline-{index:03}{suffix}"
            temp_file.write_text(body + "\n", encoding="utf-8")
            result = subprocess.run(
                ["node", "--check", str(temp_file)],
                capture_output=True, text=True
            )
            if result.returncode:
                errors.append(
                    f"Inline JavaScript block {index} syntax error: "
                    f"{result.stderr.strip() or result.stdout.strip()}"
                )

        for index, handler in enumerate(parser.inline_handlers, 1):
            temp_file = temp_root / f"inline-handler-{index:03}.js"
            temp_file.write_text(
                "function __gc_inline_handler(event) {\n"
                + handler + "\n}\n",
                encoding="utf-8",
            )
            result = subprocess.run(
                ["node", "--check", str(temp_file)],
                capture_output=True, text=True
            )
            if result.returncode:
                errors.append(
                    f"Inline event handler {index} syntax error: "
                    f"{result.stderr.strip() or result.stdout.strip()}"
                )

    if errors:
        print("WEBSITE VERIFICATION FAILED")
        for issue in errors:
            print("FAIL:", issue)
        return 1

    print("WEBSITE VERIFICATION PASSED")
    print(f"Required assets checked: {len(REQUIRED_FILES)}")
    print(f"Root JavaScript files checked: {len(node_files)}")
    print(f"Inline JavaScript blocks checked: {len(parser.inline_scripts)}")
    print(f"HTML IDs checked: {len(parser.ids)}")
    print(f"Local HTML/CSS references checked: {len(parser.references)}")
    print(f"srcset attributes checked: {len(parser.srcsets)}")
    print(f"Manifest asset references checked: {len(manifest_refs)}")
    print(f"Service worker precache asset references checked: {len(service_worker_refs)}")
    print(f"Same-page link fragments checked: {len(parser.fragment_references)}")
    print(f"Label references checked: {len(parser.label_references)}")
    print(f"ARIA ID references checked: {len(parser.aria_references)}")
    print(f"Inline JavaScript event handlers checked: {len(parser.inline_handlers)}")
    print(f"Inline CSS blocks checked: {len(parser.inline_styles)}")
    print(f"Inline style attributes checked: {len(parser.inline_style_attributes)}")
    print(
        "Potential unresolved literal DOM references (advisory only): "
        f"{len(unresolved_dom)}"
    )
    for ident, count in unresolved_dom[:40]:
        print(f"WARN: DOM ID reference has no literal definition: {ident} (references: {count})")
    if len(unresolved_dom) > 40:
        print(f"WARN: {len(unresolved_dom) - 40} additional advisory DOM references omitted.")
    print("Manifest JSON is valid.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
