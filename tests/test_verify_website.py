import unittest

from scripts.verify_website import (\n    CSS_IMPORT_RE,\n    PageParser,\n    find_unresolved_dom_references,\n    local_file_reference,\n    manifest_asset_references,\n    service_worker_asset_references,\n)


class PageParserDetectionTests(unittest.TestCase):
    def parse(self, html):
        parser = PageParser()
        parser.feed(html)
        parser.close()
        return parser

    def test_collects_same_page_and_accessibility_id_references(self):
        parser = self.parse(
            '<label for="name">Name</label>'
            '<input id="name" aria-controls="suggestions" '
            'aria-describedby="help">'
            '<div id="suggestions"></div><p id="help"></p>'
            '<a href="#suggestions">Open suggestions</a>'
        )

        self.assertIn("name", parser.ids)
        self.assertIn("suggestions", parser.ids)
        self.assertIn("help", parser.ids)
        self.assertEqual(parser.label_references, ["name"])
        self.assertEqual(parser.fragment_references, ["suggestions"])
        self.assertEqual(
            parser.aria_references,
            [("aria-describedby", "help"), ("aria-controls", "suggestions")],
        )

    def test_collects_srcset_attributes(self):
        parser = self.parse(
            '<img srcset="small.png 1x, large.png 2x" alt="Brand">'
            '<source srcset="data:image/png;base64,QUJD 1x">'
        )

        self.assertEqual(
            parser.srcsets,
            ["small.png 1x, large.png 2x", "data:image/png;base64,QUJD 1x"],
        )

    def test_collects_inline_handlers_and_style_attributes(self):
        parser = self.parse(
            '<button onclick="return saveRecord(event)" '
            'style="background:url(\'badge.png\')">Save</button>'
        )

        self.assertEqual(parser.inline_handlers, ["return saveRecord(event)"])
        self.assertEqual(parser.inline_style_attributes, ["background:url('badge.png')"])

    def test_ignores_external_and_cross_page_fragments(self):
        parser = self.parse(
            '<a href="https://example.com/#external">External</a>'
            '<a href="details.html#section">Other page</a>'
            '<a href="#here">Here</a><div id="here"></div>'
        )

        self.assertEqual(parser.fragment_references, ["here"])

    def test_detects_quoted_css_import_paths(self):
        css = '@import "theme.css"; @import url("layout.css");'
        self.assertEqual(
            [match.group(1) for match in CSS_IMPORT_RE.finditer(css)],
            ["theme.css"],
        )

    def test_collects_manifest_icon_and_nested_shortcut_assets(self):
        manifest = {
            "icons": [{"src": "./gc-192.png"}, {"src": "./gc-512.png"}],
            "shortcuts": [
                {"name": "Accounts", "icons": [{"src": "./accounts.png"}]}
            ],
        }

        self.assertEqual(
            manifest_asset_references(manifest),
            ["./gc-192.png", "./gc-512.png", "./accounts.png"],
        )

    def test_extracts_static_service_worker_precache_assets(self):
        source = (
            "const GC_CACHE = 'example';\\n"
            "const GC_ASSETS = ['./index.html', './manifest.webmanifest', "
            "'./gc-192.png'];\\n"
        )

        self.assertEqual(
            service_worker_asset_references(source),
            ["./index.html", "./manifest.webmanifest", "./gc-192.png"],
        )

    def test_manifest_and_service_worker_paths_use_local_file_validation(self):
        import tempfile
        from pathlib import Path

        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            manifest = root / "manifest.webmanifest"
            manifest.write_text("{}", encoding="utf-8")
            (root / "gc-192.png").write_bytes(b"ok")

            self.assertIsNone(local_file_reference("./gc-192.png", manifest, root))
            self.assertEqual(
                local_file_reference("./missing-icon.png", manifest, root),
                "Missing local asset reference: ./missing-icon.png",
            )

    def test_reports_fixed_dom_references_without_literal_definitions(self):
        findings = find_unresolved_dom_references([
            '<div id="present"></div>'
            '<script>'
            'const a = $("present");'
            'const b = $("missing");'
            'document.getElementById("alsoMissing");'
            '</script>'
        ])

        self.assertEqual(findings, [("alsoMissing", 1), ("missing", 1)])


if __name__ == "__main__":
    unittest.main()
