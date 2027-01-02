#!/usr/bin/env python3
"""Apply only deterministic repairs to known website defects and local asset references.

No persistent website assets or files are created or deleted. Temporary staging files
are used only during atomic replacement and are removed after success or failure.
No application logic, database source, credentials or business records are modified.
Only explicitly allow-listed deterministic repairs may change existing site files.
"""
from __future__ import annotations

import argparse
import json
import os
import posixpath
import re
import stat
import tempfile
from html.parser import HTMLParser
from pathlib import Path
from typing import Any
from urllib.parse import quote, unquote, urlsplit, urlunsplit


ATTRIBUTE_RE = re.compile(
    r"""(?P<name>\b(?:src|href|poster)\s*=\s*)(?P<quote>["'])(?P<url>[^"']*)(?P=quote)""",
    re.IGNORECASE,
)
CSS_URL_RE = re.compile(
    r"""url\(\s*(?P<quote>["']?)(?P<url>[^)'"]+)(?P=quote)\s*\)""",
    re.IGNORECASE,
)
CSS_IMPORT_RE = re.compile(
    r"""@import\s+(?P<quote>["'])(?P<url>[^"']+)(?P=quote)""",
    re.IGNORECASE,
)

STYLE_ATTRIBUTE_RE = re.compile(
    r"""\bstyle\s*=\s*(?P<quote>["'])(?P<css>.*?)(?P=quote)""",
    re.IGNORECASE | re.DOTALL,
)
SRCSET_ATTRIBUTE_RE = re.compile(
    r"""\bsrcset\s*=\s*(?P<quote>["'])(?P<images>.*?)(?P=quote)""",
    re.IGNORECASE | re.DOTALL,
)


def _inside_root(path: Path, root: Path) -> bool:
    try:
        path.resolve(strict=False).relative_to(root.resolve())
        return True
    except ValueError:
        return False



def _path_has_symlink_component(path: Path, root: Path) -> bool:
    """Return True if any existing component below root is a symlink."""
    root = root.resolve()
    candidate = path if path.is_absolute() else root / path
    try:
        relative = candidate.relative_to(root)
        current = root
        for part in relative.parts:
            current = current / part
            try:
                metadata = current.lstat()
            except FileNotFoundError:
                return False
            if stat.S_ISLNK(metadata.st_mode):
                return True
        return False
    except (OSError, ValueError):
        return True


def _is_safe_regular_file(path: Path, root: Path) -> bool:
    """Return True only for regular files reached without traversing symlinks."""
    root = root.resolve()
    candidate = path if path.is_absolute() else root / path
    try:
        relative = candidate.relative_to(root)
        current = root
        for part in relative.parts:
            current = current / part
            metadata = current.lstat()
            if stat.S_ISLNK(metadata.st_mode):
                return False
        return stat.S_ISREG(current.lstat().st_mode)
    except (OSError, ValueError):
        return False



def _require_safe_regular_file(path: Path, root: Path) -> None:
    """Fail closed before any repair helper reads a target file."""
    if not _is_safe_regular_file(path, root):
        raise OSError(f"Refusing to access an unsafe or non-regular repair target: {path}")


def _write_text_atomic(path: Path, text: str, root: Path) -> None:
    """Atomically replace an existing in-root regular file without following symlinks.

    A temporary file is created beside the target so os.replace stays atomic on
    the same filesystem. Existing permission bits are preserved, and failed
    writes leave the original file untouched.
    """
    root = root.resolve()
    if path.is_symlink():
        raise OSError(f"Refusing to rewrite symlink: {path}")

    try:
        resolved = path.resolve(strict=True)
        resolved.relative_to(root)
    except (OSError, ValueError) as exc:
        raise OSError(f"Refusing to rewrite a file outside the repair root: {path}") from exc

    if not resolved.is_file():
        raise OSError(f"Refusing to rewrite a non-regular file: {path}")

    mode = stat.S_IMODE(resolved.stat().st_mode)
    descriptor, temporary_name = tempfile.mkstemp(
        prefix=f".{path.name}.",
        suffix=".tmp",
        dir=str(path.parent),
    )
    temporary = Path(temporary_name)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="") as stream:
            stream.write(text)
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(temporary, mode)
        os.replace(temporary, path)
    finally:
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass


def correct_reference(raw_url: str, source_file: Path, root: Path) -> str | None:
    """Return a corrected URL only for a unique case-insensitive path match."""
    raw_url = raw_url.strip()
    if not raw_url:
        return None

    parts = urlsplit(raw_url)
    if parts.scheme or parts.netloc or parts.path.startswith("//") or not parts.path:
        return None

    decoded_path = unquote(parts.path)
    if not Path(decoded_path).suffix:
        return None

    root = root.resolve()
    source_file = source_file.resolve()
    if not _inside_root(source_file, root):
        return None

    is_root_relative = decoded_path.startswith("/")
    start = root if is_root_relative else source_file.parent
    current = start
    changed = False

    for segment in decoded_path.replace("\\", "/").split("/"):
        if segment in ("", "."):
            continue
        if segment == "..":
            candidate = current / ".."
            if not _inside_root(candidate, root):
                return None
            current = candidate.resolve(strict=False)
            continue

        exact = current / segment
        if exact.exists():
            selected = exact
        else:
            try:
                matches = [
                    child for child in current.iterdir()
                    if child.name.casefold() == segment.casefold()
                ]
            except (OSError, NotADirectoryError):
                return None
            if len(matches) != 1:
                return None
            selected = matches[0]
            changed = True

        if not _inside_root(selected, root):
            return None
        current = selected

    target = current.resolve(strict=False)
    if not changed or not target.is_file() or not _inside_root(target, root):
        return None

    if is_root_relative:
        new_path = "/" + target.relative_to(root).as_posix()
    else:
        rel_source = source_file.parent.relative_to(root).as_posix()
        rel_target = target.relative_to(root).as_posix()
        new_path = posixpath.relpath(rel_target, rel_source)
        if decoded_path.startswith("./") and not new_path.startswith("."):
            new_path = "./" + new_path

    encoded_path = quote(new_path, safe="/-._~")
    corrected = urlunsplit(("", "", encoded_path, parts.query, parts.fragment))
    return corrected if corrected != raw_url else None


