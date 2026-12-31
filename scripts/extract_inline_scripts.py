#!/usr/bin/env python3
"""Extract inline JavaScript from HTML so static analyzers can inspect it."""

from __future__ import annotations

import argparse
from html.parser import HTMLParser
from pathlib import Path
import re
import shutil


SKIP_DIRS = {
    ".git", ".security-scan", "node_modules", "vendor", "dist", "build",
    "coverage", "playwright-report", "test-results",
}
JS_TYPES = {
    "", "module", "text/javascript", "application/javascript",
    "text/ecmascript", "application/ecmascript",
}
NON_JS_TYPES = {
    "application/json", "application/ld+json", "importmap",
    "speculationrules", "text/template",
}


class InlineScriptParser(HTMLParser):
    def __init__(self) -> None:
        super().__init__(convert_charrefs=False)
        self.scripts: list[tuple[str, str]] = []
        self._active = False
        self._skip = False
        self._parts: list[str] = []
        self._script_id = ""

    def handle_starttag(self, tag: str, attrs: list[tuple[str, str | None]]) -> None:
        if tag.lower() != "script":
            return
        values = {key.lower(): value or "" for key, value in attrs}
        script_type = values.get("type", "").strip().lower()
        self._skip = "src" in values or script_type in NON_JS_TYPES or script_type not in JS_TYPES
        self._active = not self._skip
        self._parts = []
        self._script_id = values.get("id", "")

    def handle_data(self, data: str) -> None:
        if self._active:
            self._parts.append(data)

    def handle_entityref(self, name: str) -> None:
        if self._active:
            self._parts.append(f"&{name};")

    def handle_charref(self, name: str) -> None:
        if self._active:
            self._parts.append(f"&#{name};")

    def handle_endtag(self, tag: str) -> None:
        if tag.lower() != "script":
            return
        if self._active:
            source = "".join(self._parts)
            if source.strip():
                self.scripts.append((self._script_id, source))
        self._active = False
        self._skip = False
        self._parts = []


def html_files(root: Path):
    for path in sorted(root.rglob("*.html")):
        if any(part in SKIP_DIRS for part in path.relative_to(root).parts):
            continue
        if path.is_file():
            yield path


def extract(root: Path, output: Path) -> int:
    if output.exists():
        shutil.rmtree(output)
    output.mkdir(parents=True, exist_ok=True)
    count = 0

    for html_path in html_files(root):
        parser = InlineScriptParser()
        parser.feed(html_path.read_text(encoding="utf-8"))
        parser.close()
        relative = html_path.relative_to(root).as_posix()
        for index, (script_id, source) in enumerate(parser.scripts, start=1):
            safe_path = re.sub(r"[^A-Za-z0-9_.-]+", "-", relative).strip("-")
            target = output / f"{safe_path}.script-{index:03d}.js"
            target.write_text(
                f"// Extracted from {relative}; script id: {script_id or '(none)'}\n"
                + source
                + "\n",
                encoding="utf-8",
            )
            count += 1
    return count


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--output", type=Path, default=Path(".security-scan/inline"))
    args = parser.parse_args()
    root = args.root.resolve()
    output = args.output if args.output.is_absolute() else root / args.output
    count = extract(root, output)
    print(f"Extracted {count} inline JavaScript blocks into {output}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
