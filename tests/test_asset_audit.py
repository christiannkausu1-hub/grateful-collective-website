import tempfile
import unittest
from pathlib import Path

from scripts.audit_local_assets import audit, css_references, resolve_local_reference


class LocalAssetAuditTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.page = self.root / "index.html"
        self.page.write_text("<!doctype html><html></html>", encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def test_srcset_missing_asset_is_reported(self):
        self.page.write_text(
            '<img srcset="small.png 1x, missing-large.png 2x">',
            encoding="utf-8",
        )
        (self.root / "small.png").write_bytes(b"x")

        errors = audit(self.root)

        self.assertEqual(len(errors), 1)
        self.assertIn("srcset asset: missing-large.png", errors[0])

    def test_data_uri_srcset_is_skipped_safely(self):
        self.page.write_text(
            '<img srcset="data:image/png;base64,QUJD 1x, image.png 2x">',
            encoding="utf-8",
        )

        self.assertEqual(audit(self.root), [])

    def test_inline_style_and_style_block_assets_are_checked(self):
        (self.root / "inline.png").write_bytes(b"x")
        self.page.write_text(
            '<div style="background:url(inline.png)"></div>'
            '<style>.hero{background-image:url(missing-bg.png)}</style>',
            encoding="utf-8",
        )

        errors = audit(self.root)

        self.assertEqual(len(errors), 1)
        self.assertIn("style-block asset: missing-bg.png", errors[0])

    def test_root_css_url_and_quoted_import_are_checked(self):
        (self.root / "theme.css").write_text("body{}", encoding="utf-8")
        (self.root / "background.webp").write_bytes(b"x")
        (self.root / "site.css").write_text(
            '@import "theme.css"; .hero{background:url("background.webp")}'
            '.logo{background:url(missing-logo.svg)}',
            encoding="utf-8",
        )

        errors = audit(self.root)

        self.assertEqual(len(errors), 1)
        self.assertIn("css asset: missing-logo.svg", errors[0])

    def test_query_and_fragment_do_not_affect_file_lookup(self):
        (self.root / "photo.png").write_bytes(b"x")
        target, reason = resolve_local_reference(
            "./photo.png?v=4#preview", self.page, self.root
        )

        self.assertEqual(target, self.root / "photo.png")
        self.assertEqual(reason, "")

    def test_root_relative_reference_resolves_from_repository_root(self):
        (self.root / "assets").mkdir()
        (self.root / "assets" / "logo.svg").write_text("<svg/>", encoding="utf-8")
        target, reason = resolve_local_reference(
            "/assets/logo.svg", self.page, self.root
        )

        self.assertEqual(target, self.root / "assets" / "logo.svg")
        self.assertEqual(reason, "")

    def test_external_and_extensionless_routes_are_ignored(self):
        self.page.write_text(
            '<img src="https://cdn.example.test/logo.png">'
            '<a href="/dashboard">Dashboard</a>'
            '<img src="#preview">',
            encoding="utf-8",
        )

        self.assertEqual(audit(self.root), [])

    def test_path_traversal_is_reported(self):
        outside = self.root.parent / "outside-image.png"
        outside.write_bytes(b"x")
        try:
            self.page.write_text('<img src="../outside-image.png">', encoding="utf-8")
            errors = audit(self.root)
        finally:
            outside.unlink(missing_ok=True)

        self.assertEqual(len(errors), 1)
        self.assertIn("escapes repository root", errors[0])

    def test_css_comments_are_not_treated_as_live_references(self):
        refs = css_references(
            "/* url(missing-comment.png) */ .x{background:url(real.png)}"
        )

        self.assertEqual(refs, ["real.png"])


if __name__ == "__main__":
    unittest.main()