class _HTMLReferences(HTMLParser):
    def __init__(self, text: str):
        super().__init__(convert_charrefs=False)
        self.line_offsets = [0]
        for match in re.finditer("\n", text):
            self.line_offsets.append(match.end())
        self.edits: list[tuple[int, int, str, str]] = []
        self._in_style = False

    def _collect_css_urls(self, css: str, offset: int, source_kind: str) -> None:
        for pattern, kind in (
            (CSS_URL_RE, source_kind),
            (CSS_IMPORT_RE, "css-import"),
        ):
            for match in pattern.finditer(css):
                raw_url = match.group("url")
                leading = len(raw_url) - len(raw_url.lstrip())
                trailing = len(raw_url) - len(raw_url.rstrip())
                start = offset + match.start("url") + leading
                end = offset + match.end("url") - trailing
                if start < end:
                    self.edits.append((start, end, raw_url.strip(), kind))

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        raw = self.get_starttag_text() or ""
        line, column = self.getpos()
        tag_offset = self.line_offsets[line - 1] + column
        for match in ATTRIBUTE_RE.finditer(raw):
            self.edits.append(
                (tag_offset + match.start("url"),
                 tag_offset + match.end("url"),
                 match.group("url"),
                 tag)
            )

        for match in STYLE_ATTRIBUTE_RE.finditer(raw):
            self._collect_css_urls(
                match.group("css"),
                tag_offset + match.start("css"),
                "inline-style-attribute",
            )

        for match in SRCSET_ATTRIBUTE_RE.finditer(raw):
            images = match.group("images")
            # Data URLs may contain commas, so skip the entire srcset rather than
            # risk splitting or rewriting embedded image payloads.
            if re.search(r"\bdata:", images, re.IGNORECASE):
                continue
            cursor = 0
            for candidate in images.split(","):
                url_match = re.search(r"\S+", candidate)
                if url_match:
                    self.edits.append((
                        tag_offset + match.start("images") + cursor + url_match.start(),
                        tag_offset + match.start("images") + cursor + url_match.end(),
                        url_match.group(0),
                        "srcset",
                    ))
                cursor += len(candidate) + 1

        if tag.lower() == "style":
            self._in_style = True

    def handle_data(self, data: str) -> None:
        if self._in_style:
            line, column = self.getpos()
            offset = self.line_offsets[line - 1] + column
            self._collect_css_urls(data, offset, "inline-style-block")

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "style":
            self._in_style = False


def repair_html_file(path: Path, root: Path) -> list[dict[str, str]]:
    _require_safe_regular_file(path, root)
    text = path.read_text(encoding="utf-8")
    parser = _HTMLReferences(text)
    parser.feed(text)
    parser.close()

    replacements: list[tuple[int, int, str]] = []
    report: list[dict[str, str]] = []
    for start, end, old_url, tag in parser.edits:
        new_url = correct_reference(old_url, path, root)
        if new_url:
            replacements.append((start, end, new_url))
            report.append({
                "file": path.relative_to(root).as_posix(),
                "tag": tag,
                "from": old_url,
                "to": new_url,
            })

    for start, end, new_url in sorted(replacements, reverse=True):
        text = text[:start] + new_url + text[end:]

    if replacements:
        _write_text_atomic(path, text, root)
    return report


class _HTMLIdReferences(HTMLParser):
    """Collect literal ID definitions and same-page/accessibility ID references."""

    REFERENCE_ATTRIBUTES = {
        "href", "for", "aria-labelledby", "aria-describedby",
        "aria-controls", "aria-owns", "aria-flowto", "aria-details",
    }
    ATTRIBUTE_VALUE_RE = re.compile(
        r"""(?P<name>\b[a-z_:][-a-z0-9_:.]*?)\s*=\s*(?P<quote>["'])(?P<value>.*?)(?P=quote)""",
        re.IGNORECASE | re.DOTALL,
    )

    def __init__(self, text: str):
        super().__init__(convert_charrefs=False)
        self.line_offsets = [0]
        for match in re.finditer("\\n", text):
            self.line_offsets.append(match.end())
        self.ids: list[str] = []
        self.references: list[tuple[int, int, str, str]] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        raw = self.get_starttag_text() or ""
        line, column = self.getpos()
        tag_offset = self.line_offsets[line - 1] + column

        for match in self.ATTRIBUTE_VALUE_RE.finditer(raw):
            name = match.group("name").lower()
            value = match.group("value")
            value_start = tag_offset + match.start("value")

            if name == "id":
                self.ids.append(value)
                continue
            if name not in self.REFERENCE_ATTRIBUTES:
                continue

            if name == "href":
                if not value.startswith("#") or len(value) < 2:
                    continue
                fragment = unquote(value[1:])
                if re.fullmatch(r"[A-Za-z][\w:.-]*", fragment):
                    self.references.append((
                        value_start + 1,
                        value_start + len(value),
                        fragment,
                        name,
                    ))
                continue

            tokens = list(re.finditer(r"\S+", value))
            if name == "for" and len(tokens) != 1:
                continue
            for token in tokens:
                raw_token = token.group(0)
                if re.fullmatch(r"[A-Za-z][\w:.-]*", raw_token):
                    self.references.append((
                        value_start + token.start(),
                        value_start + token.end(),
                        raw_token,
                        name,
                    ))


def repair_html_id_references(
    path: Path, root: Path, dry_run: bool = False
) -> list[dict[str, str]]:
    """Correct case-only broken local ID references when the target is unique.

    This is limited to same-page fragment links, label-for references, and
    accessibility IDREF/IDREFS attributes. It never guesses a destination.
    """
    _require_safe_regular_file(path, root)
    source = path.read_text(encoding="utf-8")
    parser = _HTMLIdReferences(source)
    parser.feed(source)
    parser.close()

    by_casefold: dict[str, list[str]] = {}
    for ident in parser.ids:
        by_casefold.setdefault(ident.casefold(), []).append(ident)

    replacements: list[tuple[int, int, str]] = []
    report: list[dict[str, str]] = []
    for start, end, old_ident, attribute in parser.references:
        if old_ident in parser.ids:
            continue
        candidates = by_casefold.get(old_ident.casefold(), [])
        if len(candidates) != 1:
            continue
        new_ident = candidates[0]
        if new_ident == old_ident:
            continue
        replacements.append((start, end, new_ident))
        report.append({
            "file": path.relative_to(root).as_posix(),
            "tag": f"html-id-reference:{attribute}",
            "from": old_ident,
            "to": new_ident,
        })

    if replacements and not dry_run:
        updated = source
        for start, end, replacement in sorted(replacements, reverse=True):
            updated = updated[:start] + replacement + updated[end:]
        _write_text_atomic(path, updated, root)
    return report


