#!/usr/bin/env python3
"""Audit local assets referenced by root HTML and CSS files.

The audit is deliberately conservative: external/data URLs and extensionless
application routes are ignored, while local paths with file extensions must
resolve to an existing file inside the repository root.
"""
from __future__ import annotations

import argparse
import re
import sys
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import unquote, urlsplit


HTML_ASSET_ATTRIBUTES = ("src", "href", "poster")
CSS_URL_RE = re.compile(
    r"""url\(\s*(?P<quote>['"]?)(?P<url>[^)'"]+)(?P=quote)\s*\)""",
    re.IGNORECASE,
)
CSS_IMPORT_RE = re.compile(
    r"""@import\s+(?P<quote>['"])(?P<url>[^'"]+)(?P=quote)""",
    re.IGNORECASE,
)


def css_references(css: str) -> list[str]:
    """Collect local-looking URL tokens from CSS url() and quoted @import."""
    css = re.sub(r"/\*.*?\*/", "", css, flags=re.DOTALL)
    found: list[str] = []
    for pattern in (CSS_URL_RE, CSS_IMPORT_RE):
        for match in pattern.finditer(css):
            value = match.group("url").strip()
            if value:
                found.append(value)
    return found


class HTMLAssetParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.references: list[tuple[str, str]] = []
        self._inside_style = False
        self._style_parts: list[str] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        attributes = dict(attrs)
        for name in HTML_ASSET_ATTRIBUTES:
            value = attributes.get(name)
            if value:
                self.references.append((name, value))

        srcset = attributes.get("srcset")
        if srcset and not re.search(r"\bdata:", srcset, re.IGNORECASE):
            for candidate in srcset.split(","):
                token = re.search(r"\S+", candidate)
                if token:
                    self.references.append(("srcset", token.group(0)))

        inline_style = attributes.get("style")
        if inline_style:
            self.references.extend(
                ("inline-style", value) for value in css_references(inline_style)
            )

        if tag.lower() == "style":
            self._inside_style = True
            self._style_parts = []

    def handle_data(self, data: str) -> None:
        if self._inside_style:
            self._style_parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "style" and self._inside_style:
            css = "".join(self._style_parts)
            self.references.extend(
                ("style-block", value) for value in css_references(css)
            )
            self._inside_style = False
            self._style_parts = []


def resolve_local_reference(raw_url: str, source_file: Path, root: Path) -> tuple[Path | None, str]:
    """Resolve an in-root local file URL; return (target, skip/error reason)."""
    raw_url = raw_url.strip()
    if not raw_url:
        return None, "empty"

    parts = urlsplit(raw_url)
    if parts.scheme or parts.netloc or parts.path.startswith("//") or not parts.path:
        return None, "external-or-fragment"

    decoded_path = unquote(parts.path).replace("\\", "/")
    # Keep the same route policy as the existing auditor: extensionless paths
    # are application routes, not static asset references.
    if not Path(decoded_path).suffix:
        return None, "extensionless-route"

    root = root.resolve()
    source_file = source_file.resolve()
    try:
        source_file.relative_to(root)
    except ValueError:
        return None, "source-outside-root"

    if decoded_path.startswith("/"):
        candidate = root / decoded_path.lstrip("/")
    else:
        candidate = source_file.parent / decoded_path

    target = candidate.resolve(strict=False)
    try:
        target.relative_to(root)
    except ValueError:
        return target, "path-escapes-root"

    if not target.is_file():
        return target, "missing"
    return target, ""


def audit(root: Path) -> list[str]:
    root = root.resolve()
    errors: list[str] = []
    sources = sorted(root.glob("*.html")) + sorted(root.glob("*.css"))

    for source in sources:
        try:
            text = source.read_text(encoding="utf-8")
        except (OSError, UnicodeDecodeError) as exc:
            errors.append(f"{source.relative_to(root)}: could not read source: {exc}")
            continue

        if source.suffix.lower() == ".html":
            parser = HTMLAssetParser()
            try:
                parser.feed(text)
                parser.close()
            except Exception as exc:
                errors.append(f"{source.relative_to(root)}: HTML parsing failed: {exc}")
                continue
            references = parser.references
        else:
            references = [
                ("css", value) for value in css_references(text)
            ]

        for kind, raw_url in references:
            target, reason = resolve_local_reference(raw_url, source, root)
            if reason in ("empty", "external-or-fragment", "extensionless-route"):
                continue
            source_name = source.relative_to(root).as_posix()
            if reason == "path-escapes-root":
                errors.append(
                    f"{source_name}: {kind} reference escapes repository root: {raw_url}"
                )
            elif reason == "missing":
                errors.append(
                    f"{source_name}: missing local {kind} asset: {raw_url}"
                )
            elif reason == "source-outside-root":
                errors.append(f"{source_name}: source file is outside repository root")
    return sorted(set(errors))


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--root",
        type=Path,
        default=Path(__file__).resolve().parents[1],
        help="repository root to audit",
    )
    args = parser.parse_args()

    errors = audit(args.root)
    if errors:
        print("LOCAL ASSET AUDIT: FAIL")
        for error in errors:
            print("FAIL: " + error)
        return 1

    print("LOCAL ASSET AUDIT: PASS")
    print("Checked local file references in root HTML and CSS, including srcset,")
    print("inline styles, style blocks, CSS url(), and quoted CSS @import paths.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
