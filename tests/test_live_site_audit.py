import unittest

from scripts.live_site_audit import (
    PageReferences,
    css_references,
    same_origin_asset_url,
)


class LiveSiteAuditTests(unittest.TestCase):
    def test_extracts_html_assets_srcset_and_inline_css(self):
        parser = PageReferences()
        parser.feed(
            '<title>THE GRATEFUL COLLECTIVE</title>'
            '<div id="gcGlobalSearchInput"></div>'
            '<img src="/logo.png" srcset="/small.png 1x, /large.png 2x" '
            'style="background:url(/tile.png)">'
            '<style>.hero{background:url("/hero.webp")}</style>'
        )
        parser.close()
        self.assertEqual(parser.ids, {"gcGlobalSearchInput"})
        self.assertIn("/logo.png", parser.references)
        self.assertIn("/small.png", parser.references)
        self.assertIn("/large.png", parser.references)
        self.assertIn("background:url(/tile.png)", parser.inline_styles)
        self.assertIn('.hero{background:url("/hero.webp")}', parser.inline_styles)

    def test_css_imports_and_urls_are_extracted(self):
        refs = css_references(
            '/* url(skip.png) */ @import "theme.css"; '
            '.card{background:url("../img/card.webp")}'
        )
        self.assertEqual(refs, ["../img/card.webp", "theme.css"])

    def test_same_origin_asset_url_resolution(self):
        self.assertEqual(
            same_origin_asset_url(
                "../assets/logo.png?v=2#top",
                "https://example.pages.dev/about/index.html",
            ),
            "https://example.pages.dev/assets/logo.png?v=2",
        )

    def test_ignores_external_dynamic_and_extensionless_routes(self):
        for reference in (
            "https://cdn.example.com/library.js",
            "data:image/png;base64,AAAA",
            "mailto:hello@example.com",
            "#section",
            "/dashboard",
        ):
            self.assertIsNone(
                same_origin_asset_url(
                    reference, "https://example.pages.dev/"
                )
            )


if __name__ == "__main__":
    unittest.main()