def _known_module_block_pattern(path: Path, script_id: str) -> re.Pattern[str]:
    """Locate one allow-listed module in legacy HTML or the extracted app bundle."""
    if path.name == "gc-app-v1.js" and path.suffix.lower() == ".js":
        return re.compile(
            r"/\*\s*GC bundle script \d+:\s*"
            + re.escape(script_id)
            + r"\s*\*/(?P<body>[\s\S]*?)(?=/\*\s*GC bundle script \d+:|$)",
            re.IGNORECASE,
        )
    return re.compile(
        r'<script\b(?=[^>]*\bid=["\']'
        + re.escape(script_id)
        + r'["\'])[^>]*>(?P<body>[\s\S]*?)</script\s*>',
        re.IGNORECASE,
    )


def repair_expense_escape_helper(
    path: Path, root: Path, dry_run: bool = False
) -> list[dict[str, str]]:
    """Restore only known, local HTML-escaping helpers in their owning scripts.

    Rules are tied to exact script IDs, helper names, call sites, and insertion
    anchors. They do not attempt to repair arbitrary JavaScript or infer logic.
    """
    _require_safe_regular_file(path, root)
    text = path.read_text(encoding="utf-8")
    rules = (
        {
            "script_id": "gc-expenses-upgrade",
            "helper_name": "escv",
            "anchor": re.compile(r"const \$=id=>document\.getElementById\(id\);"),
            "helper": "\n const escv=v=>String(v??'').replace(/[&<>\"']/g,c=>"
                "({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"
                "\"'\":'&#39;'}[c]));",
        },
        {
            "script_id": "gc-company-report-enhancements-script",
            "helper_name": "escv",
            "anchor": re.compile(r"const \$=id=>document\.getElementById\(id\);"),
            "helper": "\n const escv=v=>String(v??'').replace(/[&<>\"']/g,c=>"
                "({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"
                "\"'\":'&#39;'}[c]));",
        },
        {
            "script_id": "gc-phase4-keyboard-print-usability-js",
            "helper_name": "escapeHTML",
            "anchor": re.compile(r"['\"]use strict['\"];"),
            "helper": "\n function escapeHTML(value){return String(value??'').replace(/[&<>\"']/g,ch=>"
                "({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"
                "\"'\":'&#39;'}[ch]))}",
        },
        {
            "script_id": "gc-phase6-bulk-record-management-js",
            "helper_name": "escapeHTML",
            "anchor": re.compile(r"window\.gcPhase6BulkRecordManagementInstalled=true;"),
            "helper": "\n const escapeHTML=value=>String(value??'').replace(/[&<>\"']/g,ch=>"
                "({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"
                "\"'\":'&#39;'}[ch]));",
        },
    )

    fixes: list[dict[str, str]] = []
    for rule in rules:
        script_id = rule["script_id"]
        pattern = _known_module_block_pattern(path, script_id)
        matches = list(pattern.finditer(text))
        if len(matches) != 1:
            continue
        match = matches[0]

        body = match.group("body")
        helper_name = rule["helper_name"]
        if not re.search(r"\b" + re.escape(helper_name) + r"\s*\(", body):
            continue
        if re.search(
            r"\b(?:const|let|var)\s+" + re.escape(helper_name)
            + r"\b|\bfunction\s+" + re.escape(helper_name) + r"\s*\(",
            body,
        ):
            continue

        anchor = rule["anchor"].search(body)
        if not anchor:
            continue

        if not dry_run:
            repaired_body = body[:anchor.end()] + rule["helper"] + body[anchor.end():]
            text = (
                text[:match.start("body")]
                + repaired_body
                + text[match.end("body"):]
            )

        fixes.append({
            "file": path.relative_to(root).as_posix(),
            "tag": "known-script-helper",
            "from": f"{script_id}: missing local {helper_name} helper",
            "to": f"{script_id}: local HTML escaping helper restored",
        })

    if fixes and not dry_run:
        _write_text_atomic(path, text, root)
    return fixes


MANIFEST_ASSET_KEY = "src"
GC_ASSETS_RE = re.compile(
    r"(?P<prefix>\b(?:const|let|var)\s+GC_ASSETS\s*=\s*\[)"
    r"(?P<body>[\s\S]*?)(?P<suffix>\])",
    re.IGNORECASE,
)
JS_STRING_RE = re.compile(r"""(?P<quote>['"])(?P<url>[^'"]*)(?P=quote)""")


def repair_manifest_file(
    path: Path, root: Path, dry_run: bool = False
) -> list[dict[str, str]]:
    """Correct uniquely matched local asset paths in manifest src entries."""
    _require_safe_regular_file(path, root)
    try:
        data = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError):
        return []

    report: list[dict[str, str]] = []

    def visit(value: Any) -> None:
        if isinstance(value, dict):
            for key, child in value.items():
                if key == MANIFEST_ASSET_KEY and isinstance(child, str):
                    new_url = correct_reference(child, path, root)
                    if new_url:
                        value[key] = new_url
                        report.append({
                            "file": path.relative_to(root).as_posix(),
                            "tag": "manifest-src",
                            "from": child,
                            "to": new_url,
                        })
                else:
                    visit(child)
        elif isinstance(value, list):
            for child in value:
                visit(child)

    visit(data)
    if report and not dry_run:
        _write_text_atomic(path, json.dumps(data, indent=2, ensure_ascii=False) + "\n", root)
    return report


