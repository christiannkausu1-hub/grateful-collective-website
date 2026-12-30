import unittest

from scripts.verify_website import CSS_IMPORT_RE, PageParser, find_unresolved_dom_references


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
