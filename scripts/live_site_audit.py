#!/usr/bin/env python3
"""Check the deployed public website and its same-origin static resources."""
from __future__ import annotations

import argparse
import json
import re
import sys
import time
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.error import HTTPError, URLError
from urllib.parse import urljoin, urlsplit, urldefrag
from urllib.request import Request, urlopen


CSS_URL_RE = re.compile(r"""url\(\s*['"]?([^)'"]+)['"]?\s*\)""", re.IGNORECASE)
CSS_IMPORT_RE = re.compile(r"""@import\s+['"]([^'"]+)['"]""", re.IGNORECASE)
RETRYABLE_STATUS = {429, 500, 502, 503, 504}
USER_AGENT = "THE-GRATEFUL-COLLECTIVE-Health-Audit/1.0"


class PageReferences(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self.references: list[str] = []
        self.inline_styles: list[str] = []
        self._in_style = False
        self._style_data: list[str] = []
        self.ids: set[str] = set()
        self.title_parts: list[str] = []
        self._in_title = False

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        values = dict(attrs)
        ident = values.get("id")
        if ident:
            self.ids.add(ident)
        for key in ("src", "href", "poster"):
            value = values.get(key)
            if value:
                self.references.append(value)
        srcset = values.get("srcset")
        if srcset and not re.search(r"\bdata:", srcset, re.IGNORECASE):
            for item in srcset.split(","):
                token = re.search(r"\S+", item)
                if token:
                    self.references.append(token.group(0))
        style = values.get("style")
        if style:
            self.inline_styles.append(style)
        if tag.lower() == "style":
            self._in_style = True
            self._style_data = []
        if tag.lower() == "title":
            self._in_title = True

    def handle_data(self, data: str) -> None:
        if self._in_style:
            self._style_data.append(data)
        if self._in_title:
            self.title_parts.append(data)

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() == "style" and self._in_style:
            self.inline_styles.append("".join(self._style_data))
            self._in_style = False
            self._style_data = []
        if tag.lower() == "title":
            self._in_title = False


def css_references(css: str) -> list[str]:
    clean = re.sub(r"/\*.*?\*/", "", css, flags=re.DOTALL)
    return [
        match.group(1).strip()
        for pattern in (CSS_URL_RE, CSS_IMPORT_RE)
        for match in pattern.finditer(clean)
        if match.group(1).strip()
    ]


def same_origin_asset_url(reference: str, base_url: str) -> str | None:
    raw = reference.strip()
    if not raw or raw.startswith(("#", "data:", "blob:", "javascript:", "mailto:", "tel:")):
        return None
    absolute = urldefrag(urljoin(base_url, raw))[0]
    parsed = urlsplit(absolute)
    base = urlsplit(base_url)
    if parsed.scheme not in ("http", "https") or parsed.netloc != base.netloc:
        return None
    if not parsed.path or "." not in parsed.path.rsplit("/", 1)[-1]:
        return None
    return absolute


def fetch_url(url: str, timeout: int, read_limit: int = 1) -> tuple[int, str, bytes]:
    request = Request(
        url,
        headers={
            "User-Agent": USER_AGENT,
            "Cache-Control": "no-cache",
            "Accept": "*/*",
        },
    )
    last_error: Exception | None = None
    for attempt in range(3):
        try:
            with urlopen(request, timeout=timeout) as response:
                content_type = response.headers.get("Content-Type", "")
                body = response.read(read_limit)
                return int(response.status), content_type, body
        except HTTPError as exc:
            last_error = exc
            if exc.code not in RETRYABLE_STATUS or attempt == 2:
                return int(exc.code), exc.headers.get("Content-Type", ""), b""
        except (URLError, TimeoutError, OSError) as exc:
            last_error = exc
            if attempt == 2:
                raise RuntimeError(str(last_error)) from exc
        time.sleep(1 + attempt)
    raise RuntimeError(str(last_error or "Unknown network error"))


def audit(url: str, timeout: int = 20, max_assets: int = 200) -> dict:
    parsed_url = urlsplit(url)
    if parsed_url.scheme not in ("http", "https") or not parsed_url.netloc:
        raise ValueError("--url must be a complete HTTP(S) URL")

    errors: list[str] = []
    checked_assets: list[dict[str, object]] = []
    discovered: list[str] = []
    checked: set[str] = set()

    try:
        status, content_type, html_bytes = fetch_url(url, timeout, 2_000_000)
    except Exception as exc:
        return {
            "url": url,
            "checked_at": datetime.now(timezone.utc).isoformat(),
            "success": False,
            "errors": ["Website request failed: " + str(exc)],
            "assets_checked": 0,
            "assets": [],
        }

    if status < 200 or status >= 300:
        errors.append(f"Homepage returned HTTP {status}")
    if "html" not in content_type.lower():
        errors.append("Homepage did not return an HTML content type: " + content_type)

    html = html_bytes.decode("utf-8", errors="replace")
    parser = PageReferences()
    try:
        parser.feed(html)
        parser.close()
    except Exception as exc:
        errors.append("Homepage HTML parsing failed: " + str(exc))

    title = " ".join(" ".join(parser.title_parts).split())
    if "THE GRATEFUL COLLECTIVE" not in title.upper():
        errors.append("Homepage title does not identify THE GRATEFUL COLLECTIVE")
    if "gcGlobalSearchInput" not in parser.ids:
        errors.append("Global search input is missing from the deployed HTML")
    if "gcGlobalSearchResults" not in parser.ids:
        errors.append("Global search results container is missing from the deployed HTML")

    for reference in parser.references:
        target = same_origin_asset_url(reference, url)
        if target:
            discovered.append(target)
    for css in parser.inline_styles:
        for reference in css_references(css):
            target = same_origin_asset_url(reference, url)
            if target:
                discovered.append(target)

    cursor = 0
    while cursor < len(discovered) and len(checked_assets) < max_assets:
        target = discovered[cursor]
        cursor += 1
        if target in checked:
            continue
        checked.add(target)
        try:
            is_css = urlsplit(target).path.lower().endswith(".css")
            asset_status, asset_type, body = fetch_url(
                target, timeout, 2_000_000 if is_css else 1
            )
            checked_assets.append({
                "url": target,
                "status": asset_status,
                "content_type": asset_type,
            })
            if asset_status < 200 or asset_status >= 300:
                errors.append(f"Asset returned HTTP {asset_status}: {target}")
            elif is_css:
                css_text = body.decode("utf-8", errors="replace")
                for reference in css_references(css_text):
                    nested = same_origin_asset_url(reference, target)
                    if nested and nested not in checked:
                        discovered.append(nested)
        except Exception as exc:
            checked_assets.append({"url": target, "error": str(exc)})
            errors.append(f"Asset request failed: {target}: {exc}")

    if cursor < len(discovered):
        errors.append(
            f"Asset audit limit reached ({max_assets}); "
            f"{len(discovered) - cursor} additional references were not checked"
        )

    return {
        "url": url,
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "success": not errors,
        "title": title,
        "assets_discovered": len(set(discovered)),
        "assets_checked": len(checked_assets),
        "errors": errors,
        "assets": checked_assets,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--url",
        default="https://grateful-collective-website.pages.dev/",
        help="deployed website URL",
    )
    parser.add_argument("--timeout", type=int, default=20)
    parser.add_argument("--max-assets", type=int, default=200)
    parser.add_argument("--report")
    args = parser.parse_args()

    report = audit(args.url, timeout=args.timeout, max_assets=args.max_assets)
    rendered = json.dumps(report, indent=2, ensure_ascii=False)
    print(rendered)
    if args.report:
        with open(args.report, "w", encoding="utf-8") as output:
            output.write(rendered + "\n")
    return 0 if report["success"] else 1


if __name__ == "__main__":
    raise SystemExit(main())