def repair_service_worker_file(
    path: Path, root: Path, dry_run: bool = False
) -> list[dict[str, str]]:
    """Correct uniquely matched local paths inside the static GC_ASSETS list only."""
    _require_safe_regular_file(path, root)
    source = path.read_text(encoding="utf-8")
    declaration = GC_ASSETS_RE.search(source)
    if not declaration:
        return []

    body = declaration.group("body")
    replacements: list[tuple[int, int, str]] = []
    report: list[dict[str, str]] = []
    for match in JS_STRING_RE.finditer(body):
        old_url = match.group("url")
        new_url = correct_reference(old_url, path, root)
        if not new_url:
            continue
        replacements.append((match.start("url"), match.end("url"), new_url))
        report.append({
            "file": path.relative_to(root).as_posix(),
            "tag": "service-worker-precache",
            "from": old_url,
            "to": new_url,
        })

    if replacements and not dry_run:
        updated_body = body
        for start, end, new_url in sorted(replacements, reverse=True):
            updated_body = updated_body[:start] + new_url + updated_body[end:]
        updated = (
            source[:declaration.start("body")]
            + updated_body
            + source[declaration.end("body"):]
        )
        _write_text_atomic(path, updated, root)
    return report



SCRIPT_SRC_RE = re.compile(
    r"""<script\b[^>]*\bsrc\s*=\s*(?P<quote>["'])(?P<url>.*?)(?P=quote)[^>]*>""",
    re.IGNORECASE | re.DOTALL,
)


def repair_app_bundle_precache(
    index_path: Path, service_worker_path: Path, root: Path, dry_run: bool = False
) -> list[dict[str, str]]:
    """Keep the uniquely referenced cached app bundle in the service-worker precache.

    The source URL is taken from the one local gc-app-v1.js script tag in index.html.
    A missing entry is appended; a stale query/version for the same bundle path is
    updated. Ambiguous references and unsafe/missing files are left untouched.
    """
    _require_safe_regular_file(index_path, root)
    _require_safe_regular_file(service_worker_path, root)
    html = index_path.read_text(encoding="utf-8")
    script_urls = [
        match.group("url")
        for match in SCRIPT_SRC_RE.finditer(html)
        if Path(urlsplit(match.group("url")).path).name == "gc-app-v1.js"
    ]
    if len(script_urls) != 1:
        return []

    app_url = script_urls[0]
    parts = urlsplit(app_url)
    if parts.scheme or parts.netloc or parts.path.startswith("//") or not parts.path:
        return []
    if Path(unquote(parts.path)).name != "gc-app-v1.js":
        return []

    app_path = (
        root / unquote(parts.path).lstrip("/")
        if parts.path.startswith("/")
        else index_path.parent / unquote(parts.path)
    )
    if not _inside_root(app_path, root) or not _is_safe_regular_file(app_path, root):
        return []

    source = service_worker_path.read_text(encoding="utf-8")
    declarations = list(GC_ASSETS_RE.finditer(source))
    if len(declarations) != 1:
        return []
    declaration = declarations[0]
    body = declaration.group("body")
    bundle_entries = [
        match for match in JS_STRING_RE.finditer(body)
        if Path(urlsplit(match.group("url")).path).name == "gc-app-v1.js"
    ]
    if len(bundle_entries) > 1:
        return []

    if len(bundle_entries) == 1:
        entry = bundle_entries[0]
        old_url = entry.group("url")
        if old_url == app_url:
            return []
        updated_body = (
            body[:entry.start("url")] + app_url + body[entry.end("url"):]
        )
        old_description = old_url
    else:
        quote_char = JS_STRING_RE.search(body).group("quote") if JS_STRING_RE.search(body) else "'"
        existing = body.rstrip()
        separator = "" if not existing or existing.endswith(",") else ","
        updated_body = existing + separator + "\n  " + quote_char + app_url + quote_char + "\n"
        old_description = "gc-app-v1.js missing from GC_ASSETS"

    if not dry_run:
        updated = (
            source[:declaration.start("body")]
            + updated_body
            + source[declaration.end("body"):]
        )
        _write_text_atomic(service_worker_path, updated, root)

    return [{
        "file": service_worker_path.relative_to(root).as_posix(),
        "tag": "service-worker-app-bundle-precache",
        "from": old_description,
        "to": app_url,
    }]


def css_unmatched_open_braces(source: str) -> int | None:
    """Count safe trailing CSS block closures, ignoring strings and comments.

    Return None when a closing brace is already unmatched or a string/comment is
    unterminated. Only a positive depth is eligible for automatic correction.
    """
    depth = 0
    quote: str | None = None
    escaped = False
    in_comment = False
    index = 0

    while index < len(source):
        char = source[index]
        following = source[index + 1] if index + 1 < len(source) else ""

        if in_comment:
            if char == "*" and following == "/":
                in_comment = False
                index += 2
                continue
            index += 1
            continue

        if quote is not None:
            if escaped:
                escaped = False
            elif char == "\\":
                escaped = True
            elif char == quote:
                quote = None
            index += 1
            continue

        if char == "/" and following == "*":
            in_comment = True
            index += 2
            continue
        if char in ("'", '"'):
            quote = char
        elif char == "{":
            depth += 1
        elif char == "}":
            depth -= 1
            if depth < 0:
                return None
        index += 1

    if quote is not None or in_comment:
        return None
    return depth


def repair_css_file(path: Path, root: Path) -> list[dict[str, str]]:
    _require_safe_regular_file(path, root)
    text = path.read_text(encoding="utf-8")
    report: list[dict[str, str]] = []

    def replace(match: re.Match[str]) -> str:
        old_url = match.group("url").strip()
        new_url = correct_reference(old_url, path, root)
        if not new_url:
            return match.group(0)
        report.append({
            "file": path.relative_to(root).as_posix(),
            "tag": "css-url",
            "from": old_url,
            "to": new_url,
        })
        quote_char = match.group("quote")
        return "url(" + quote_char + new_url + quote_char + ")"

    updated = CSS_URL_RE.sub(replace, text)

    def replace_import(match: re.Match[str]) -> str:
        old_url = match.group("url").strip()
        new_url = correct_reference(old_url, path, root)
        if not new_url:
            return match.group(0)
        report.append({
            "file": path.relative_to(root).as_posix(),
            "tag": "css-import",
            "from": old_url,
            "to": new_url,
        })
        return "@import " + match.group("quote") + new_url + match.group("quote")

    updated = CSS_IMPORT_RE.sub(replace_import, updated)
    missing_closures = css_unmatched_open_braces(updated)
    if missing_closures and missing_closures > 0:
        updated = updated.rstrip() + "\n" + ("}\n" * missing_closures)
        report.append({
            "file": path.relative_to(root).as_posix(),
            "tag": "css-closing-braces",
            "from": f"{missing_closures} unclosed CSS block(s)",
            "to": f"{missing_closures} closing brace(s) appended",
        })
    if updated != text:
        _write_text_atomic(path, updated, root)
    return report



LIABILITY_MODULE_SCRIPT_RE = re.compile(
    r'<script\b(?=[^>]*\bid=["\']gc-liabilities-module-v1["\'])[^>]*>(?P<body>[\s\S]*?)</script\s*>',
    re.IGNORECASE,
)
LIABILITY_TEXTAREA_RE = re.compile(
    r'<textarea\b(?=[^>]*\bid=["\'](?:gcLiabilityTerms|gcLiabilityNotes|gcLiabilityPaymentNotes)["\'])[^>]*?/\s*>',
    re.IGNORECASE,
)
LIABILITY_LEGACY_NAV_RE = re.compile(
    r"nav\.textContent\s*=\s*(['\"])Liabilities\1\s*;\s*"
    r"nav\.removeAttribute\(\s*(['\"])id\2\s*\)\s*;"
)
LIABILITY_NAV_WITH_ICON = (
    "nav.innerHTML='<span aria-hidden=\"true\" class=\"gc-side-icon\">⚖</span>"
    "<span class=\"gc-side-label\">Liabilities</span>';nav.removeAttribute('id');"
)


def repair_known_liability_module_markup(
    path: Path, root: Path, dry_run: bool = False
) -> list[dict[str, str]]:
    """Repair only the known liabilities module's invalid textareas and erased nav icon."""
    _require_safe_regular_file(path, root)
    source = path.read_text(encoding="utf-8")
    module_pattern = _known_module_block_pattern(path, "gc-liabilities-module-v1")
    modules = list(module_pattern.finditer(source))
    if len(modules) != 1:
        return []

    module = modules[0]
    body = module.group("body")
    fixes: list[dict[str, str]] = []

    def close_textarea(match: re.Match[str]) -> str:
        tag = match.group(0)
        ident = re.search(r"""\bid=["']([^"']+)["']""", tag, re.IGNORECASE)
        field = ident.group(1) if ident else "known liability field"
        fixes.append({
            "file": path.relative_to(root).as_posix(),
            "tag": "liability-textarea-html",
            "from": f"{field}: self-closing textarea",
            "to": f"{field}: explicitly closed textarea",
        })
        return tag[:tag.rfind("/")].rstrip() + "></textarea>"

    updated_body = LIABILITY_TEXTAREA_RE.sub(close_textarea, body)

    def restore_nav(match: re.Match[str]) -> str:
        fixes.append({
            "file": path.relative_to(root).as_posix(),
            "tag": "liability-navigation-icon",
            "from": "Liabilities navigation replaced with plain text",
            "to": "Liabilities navigation restored with section icon and label",
        })
        return LIABILITY_NAV_WITH_ICON

    updated_body = LIABILITY_LEGACY_NAV_RE.sub(restore_nav, updated_body)

    if fixes and not dry_run:
        updated = (
            source[:module.start("body")]
            + updated_body
            + source[module.end("body"):]
        )
        _write_text_atomic(path, updated, root)
    return fixes


LOGIN_AUTH_FORM_RE = re.compile(
    r'<form\b(?=[^>]*\bid=["\']authForm["\'])[^>]*>(?P<body>[\s\S]*?)</form\s*>',
    re.IGNORECASE,
)
LOGIN_FIELD_LABEL_RULES = (
    ("Email address", "email"),
    ("Password", "password"),
)
LOGIN_FIELD_INPUT_RE = re.compile(
    r'<input\b(?=[^>]*\bid=["\'](?P<ident>email|password)["\'])[^>]*>',
    re.IGNORECASE,
)


def repair_login_form_label_associations(
    path: Path, root: Path, dry_run: bool = False
) -> list[dict[str, str]]:
    """Link only the exact Email address and Password labels in the auth form."""
    _require_safe_regular_file(path, root)
    source = path.read_text(encoding="utf-8")
    forms = list(LOGIN_AUTH_FORM_RE.finditer(source))
    if len(forms) != 1:
        return []

    form = forms[0]
    body = form.group("body")
    fixes: list[dict[str, str]] = []
    updated_body = body

    for label_text, control_id in LOGIN_FIELD_LABEL_RULES:
        inputs = [
            match for match in LOGIN_FIELD_INPUT_RE.finditer(updated_body)
            if match.group("ident").lower() == control_id
        ]
        label_pattern = re.compile(
            r'<label(?P<attrs>[^>]*)>(?P<content>\s*'
            + re.escape(label_text)
            + r'\s*)</label\s*>',
            re.IGNORECASE,
        )
        labels = list(label_pattern.finditer(updated_body))
        if len(inputs) != 1 or len(labels) != 1:
            continue

        label = labels[0]
        existing_for = re.search(r'\bfor\s*=\s*(["\'])(.*?)\1', label.group("attrs"), re.IGNORECASE)
        if existing_for:
            if existing_for.group(2) == control_id:
                continue
            continue

        new_label = (
            "<label" + label.group("attrs") + f' for="{control_id}">'
            + label.group("content") + "</label>"
        )
        updated_body = updated_body[:label.start()] + new_label + updated_body[label.end():]
        fixes.append({
            "file": path.relative_to(root).as_posix(),
            "tag": "login-form-label-association",
            "from": f"{label_text}: label not associated with #{control_id}",
            "to": f"{label_text}: label for={control_id}",
        })

    if fixes and not dry_run:
        updated = (
            source[:form.start("body")]
            + updated_body
            + source[form.end("body"):]
        )
        _write_text_atomic(path, updated, root)
    return fixes


LOGIN_TOGGLE_LABEL_RE = re.compile(r"<label\b(?P<attrs>[^>]*)>(?P<body>.*?)</label\s*>", re.IGNORECASE | re.DOTALL)
LOGIN_TOGGLE_INPUT_RE = re.compile(
    r'<input\b(?=[^>]*\bid=["\']showLoginPassword["\'])(?=[^>]*\btype=["\']checkbox["\'])[^>]*>',
    re.IGNORECASE,
)
LOGIN_TOGGLE_STYLE_RE = re.compile(r'\bstyle\s*=\s*(["\'])(?P<style>.*?)\1', re.IGNORECASE | re.DOTALL)
LOGIN_TOGGLE_MIN_HEIGHT_RE = re.compile(r'(?<![\w-])min-height\s*:\s*([0-9]+(?:\.[0-9]+)?)px', re.IGNORECASE)


def repair_login_password_toggle_hit_area(
    path: Path, root: Path, dry_run: bool = False
) -> list[dict[str, str]]:
    """Ensure the exact login password-visibility label has a 32px tap height."""
    _require_safe_regular_file(path, root)
    source = path.read_text(encoding="utf-8")
    candidates = [
        match for match in LOGIN_TOGGLE_LABEL_RE.finditer(source)
        if len(LOGIN_TOGGLE_INPUT_RE.findall(match.group("body"))) == 1
    ]
    if len(candidates) != 1:
        return []

    label = candidates[0]
    attrs = label.group("attrs")
    style = LOGIN_TOGGLE_STYLE_RE.search(attrs)
    if style:
        current_height = LOGIN_TOGGLE_MIN_HEIGHT_RE.search(style.group("style"))
        if current_height and float(current_height.group(1)) >= 32:
            return []
        if current_height:
            new_style = LOGIN_TOGGLE_MIN_HEIGHT_RE.sub("min-height:32px", style.group("style"), count=1)
        else:
            new_style = style.group("style").rstrip().rstrip(";") + ";min-height:32px"
        quote_char = style.group(1)
        new_attribute = f"style={quote_char}{new_style}{quote_char}"
        new_attrs = attrs[:style.start()] + new_attribute + attrs[style.end():]
    else:
        new_attrs = attrs + ' style="min-height:32px"'

    opening_tag_end = source.find(">", label.start(), label.start() + len(attrs) + 20)
    if opening_tag_end < 0:
        return []
    opening_tag = source[label.start():opening_tag_end + 1]
    new_opening_tag = "<label" + new_attrs + ">"
    updated = source[:label.start()] + new_opening_tag + source[opening_tag_end + 1:]

    if updated == source:
        return []
    if not dry_run:
        _write_text_atomic(path, updated, root)
    return [{
        "file": path.relative_to(root).as_posix(),
        "tag": "login-password-toggle-hit-area",
        "from": "SHOW PASSWORD label tap height below 32px or unspecified",
        "to": "SHOW PASSWORD label minimum tap height set to 32px",
    }]


IMAGE_DIMENSION_SCAN_LIMIT = 1024 * 1024
JPEG_SOF_MARKERS = {
    0xC0, 0xC1, 0xC2, 0xC3, 0xC5, 0xC6, 0xC7,
    0xC9, 0xCA, 0xCB, 0xCD, 0xCE, 0xCF,
}


def _numeric_html_dimension(value: str | None) -> int | None:
    if value is None or not re.fullmatch(r"\s*[1-9]\d*\s*", value):
        return None
    try:
        return int(value.strip())
    except ValueError:
        return None


def _image_dimensions(path: Path, root: Path) -> tuple[int, int] | None:
    """Read intrinsic dimensions from safe local PNG, GIF or JPEG headers."""
    if not _is_safe_regular_file(path, root):
        return None
    try:
        with path.open("rb") as stream:
            data = stream.read(IMAGE_DIMENSION_SCAN_LIMIT)
    except OSError:
        return None

    if len(data) >= 24 and data[:8] == b"\x89PNG\r\n\x1a\n" and data[12:16] == b"IHDR":
        width = int.from_bytes(data[16:20], "big")
        height = int.from_bytes(data[20:24], "big")
        return (width, height) if width and height else None

    if len(data) >= 10 and data[:6] in (b"GIF87a", b"GIF89a"):
        width = int.from_bytes(data[6:8], "little")
        height = int.from_bytes(data[8:10], "little")
        return (width, height) if width and height else None

    if len(data) >= 30 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        chunk = data[12:16]
        if chunk == b"VP8X":
            width = 1 + int.from_bytes(data[24:27], "little")
            height = 1 + int.from_bytes(data[27:30], "little")
            return (width, height) if width and height else None
        if chunk == b"VP8 " and data[23:26] == b"\x9d\x01\x2a":
            width = int.from_bytes(data[26:28], "little") & 0x3FFF
            height = int.from_bytes(data[28:30], "little") & 0x3FFF
            return (width, height) if width and height else None
        if chunk == b"VP8L" and data[20:21] == b"\x2f" and len(data) >= 25:
            b1, b2, b3, b4 = data[21:25]
            width = 1 + (((b2 & 0x3F) << 8) | b1)
            height = 1 + (((b4 & 0x0F) << 10) | (b3 << 2) | ((b2 & 0xC0) >> 6))
            return (width, height) if width and height else None

    if len(data) >= 4 and data[:2] == b"\xff\xd8":
        index = 2
        while index + 4 <= len(data):
            if data[index] != 0xFF:
                index += 1
                continue
            while index < len(data) and data[index] == 0xFF:
                index += 1
            if index >= len(data):
                break
            marker = data[index]
            index += 1
            if marker in (0xD8, 0xD9, 0x01) or 0xD0 <= marker <= 0xD7:
                continue
            if index + 2 > len(data):
                break
            segment_length = int.from_bytes(data[index:index + 2], "big")
            if segment_length < 2:
                break
            if marker in JPEG_SOF_MARKERS:
                if index + 7 > len(data):
                    break
                height = int.from_bytes(data[index + 3:index + 5], "big")
                width = int.from_bytes(data[index + 5:index + 7], "big")
                return (width, height) if width and height else None
            index += segment_length
    return None


def _local_image_path(raw_url: str, source: Path, root: Path) -> Path | None:
    parts = urlsplit(raw_url.strip())
    if parts.scheme or parts.netloc or parts.path.startswith("//") or not parts.path:
        return None
    decoded = unquote(parts.path)
    candidate = root / decoded.lstrip("/") if decoded.startswith("/") else source.parent / decoded
    if not _inside_root(candidate, root) or not _is_safe_regular_file(candidate, root):
        return None
    return candidate


def repair_safe_markup_and_image_performance(
    path: Path, root: Path, dry_run: bool = False
) -> list[dict[str, str]]:
    """Harden new-tab links and repair safe image metadata in existing HTML.

    Only deterministic changes are made:
    - add noopener/noreferrer to links explicitly opening a new tab;
    - add empty alt text only to images explicitly marked decorative;
    - populate missing intrinsic image dimensions from safe local PNG/GIF/JPEG files.

    No descriptive alt text is invented and no remote resource is fetched.
    """
    _require_safe_regular_file(path, root)
    source = path.read_text(encoding="utf-8")

    class SafeMarkupParser(HTMLParser):
        def __init__(self, text: str):
            super().__init__(convert_charrefs=False)
            self.text = text
            self.line_offsets = [0]
            for line in text.splitlines(keepends=True):
                self.line_offsets.append(self.line_offsets[-1] + len(line))
            self.edits: list[tuple[int, int, str, list[dict[str, str]]]] = []

        def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
            raw = self.get_starttag_text()
            if not raw:
                return
            line, column = self.getpos()
            if line < 1 or line > len(self.line_offsets):
                return
            start = self.line_offsets[line - 1] + column
            end = start + len(raw)
            if end > len(self.text):
                return

            values = {key.lower(): value for key, value in attrs if key}
            updated_raw = raw
            additions: list[str] = []
            reports: list[dict[str, str]] = []

            if tag.lower() == "a" and str(values.get("target") or "").strip().lower() == "_blank":
                rel_match = re.search(
                    r"""(?P<prefix>\brel\s*=\s*)(?:(?P<quote>["'])(?P<quoted>[^"']*)(?P=quote)|(?P<bare>[^\s>]+))""",
                    updated_raw,
                    re.IGNORECASE,
                )
                if rel_match:
                    old_rel = rel_match.group("quoted") if rel_match.group("quote") else rel_match.group("bare")
                    tokens = old_rel.split()
                    normalized = {token.lower() for token in tokens}
                    missing = [token for token in ("noopener", "noreferrer") if token not in normalized]
                    if missing:
                        new_rel = " ".join(tokens + missing)
                        quote_char = rel_match.group("quote") or '"'
                        replacement = rel_match.group("prefix") + quote_char + new_rel + quote_char
                        updated_raw = (
                            updated_raw[:rel_match.start()]
                            + replacement
                            + updated_raw[rel_match.end():]
                        )
                        reports.append({
                            "file": path.relative_to(root).as_posix(),
                            "tag": "external-new-tab-link-security",
                            "from": f"rel={old_rel or '(empty)'}",
                            "to": f"rel={new_rel}",
                        })
                else:
                    additions.append('rel="noopener noreferrer"')
                    reports.append({
                        "file": path.relative_to(root).as_posix(),
                        "tag": "external-new-tab-link-security",
                        "from": "target=_blank without rel protection",
                        "to": "target=_blank with rel=noopener noreferrer",
                    })

            if tag.lower() == "img":
                role = str(values.get("role") or "").strip().lower()
                aria_hidden = str(values.get("aria-hidden") or "").strip().lower()
                if "alt" not in values and (aria_hidden == "true" or role in ("presentation", "none")):
                    additions.append('alt=""')
                    reports.append({
                        "file": path.relative_to(root).as_posix(),
                        "tag": "decorative-image-accessibility",
                        "from": "explicitly decorative image without alt attribute",
                        "to": 'alt=""',
                    })

                image_src = str(values.get("src") or "").strip()
                width = _numeric_html_dimension(values.get("width"))
                height = _numeric_html_dimension(values.get("height"))
                missing_width = "width" not in values
                missing_height = "height" not in values
                if image_src and (missing_width or missing_height):
                    image_path = _local_image_path(image_src, path, root)
                    dimensions = _image_dimensions(image_path, root) if image_path else None
                    if dimensions:
                        intrinsic_width, intrinsic_height = dimensions
                        new_width = width
                        new_height = height
                        if missing_width and missing_height:
                            new_width, new_height = intrinsic_width, intrinsic_height
                        elif missing_width and height:
                            new_width = max(1, round(height * intrinsic_width / intrinsic_height))
                        elif missing_height and width:
                            new_height = max(1, round(width * intrinsic_height / intrinsic_width))

                        if missing_width and new_width:
                            additions.append(f'width="{new_width}"')
                        if missing_height and new_height:
                            additions.append(f'height="{new_height}"')
                        if (missing_width and new_width) or (missing_height and new_height):
                            reports.append({
                                "file": path.relative_to(root).as_posix(),
                                "tag": "image-intrinsic-dimensions",
                                "from": f"missing {'width and height' if missing_width and missing_height else 'width' if missing_width else 'height'}",
                                "to": f"width={new_width if missing_width else values.get('width')} height={new_height if missing_height else values.get('height')}",
                            })

            if additions:
                insert_at = updated_raw.rfind(">")
                if insert_at < 0:
                    return
                if insert_at > 0 and updated_raw[insert_at - 1] == "/":
                    insert_at -= 1
                updated_raw = updated_raw[:insert_at] + " " + " ".join(additions) + updated_raw[insert_at:]

            if reports and updated_raw != raw:
                self.edits.append((start, end, updated_raw, reports))

        def handle_startendtag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
            self.handle_starttag(tag, attrs)

    parser = SafeMarkupParser(source)
    parser.feed(source)
    parser.close()
    if not parser.edits:
        return []

    updated = source
    reports: list[dict[str, str]] = []
    for start, end, replacement, items in sorted(parser.edits, key=lambda item: item[0], reverse=True):
        updated = updated[:start] + replacement + updated[end:]
        reports.extend(items)

    if not dry_run:
        _write_text_atomic(path, updated, root)
    return reports


EXCLUDED_SOURCE_DIRS = {
    ".git", ".github", "node_modules", "vendor", "dist", "build",
    "coverage", "tests", "scripts", "supabase", "cloudflare",
    "backups", "backup", "archives", "archive", "audit",
    "repair-package", "repair-sql-package",
}


def iter_website_sources(root: Path, suffix: str):
    """Yield tracked-site HTML/CSS candidates while excluding tooling and archives."""
    for path in sorted(root.rglob("*" + suffix)):
        if not _is_safe_regular_file(path, root):
            continue
        relative = path.relative_to(root)
        if any(part.lower() in EXCLUDED_SOURCE_DIRS for part in relative.parts[:-1]):
            continue
        yield path


def run(root: Path, dry_run: bool = False) -> dict[str, Any]:
    root = root.resolve()
    fixes: list[dict[str, str]] = []

    for path in iter_website_sources(root, ".html"):
        if dry_run:
            original = path.read_text(encoding="utf-8")
            parser = _HTMLReferences(original)
            parser.feed(original)
            parser.close()
            for _, _, old_url, tag in parser.edits:
                new_url = correct_reference(old_url, path, root)
                if new_url:
                    fixes.append({
                        "file": path.relative_to(root).as_posix(),
                        "tag": tag,
                        "from": old_url,
                        "to": new_url,
                    })
        else:
            fixes.extend(repair_html_file(path, root))

        fixes.extend(repair_html_id_references(path, root, dry_run=dry_run))
        fixes.extend(repair_expense_escape_helper(path, root, dry_run=dry_run))
        fixes.extend(repair_known_liability_module_markup(path, root, dry_run=dry_run))
        fixes.extend(repair_login_password_toggle_hit_area(path, root, dry_run=dry_run))
        fixes.extend(repair_login_form_label_associations(path, root, dry_run=dry_run))
        fixes.extend(repair_safe_markup_and_image_performance(path, root, dry_run=dry_run))

    # Script modules are bundled into gc-app-v1.js on the production site.
    # Continue applying only the exact module-ID allow-list to those preserved blocks.
    app_bundle = root / "gc-app-v1.js"
    if _is_safe_regular_file(app_bundle, root):
        fixes.extend(repair_expense_escape_helper(app_bundle, root, dry_run=dry_run))
        fixes.extend(repair_known_liability_module_markup(app_bundle, root, dry_run=dry_run))

    for path in iter_website_sources(root, ".css"):
        if dry_run:
            original = path.read_text(encoding="utf-8")
            for match in CSS_URL_RE.finditer(original):
                old_url = match.group("url").strip()
                new_url = correct_reference(old_url, path, root)
                if new_url:
                    fixes.append({
                        "file": path.relative_to(root).as_posix(),
                        "tag": "css-url",
                        "from": old_url,
                        "to": new_url,
                    })
            for match in CSS_IMPORT_RE.finditer(original):
                old_url = match.group("url").strip()
                new_url = correct_reference(old_url, path, root)
                if new_url:
                    fixes.append({
                        "file": path.relative_to(root).as_posix(),
                        "tag": "css-import",
                        "from": old_url,
                        "to": new_url,
                    })
            missing_closures = css_unmatched_open_braces(original)
            if missing_closures and missing_closures > 0:
                fixes.append({
                    "file": path.relative_to(root).as_posix(),
                    "tag": "css-closing-braces",
                    "from": f"{missing_closures} unclosed CSS block(s)",
                    "to": f"{missing_closures} closing brace(s) would be appended",
                })
        else:
            fixes.extend(repair_css_file(path, root))

    manifest = root / "manifest.webmanifest"
    if _is_safe_regular_file(manifest, root):
        fixes.extend(repair_manifest_file(manifest, root, dry_run=dry_run))

    service_worker = root / "service-worker.js"
    if _is_safe_regular_file(service_worker, root):
        fixes.extend(
            repair_service_worker_file(service_worker, root, dry_run=dry_run)
        )

    index = root / "index.html"
    if _is_safe_regular_file(index, root) and _is_safe_regular_file(service_worker, root):
        fixes.extend(
            repair_app_bundle_precache(index, service_worker, root, dry_run=dry_run)
        )

    return {
        "mode": "dry-run" if dry_run else "apply",
        "fixed_count": len(fixes),
        "fixes": fixes,
        "scope": (
            "unique case-only local asset reference corrections in HTML attributes, "
            "srcset image candidates, inline CSS, nested website CSS url() and quoted @import "
            "paths, manifest src assets and the static service-worker GC_ASSETS list, "
            "plus restoration of the current app-bundle URL in the service-worker precache, "
            "plus correction of uniquely case-matched same-page links, form labels and accessibility ID references, "
            "plus restoration of known missing HTML-escaping helpers in expenses, company-report, keyboard/print and bulk-record modules in HTML or the cached app bundle, "
            "and explicit HTML closure plus icon restoration in the known liabilities module in HTML or the cached app bundle, "
            "and a 32px tap height for the exact SHOW PASSWORD label, "
            "plus explicit label associations for the login Email and Password fields, "
            "noopener/noreferrer protection for target=_blank links, empty alt text for explicitly decorative images, "
            "and intrinsic dimensions recovered from local PNG/GIF/JPEG files"
        ),
        "changed_files": sorted({item["file"] for item in fixes}),
    }


def _write_report(path: Path, rendered: str) -> None:
    """Write a CLI report atomically without following a symlink target or parent."""
    path = path.expanduser()
    parent = path.parent
    if not parent.is_dir():
        raise OSError(f"Report directory does not exist: {parent}")

    current = Path(parent.anchor) if parent.is_absolute() else Path.cwd()
    parts = parent.parts[1:] if parent.is_absolute() else parent.parts
    for part in parts:
        current = current / part
        metadata = current.lstat()
        if stat.S_ISLNK(metadata.st_mode) or not stat.S_ISDIR(metadata.st_mode):
            raise OSError(f"Refusing unsafe report directory: {current}")

    try:
        metadata = path.lstat()
    except FileNotFoundError:
        mode = 0o600
    else:
        if stat.S_ISLNK(metadata.st_mode) or not stat.S_ISREG(metadata.st_mode):
            raise OSError(f"Refusing unsafe report target: {path}")
        mode = stat.S_IMODE(metadata.st_mode)

    descriptor, temporary_name = tempfile.mkstemp(
        prefix=f".{path.name}.", suffix=".tmp", dir=str(parent)
    )
    temporary = Path(temporary_name)
    try:
        with os.fdopen(descriptor, "w", encoding="utf-8", newline="") as stream:
            stream.write(rendered + "\n")
            stream.flush()
            os.fsync(stream.fileno())
        os.chmod(temporary, mode)
        os.replace(temporary, path)
    finally:
        try:
            temporary.unlink()
        except FileNotFoundError:
            pass


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--report", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    report = run(args.root, dry_run=args.dry_run)
    rendered = json.dumps(report, indent=2, ensure_ascii=False)
    print(rendered)

    if args.report:
        _write_report(args.report, rendered)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())
