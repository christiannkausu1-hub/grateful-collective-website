import json
import stat
import tempfile
import unittest
from unittest.mock import patch
from pathlib import Path

from scripts.auto_repair import (
    _is_safe_regular_file, _write_text_atomic, correct_reference, repair_css_file,
    repair_html_file, repair_manifest_file, repair_service_worker_file,
    repair_safe_markup_and_image_performance, run,
)


class CorrectReferenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.page = self.root / "index.html"
        self.page.write_text("<html></html>", encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def test_atomic_writer_preserves_permissions_and_replaces_contents(self):
        self.page.chmod(0o640)

        _write_text_atomic(self.page, "<html>repaired</html>", self.root)

        self.assertEqual(
            self.page.read_text(encoding="utf-8"),
            "<html>repaired</html>",
        )
        self.assertEqual(stat.S_IMODE(self.page.stat().st_mode), 0o640)
        self.assertEqual(list(self.root.glob(".index.html.*.tmp")), [])

    def test_atomic_writer_rejects_symlink_without_touching_target(self):
        with tempfile.TemporaryDirectory() as outside_dir:
            target = Path(outside_dir) / "outside.html"
            target.write_text("<html>original</html>", encoding="utf-8")
            link = self.root / "linked.html"
            link.symlink_to(target)

            with self.assertRaises(OSError):
                _write_text_atomic(link, "<html>changed</html>", self.root)

            self.assertEqual(
                target.read_text(encoding="utf-8"),
                "<html>original</html>",
            )

    def test_atomic_writer_keeps_original_when_replace_fails(self):
        original = self.page.read_text(encoding="utf-8")
        with patch("scripts.auto_repair.os.replace", side_effect=OSError("simulated replace failure")):
            with self.assertRaises(OSError):
                _write_text_atomic(self.page, "<html>changed</html>", self.root)

        self.assertEqual(self.page.read_text(encoding="utf-8"), original)
        self.assertEqual(list(self.root.glob(".index.html.*.tmp")), [])

    def test_safe_file_check_rejects_symlink_file(self):
        with tempfile.TemporaryDirectory() as outside_dir:
            target = Path(outside_dir) / "outside.html"
            target.write_text("<html>outside</html>", encoding="utf-8")
            link = self.root / "linked.html"
            link.symlink_to(target)

            self.assertFalse(_is_safe_regular_file(link, self.root))

    def test_safe_file_check_rejects_symlink_parent_directory(self):
        with tempfile.TemporaryDirectory() as outside_dir:
            outside = Path(outside_dir)
            (outside / "nested.html").write_text("<html>outside</html>", encoding="utf-8")
            link_dir = self.root / "linked-dir"
            link_dir.symlink_to(outside, target_is_directory=True)

            self.assertFalse(_is_safe_regular_file(link_dir / "nested.html", self.root))

    def test_source_iterator_skips_symlinked_html(self):
        from scripts.auto_repair import iter_website_sources

        with tempfile.TemporaryDirectory() as outside_dir:
            target = Path(outside_dir) / "outside.html"
            target.write_text("<html>outside</html>", encoding="utf-8")
            link = self.root / "linked.html"
            link.symlink_to(target)

            self.assertEqual(list(iter_website_sources(self.root, ".html")), [self.page])

    def test_direct_repair_helpers_reject_symlink_targets_before_reading(self):
        from scripts.auto_repair import repair_expense_escape_helper

        with tempfile.TemporaryDirectory() as outside_dir:
            target = Path(outside_dir) / "outside.html"
            target.write_text('<img src="logo.png">', encoding="utf-8")
            link = self.root / "linked.html"
            link.symlink_to(target)

            repairers = (
                lambda: repair_html_file(link, self.root),
                lambda: repair_expense_escape_helper(link, self.root),
                lambda: repair_css_file(link, self.root),
                lambda: repair_manifest_file(link, self.root),
                lambda: repair_service_worker_file(link, self.root),
            )
            for repair in repairers:
                with self.subTest(repair=repair), self.assertRaises(OSError):
                    repair()

            self.assertEqual(target.read_text(encoding="utf-8"), '<img src="logo.png">')

    def test_unique_case_mismatch_is_corrected(self):
        (self.root / "Logo.PNG").write_bytes(b"x")
        self.assertEqual(correct_reference("logo.png", self.page, self.root), "Logo.PNG")

    def test_correct_reference_is_unchanged(self):
        (self.root / "logo.png").write_bytes(b"x")
        self.assertIsNone(correct_reference("logo.png", self.page, self.root))

    def test_query_and_fragment_are_preserved(self):
        (self.root / "Logo.PNG").write_bytes(b"x")
        self.assertEqual(
            correct_reference("./logo.png?v=2#mark", self.page, self.root),
            "./Logo.PNG?v=2#mark",
        )

    def test_external_reference_is_ignored(self):
        self.assertIsNone(
            correct_reference("https://example.com/logo.png", self.page, self.root)
        )

    def test_ambiguous_case_match_is_not_modified(self):
        (self.root / "Logo.PNG").write_bytes(b"x")
        (self.root / "LOGO.PNG").write_bytes(b"y")
        self.assertIsNone(correct_reference("logo.png", self.page, self.root))

    def test_missing_asset_is_not_fabricated(self):
        self.assertIsNone(correct_reference("missing.png", self.page, self.root))

    def test_inline_style_attribute_asset_case_is_corrected(self):
        (self.root / "Brand.PNG").write_bytes(b"x")
        self.page.write_text(
            '<html><body><div style="background-image:url(\'brand.png\')"></div></body></html>',
            encoding="utf-8",
        )

        fixes = repair_html_file(self.page, self.root)

        self.assertIn('url(\'Brand.PNG\')', self.page.read_text(encoding="utf-8"))
        self.assertEqual(len(fixes), 1)
        self.assertEqual(fixes[0]["tag"], "inline-style-attribute")

    def test_inline_style_block_asset_case_is_corrected(self):
        (self.root / "Brand.PNG").write_bytes(b"x")
        self.page.write_text(
            '<html><head><style>body{background:url("brand.png")}</style></head></html>',
            encoding="utf-8",
        )

        fixes = repair_html_file(self.page, self.root)

        self.assertIn('url("Brand.PNG")', self.page.read_text(encoding="utf-8"))
        self.assertEqual(len(fixes), 1)
        self.assertEqual(fixes[0]["tag"], "inline-style-block")

    def test_quoted_css_import_path_case_is_corrected(self):
        (self.root / "Theme.CSS").write_text("body{}", encoding="utf-8")
        css = self.root / "main.css"
        css.write_text('@import "theme.css";\nbody{color:black}', encoding="utf-8")

        fixes = repair_css_file(css, self.root)

        self.assertIn('@import "Theme.CSS";', css.read_text(encoding="utf-8"))
        self.assertEqual(len(fixes), 1)
        self.assertEqual(fixes[0]["tag"], "css-import")

    def test_inline_style_block_quoted_css_import_is_corrected(self):
        (self.root / "Theme.CSS").write_text("body{}", encoding="utf-8")
        self.page.write_text(
            '<style>@import "theme.css"; body{color:black}</style>',
            encoding="utf-8",
        )

        fixes = repair_html_file(self.page, self.root)

        self.assertIn('@import "Theme.CSS";', self.page.read_text(encoding="utf-8"))
        self.assertEqual([fix["tag"] for fix in fixes], ["css-import"])

    def test_srcset_unique_case_mismatch_is_corrected(self):
        (self.root / "Small.PNG").write_bytes(b"x")
        (self.root / "Large.PNG").write_bytes(b"y")
        self.page.write_text(
            '<img srcset="small.png 1x, large.png 2x" alt="Brand">',
            encoding="utf-8",
        )

        fixes = repair_html_file(self.page, self.root)

        updated = self.page.read_text(encoding="utf-8")
        self.assertIn("Small.PNG 1x, Large.PNG 2x", updated)
        self.assertEqual([fix["tag"] for fix in fixes], ["srcset", "srcset"])

    def test_srcset_with_data_uri_is_left_entirely_unchanged(self):
        (self.root / "Small.PNG").write_bytes(b"x")
        srcset = 'small.png 1x, data:image/png;base64,QUJD 2x'
        self.page.write_text(f'<img srcset="{srcset}">', encoding="utf-8")

        fixes = repair_html_file(self.page, self.root)

        self.assertEqual(fixes, [])
        self.assertIn(srcset, self.page.read_text(encoding="utf-8"))

    def test_inline_css_missing_or_ambiguous_asset_is_not_invented(self):
        (self.root / "Brand.PNG").write_bytes(b"x")
        (self.root / "BRAND.PNG").write_bytes(b"y")
        self.page.write_text(
            '<div style="background:url(\'brand.png\');mask:url(\'absent.svg\')"></div>',
            encoding="utf-8",
        )

        fixes = repair_html_file(self.page, self.root)

        self.assertEqual(fixes, [])
        self.assertIn("brand.png", self.page.read_text(encoding="utf-8"))
        self.assertIn("absent.svg", self.page.read_text(encoding="utf-8"))

    def test_missing_expense_escape_helper_is_restored(self):
        page = self.root / "index.html"
        page.write_text(
            '<script id="gc-expenses-upgrade">\n'
            '(()=>{\n'
            ' const $=id=>document.getElementById(id);let rows=[],recurring=[],petty=[],budgets=[];\n'
            ' const opts=x=>escv(x);\n'
            '})();\n'
            '</script>',
            encoding="utf-8",
        )
        from scripts.auto_repair import repair_expense_escape_helper
        fixes = repair_expense_escape_helper(page, self.root)
        updated = page.read_text(encoding="utf-8")
        self.assertEqual(len(fixes), 1)
        self.assertIn("const escv=v=>String(v??'')", updated)
        self.assertEqual(repair_expense_escape_helper(page, self.root), [])

    def test_expense_helper_is_not_duplicated(self):
        page = self.root / "index.html"
        page.write_text(
            '<script id="gc-expenses-upgrade">\n'
            '(()=>{\n'
            ' const $=id=>document.getElementById(id);\n'
            ' const escv=v=>String(v??"");\n'
            ' const opts=x=>escv(x);\n'
            '})();\n'
            '</script>',
            encoding="utf-8",
        )
        from scripts.auto_repair import repair_expense_escape_helper
        self.assertEqual(repair_expense_escape_helper(page, self.root), [])

    def test_manifest_icon_asset_case_is_corrected(self):
        (self.root / "Brand.PNG").write_bytes(b"x")
        manifest = self.root / "manifest.webmanifest"
        manifest.write_text(
            '{"icons":[{"src":"./brand.png"}],"shortcuts":'
            '[{"icons":[{"src":"https://example.com/icon.png"}]}]}',
            encoding="utf-8",
        )

        fixes = repair_manifest_file(manifest, self.root)
        updated = json.loads(manifest.read_text(encoding="utf-8"))

        self.assertEqual(updated["icons"][0]["src"], "./Brand.PNG")
        self.assertEqual(
            updated["shortcuts"][0]["icons"][0]["src"],
            "https://example.com/icon.png",
        )
        self.assertEqual([fix["tag"] for fix in fixes], ["manifest-src"])

    def test_manifest_dry_run_does_not_write_and_ambiguous_path_is_ignored(self):
        (self.root / "Logo.PNG").write_bytes(b"x")
        (self.root / "LOGO.PNG").write_bytes(b"y")
        manifest = self.root / "manifest.webmanifest"
        original = '{"icons":[{"src":"./logo.png"}]}'
        manifest.write_text(original, encoding="utf-8")

        fixes = repair_manifest_file(manifest, self.root, dry_run=True)

        self.assertEqual(fixes, [])
        self.assertEqual(manifest.read_text(encoding="utf-8"), original)

    def test_service_worker_precache_asset_case_is_corrected(self):
        (self.root / "AppShell.HTML").write_text("<html></html>", encoding="utf-8")
        worker = self.root / "service-worker.js"
        worker.write_text(
            "const GC_CACHE = 'test-cache';\n"
            "const GC_ASSETS = ['./appshell.html', './missing.png'];\n",
            encoding="utf-8",
        )

        fixes = repair_service_worker_file(worker, self.root)
        updated = worker.read_text(encoding="utf-8")

        self.assertIn("'./AppShell.HTML'", updated)
        self.assertIn("'./missing.png'", updated)
        self.assertEqual([fix["tag"] for fix in fixes], ["service-worker-precache"])

    def test_service_worker_dry_run_does_not_write(self):
        (self.root / "AppShell.HTML").write_text("<html></html>", encoding="utf-8")
        worker = self.root / "service-worker.js"
        original = "const GC_ASSETS = ['./appshell.html'];"
        worker.write_text(original, encoding="utf-8")

        fixes = repair_service_worker_file(worker, self.root, dry_run=True)

        self.assertEqual(len(fixes), 1)
        self.assertEqual(worker.read_text(encoding="utf-8"), original)

    def test_correct_reference_rejects_symlinked_asset_path(self):
        with tempfile.TemporaryDirectory() as outside_dir:
            outside = Path(outside_dir) / "Brand.PNG"
            outside.write_bytes(b"x")
            link = self.root / "linked-assets"
            link.symlink_to(outside.parent, target_is_directory=True)

            self.assertIsNone(
                correct_reference("linked-assets/brand.png", self.page, self.root)
            )

    def test_path_traversal_is_rejected(self):
        with tempfile.TemporaryDirectory() as outside_dir:
            outside = Path(outside_dir) / "outside.png"
            outside.write_bytes(b"x")
            self.assertIsNone(correct_reference("../outside.png", self.page, self.root))


    def test_nested_html_and_css_references_are_repaired(self):
        from scripts.auto_repair import run

        (self.root / "assets").mkdir()
        (self.root / "pages" / "about").mkdir(parents=True)
        (self.root / "assets" / "Brand.PNG").write_bytes(b"x")
        page = self.root / "pages" / "about" / "index.html"
        page.write_text('<img src="../../assets/brand.png">', encoding="utf-8")
        css = self.root / "assets" / "theme.css"
        css.write_text('body{background:url("brand.png")}', encoding="utf-8")

        report = run(self.root)

        self.assertEqual(report["fixed_count"], 2)
        self.assertIn("../../assets/Brand.PNG", page.read_text(encoding="utf-8"))
        self.assertIn('url("Brand.PNG")', css.read_text(encoding="utf-8"))

    def test_nested_ambiguous_asset_is_not_modified(self):
        from scripts.auto_repair import run

        (self.root / "assets").mkdir()
        (self.root / "assets" / "Brand.PNG").write_bytes(b"x")
        (self.root / "assets" / "BRAND.PNG").write_bytes(b"y")
        page = self.root / "pages"
        page.mkdir()
        html = page / "about.html"
        html.write_text('<img src="../assets/brand.png">', encoding="utf-8")

        report = run(self.root)

        self.assertEqual(report["fixed_count"], 0)
        self.assertIn("../assets/brand.png", html.read_text(encoding="utf-8"))


    def test_missing_css_closing_braces_are_repaired(self):
        from scripts.auto_repair import repair_css_file

        css = self.root / "main.css"
        css.write_text(
            '/* { ignored */\n@media (max-width: 600px) { .card { content: "}";',
            encoding="utf-8",
        )

        fixes = repair_css_file(css, self.root)

        updated = css.read_text(encoding="utf-8")
        self.assertEqual(updated.splitlines()[-2:], ["}", "}"])
        self.assertEqual(fixes[-1]["tag"], "css-closing-braces")

    def test_css_with_unmatched_closing_brace_is_not_modified(self):
        from scripts.auto_repair import repair_css_file

        css = self.root / "main.css"
        original = ".card{color:red}}"
        css.write_text(original, encoding="utf-8")

        fixes = repair_css_file(css, self.root)

        self.assertEqual(fixes, [])
        self.assertEqual(css.read_text(encoding="utf-8"), original)

    def test_css_with_unterminated_comment_is_not_modified(self):
        from scripts.auto_repair import repair_css_file

        css = self.root / "main.css"
        original = ".card{color:red; /* unfinished"
        css.write_text(original, encoding="utf-8")

        fixes = repair_css_file(css, self.root)

        self.assertEqual(fixes, [])
        self.assertEqual(css.read_text(encoding="utf-8"), original)


    def test_known_company_report_escaping_helper_is_restored(self):
        from scripts.auto_repair import repair_expense_escape_helper

        page = self.root / "index.html"
        page.write_text(
            '<script id="gc-company-report-enhancements-script">\n'
            '(()=>{\n const $=id=>document.getElementById(id);\n'
            ' const safe=escv("<report>");\n})();\n</script>',
            encoding="utf-8",
        )

        fixes = repair_expense_escape_helper(page, self.root)
        updated = page.read_text(encoding="utf-8")

        self.assertEqual(len(fixes), 1)
        self.assertIn("const escv=v=>String(v??'')", updated)
        self.assertEqual(repair_expense_escape_helper(page, self.root), [])

    def test_known_keyboard_module_escape_html_helper_is_restored(self):
        from scripts.auto_repair import repair_expense_escape_helper

        page = self.root / "index.html"
        page.write_text(
            '<script id="gc-phase4-keyboard-print-usability-js">\n'
            "(function(){\n 'use strict';\n"
            " const safe=escapeHTML('<table>');\n})();\n</script>",
            encoding="utf-8",
        )

        fixes = repair_expense_escape_helper(page, self.root)
        updated = page.read_text(encoding="utf-8")

        self.assertEqual(len(fixes), 1)
        self.assertIn("function escapeHTML(value)", updated)
        self.assertEqual(repair_expense_escape_helper(page, self.root), [])

    def test_known_bulk_module_escape_html_helper_is_restored(self):
        from scripts.auto_repair import repair_expense_escape_helper

        page = self.root / "index.html"
        page.write_text(
            '<script id="gc-phase6-bulk-record-management-js">\n'
            "(function(){\n 'use strict';\n"
            " window.gcPhase6BulkRecordManagementInstalled=true;\n"
            " const safe=escapeHTML('<record>');\n})();\n</script>",
            encoding="utf-8",
        )

        fixes = repair_expense_escape_helper(page, self.root)
        updated = page.read_text(encoding="utf-8")

        self.assertEqual(len(fixes), 1)
        self.assertIn("const escapeHTML=value=>String(value??'')", updated)
        self.assertEqual(repair_expense_escape_helper(page, self.root), [])

    def test_known_js_helper_dry_run_does_not_write(self):
        from scripts.auto_repair import repair_expense_escape_helper

        page = self.root / "index.html"
        original = (
            '<script id="gc-phase4-keyboard-print-usability-js">'
            "(function(){'use strict';const safe=escapeHTML('x')})();"
            "</script>"
        )
        page.write_text(original, encoding="utf-8")

        fixes = repair_expense_escape_helper(page, self.root, dry_run=True)

        self.assertEqual(len(fixes), 1)
        self.assertEqual(page.read_text(encoding="utf-8"), original)





class SafeMarkupAndImagePerformanceRepairTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.page = self.root / "index.html"

    def tearDown(self):
        self.temp.cleanup()

    def write_png(self, name="hero.png", width=640, height=360):
        data = (
            b"\x89PNG\r\n\x1a\n"
            + (13).to_bytes(4, "big")
            + b"IHDR"
            + width.to_bytes(4, "big")
            + height.to_bytes(4, "big")
            + b"\x08\x06\x00\x00\x00"
        )
        path = self.root / name
        path.write_bytes(data)
        return path

    def test_repairs_new_tab_security_decorative_alt_and_intrinsic_dimensions(self):
        self.write_png()
        original = (
            '<a href="https://example.test" target="_blank">Open</a>'
            '<img src="hero.png" aria-hidden="true">'
            '<img src="hero.png" role="presentation" width="320">'
        )
        self.page.write_text(original, encoding="utf-8")

        fixes = repair_safe_markup_and_image_performance(self.page, self.root)
        updated = self.page.read_text(encoding="utf-8")

        self.assertIn('target="_blank" rel="noopener noreferrer"', updated)
        self.assertIn('aria-hidden="true" alt="" width="640" height="360"', updated)
        self.assertIn('role="presentation" width="320" alt="" height="180"', updated)
        self.assertEqual(
            {item["tag"] for item in fixes},
            {
                "external-new-tab-link-security",
                "decorative-image-accessibility",
                "image-intrinsic-dimensions",
            },
        )
        self.assertEqual(repair_safe_markup_and_image_performance(self.page, self.root), [])

    def test_reads_webp_intrinsic_dimensions(self):
        payload = (
            b"RIFF" + (22).to_bytes(4, "little") + b"WEBP"
            + b"VP8X" + (10).to_bytes(4, "little")
            + b"\x00\x00\x00\x00"
            + (319).to_bytes(3, "little")
            + (179).to_bytes(3, "little")
        )
        (self.root / "hero.webp").write_bytes(payload)
        self.page.write_text('<img src="hero.webp">', encoding="utf-8")

        fixes = repair_safe_markup_and_image_performance(self.page, self.root)

        self.assertEqual(len(fixes), 1)
        self.assertIn('width="320" height="180"', self.page.read_text(encoding="utf-8"))

    def test_preserves_existing_rel_tokens_and_adds_only_missing_protection(self):
        self.page.write_text(
            '<a href="https://example.test" target="_blank" rel="external nofollow">Open</a>'
            '<a href="/internal" target="_blank" rel="noopener">Internal</a>',
            encoding="utf-8",
        )

        repair_safe_markup_and_image_performance(self.page, self.root)
        updated = self.page.read_text(encoding="utf-8")

        self.assertIn('rel="external nofollow noopener noreferrer"', updated)
        self.assertIn('rel="noopener noreferrer"', updated)

    def test_does_not_invent_alt_text_for_content_images_or_fetch_remote_dimensions(self):
        original = (
            '<img src="https://cdn.example.test/photo.jpg">'
            '<img src="missing.png" alt="Existing description">'
        )
        self.page.write_text(original, encoding="utf-8")

        fixes = repair_safe_markup_and_image_performance(self.page, self.root)

        self.assertEqual(fixes, [])
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)

    def test_dry_run_matches_apply_and_does_not_write(self):
        self.write_png()
        original = '<img src="hero.png" aria-hidden="true">'
        self.page.write_text(original, encoding="utf-8")

        preview = repair_safe_markup_and_image_performance(self.page, self.root, dry_run=True)
        self.assertGreaterEqual(len(preview), 2)
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)

        applied = repair_safe_markup_and_image_performance(self.page, self.root)
        self.assertEqual(preview, applied)
        self.assertNotEqual(self.page.read_text(encoding="utf-8"), original)

    def test_root_repair_preview_and_apply_match_and_are_idempotent(self):
        self.write_png()
        original = (
            '<a href="https://example.test" target="_blank">Open</a>'
            '<img src="hero.png" aria-hidden="true">'
        )
        self.page.write_text(original, encoding="utf-8")

        preview = run(self.root, dry_run=True)
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)

        applied = run(self.root)
        self.assertEqual(preview["fixes"], applied["fixes"])
        self.assertGreater(applied["fixed_count"], 0)
        self.assertEqual(run(self.root)["fixed_count"], 0)

    def test_malformed_image_headers_are_left_unchanged(self):
        (self.root / "broken.png").write_bytes(b"not an image")
        original = '<img src="broken.png">'
        self.page.write_text(original, encoding="utf-8")

        self.assertEqual(repair_safe_markup_and_image_performance(self.page, self.root), [])
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)


if __name__ == "__main__":
    unittest.main()


class RepairIdempotenceTests(unittest.TestCase):
    def test_dry_run_matches_apply_and_second_apply_is_noop(self):
        from scripts.auto_repair import run

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            (root / "assets").mkdir()
            (root / "assets" / "Brand.PNG").write_bytes(b"image")
            page = root / "index.html"
            page.write_text('<img src="./assets/brand.png">', encoding="utf-8")
            css = root / "main.css"
            css.write_text('body{background:url("./assets/brand.png")}', encoding="utf-8")

            preview = run(root, dry_run=True)
            applied = run(root)

            self.assertEqual(preview["fixed_count"], 2)
            self.assertEqual(preview["fixes"], applied["fixes"])
            self.assertEqual(applied["fixed_count"], 2)
            self.assertEqual(run(root)["fixed_count"], 0)
            self.assertEqual(page.read_text(encoding="utf-8"), '<img src="./assets/Brand.PNG">')
            self.assertEqual(css.read_text(encoding="utf-8"), 'body{background:url("./assets/Brand.PNG")}')


class ReportOutputSafetyTests(unittest.TestCase):
    def test_report_write_is_atomic_and_preserves_permissions(self):
        from scripts.auto_repair import _write_report

        with tempfile.TemporaryDirectory() as directory:
            report = Path(directory) / "report.json"
            report.write_text("old", encoding="utf-8")
            report.chmod(0o640)
            _write_report(report, '{"ok": true}')
            self.assertEqual(report.read_text(encoding="utf-8"), '{"ok": true}\n')
            self.assertEqual(report.stat().st_mode & 0o777, 0o640)
            self.assertEqual(list(Path(directory).glob(".report.json.*.tmp")), [])

    def test_report_write_rejects_symlink_target_without_touching_destination(self):
        from scripts.auto_repair import _write_report

        with tempfile.TemporaryDirectory() as directory, tempfile.TemporaryDirectory() as outside:
            target = Path(outside) / "protected.json"
            target.write_text("protected", encoding="utf-8")
            link = Path(directory) / "report.json"
            link.symlink_to(target)
            with self.assertRaises(OSError):
                _write_report(link, '{"changed": true}')
            self.assertEqual(target.read_text(encoding="utf-8"), "protected")

    def test_report_write_rejects_symlinked_parent(self):
        from scripts.auto_repair import _write_report

        with tempfile.TemporaryDirectory() as directory, tempfile.TemporaryDirectory() as outside:
            link = Path(directory) / "linked"
            link.symlink_to(outside, target_is_directory=True)
            with self.assertRaises(OSError):
                _write_report(link / "report.json", "{}")
            self.assertEqual(list(Path(outside).iterdir()), [])

    def test_report_write_does_not_create_missing_parent(self):
        from scripts.auto_repair import _write_report

        with tempfile.TemporaryDirectory() as directory:
            report = Path(directory) / "missing" / "report.json"
            with self.assertRaises(OSError):
                _write_report(report, "{}")
            self.assertFalse(report.parent.exists())



class LiabilityMarkupRepairTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.page = self.root / "index.html"

    def tearDown(self):
        self.temp.cleanup()

    def fixture(self, nav):
        return (
            '<script id="gc-liabilities-module-v1">'
            '<textarea id="gcLiabilityTerms" rows="2"/>'
            '<textarea id="gcLiabilityNotes" rows="2"/>'
            '<textarea id="gcLiabilityPaymentNotes" rows="2"/>'
            + nav
            + '</script>'
        )

    def test_repairs_only_known_liability_textareas_and_legacy_navigation(self):
        from scripts.auto_repair import repair_known_liability_module_markup

        self.page.write_text(
            self.fixture("const nav=clone.cloneNode(true);nav.textContent='Liabilities';nav.removeAttribute('id');"),
            encoding="utf-8",
        )
        fixes = repair_known_liability_module_markup(self.page, self.root)
        updated = self.page.read_text(encoding="utf-8")

        self.assertEqual(
            [item["tag"] for item in fixes],
            ["liability-textarea-html"] * 3 + ["liability-navigation-icon"],
        )
        self.assertEqual(updated.count("</textarea>"), 3)
        self.assertIn("gc-side-icon", updated)
        self.assertIn("gc-side-label", updated)
        self.assertEqual(repair_known_liability_module_markup(self.page, self.root), [])

    def test_dry_run_reports_repairs_without_writing(self):
        from scripts.auto_repair import repair_known_liability_module_markup

        original = self.fixture("nav.textContent='Liabilities';nav.removeAttribute('id');")
        self.page.write_text(original, encoding="utf-8")

        fixes = repair_known_liability_module_markup(self.page, self.root, dry_run=True)

        self.assertEqual(len(fixes), 4)
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)

    def test_does_not_touch_other_modules_or_unapproved_fields(self):
        from scripts.auto_repair import repair_known_liability_module_markup

        original = (
            '<script id="other-module"><textarea id="other" /></script>'
            '<script id="gc-liabilities-module-v1">'
            '<textarea id="customOther" />'
            "nav.textContent='Payments';"
            '</script>'
        )
        self.page.write_text(original, encoding="utf-8")

        fixes = repair_known_liability_module_markup(self.page, self.root)

        self.assertEqual(fixes, [])
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)

    def test_skips_missing_or_duplicate_liability_module_scripts(self):
        from scripts.auto_repair import repair_known_liability_module_markup

        for source in (
            '<script id="other"></script>',
            '<script id="gc-liabilities-module-v1"></script>'
            '<script id="gc-liabilities-module-v1"></script>',
        ):
            with self.subTest(source=source):
                self.page.write_text(source, encoding="utf-8")
                self.assertEqual(
                    repair_known_liability_module_markup(self.page, self.root),
                    [],
                )

    def test_integrates_with_root_repair_run_and_is_idempotent(self):
        from scripts.auto_repair import run

        self.page.write_text(
            self.fixture("nav.textContent='Liabilities';nav.removeAttribute('id');"),
            encoding="utf-8",
        )

        preview = run(self.root, dry_run=True)
        applied = run(self.root)

        self.assertEqual(preview["fixed_count"], 4)
        self.assertEqual(preview["fixes"], applied["fixes"])
        self.assertEqual(applied["fixed_count"], 4)
        self.assertEqual(run(self.root)["fixed_count"], 0)





class LoginPasswordToggleRepairTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.page = self.root / "index.html"

    def tearDown(self):
        self.temp.cleanup()

    def fixture(self, label_style="display:flex;align-items:center;gap:8px;margin:8px 0"):
        return (
            '<form id="authForm"><label style="' + label_style + '">'
            '<input id="showLoginPassword" style="width:auto;min-height:0" type="checkbox"/> '
            'SHOW PASSWORD</label></form>'
        )

    def test_repairs_only_the_show_password_label_hit_area(self):
        from scripts.auto_repair import repair_login_password_toggle_hit_area

        self.page.write_text(self.fixture(), encoding="utf-8")
        fixes = repair_login_password_toggle_hit_area(self.page, self.root)
        updated = self.page.read_text(encoding="utf-8")

        self.assertEqual(len(fixes), 1)
        self.assertEqual(fixes[0]["tag"], "login-password-toggle-hit-area")
        self.assertIn('margin:8px 0;min-height:32px', updated)
        self.assertIn('id="showLoginPassword" style="width:auto;min-height:0"', updated)
        self.assertEqual(repair_login_password_toggle_hit_area(self.page, self.root), [])

    def test_dry_run_reports_without_writing(self):
        from scripts.auto_repair import repair_login_password_toggle_hit_area

        original = self.fixture()
        self.page.write_text(original, encoding="utf-8")
        fixes = repair_login_password_toggle_hit_area(self.page, self.root, dry_run=True)

        self.assertEqual(len(fixes), 1)
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)

    def test_skips_unrelated_or_ambiguous_password_controls(self):
        from scripts.auto_repair import repair_login_password_toggle_hit_area

        unrelated = (
            '<label style="min-height:18px"><input id="other" type="checkbox"/> Other</label>'
        )
        self.page.write_text(unrelated, encoding="utf-8")
        self.assertEqual(repair_login_password_toggle_hit_area(self.page, self.root), [])

        duplicate = self.fixture() + self.fixture()
        self.page.write_text(duplicate, encoding="utf-8")
        self.assertEqual(repair_login_password_toggle_hit_area(self.page, self.root), [])
        self.assertEqual(self.page.read_text(encoding="utf-8"), duplicate)

    def test_existing_32px_hit_area_is_left_unchanged(self):
        from scripts.auto_repair import repair_login_password_toggle_hit_area

        original = self.fixture("display:flex;min-height:36px")
        self.page.write_text(original, encoding="utf-8")
        self.assertEqual(repair_login_password_toggle_hit_area(self.page, self.root), [])
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)

    def test_integrates_with_root_repair_run_and_is_idempotent(self):
        from scripts.auto_repair import run

        self.page.write_text(self.fixture(), encoding="utf-8")
        preview = run(self.root, dry_run=True)
        applied = run(self.root)

        self.assertEqual(preview["fixed_count"], 1)
        self.assertEqual(preview["fixes"], applied["fixes"])
        self.assertEqual(applied["fixed_count"], 1)
        self.assertEqual(run(self.root)["fixed_count"], 0)





class LoginCredentialLabelRepairTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.page = self.root / "index.html"

    def tearDown(self):
        self.temp.cleanup()

    def fixture(self):
        return (
            '<form id="authForm">'
            '<label>Email address</label><input id="email" type="email"/>'
            '<label>Password</label><input id="password" type="password"/>'
            '</form>'
        )

    def test_repairs_exact_email_and_password_label_associations(self):
        from scripts.auto_repair import repair_login_form_label_associations

        self.page.write_text(self.fixture(), encoding="utf-8")
        fixes = repair_login_form_label_associations(self.page, self.root)
        updated = self.page.read_text(encoding="utf-8")

        self.assertEqual(len(fixes), 2)
        self.assertIn('<label for="email">Email address</label>', updated)
        self.assertIn('<label for="password">Password</label>', updated)
        self.assertEqual(repair_login_form_label_associations(self.page, self.root), [])

    def test_dry_run_does_not_write(self):
        from scripts.auto_repair import repair_login_form_label_associations

        original = self.fixture()
        self.page.write_text(original, encoding="utf-8")
        fixes = repair_login_form_label_associations(self.page, self.root, dry_run=True)

        self.assertEqual(len(fixes), 2)
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)

    def test_skips_missing_or_ambiguous_login_form(self):
        from scripts.auto_repair import repair_login_form_label_associations

        for source in (
            '<form id="other"><label>Email address</label><input id="email"/></form>',
            '<form id="authForm"><label>Email address</label><input id="email"/></form>'
            '<form id="authForm"><label>Password</label><input id="password"/></form>',
            '<form id="authForm"><label>Email address</label><input id="email"/>'
            '<label>Email address</label><input id="email"/></form>',
        ):
            with self.subTest(source=source):
                self.page.write_text(source, encoding="utf-8")
                self.assertEqual(repair_login_form_label_associations(self.page, self.root), [])
                self.assertEqual(self.page.read_text(encoding="utf-8"), source)

    def test_integrates_with_root_repair_run_and_is_idempotent(self):
        from scripts.auto_repair import run

        self.page.write_text(self.fixture(), encoding="utf-8")
        preview = run(self.root, dry_run=True)
        applied = run(self.root)

        self.assertEqual(preview["fixed_count"], 2)
        self.assertEqual(preview["fixes"], applied["fixes"])
        self.assertEqual(applied["fixed_count"], 2)
        self.assertEqual(run(self.root)["fixed_count"], 0)

class HTMLIdReferenceRepairTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.page = self.root / "index.html"

    def tearDown(self):
        self.temp.cleanup()

    def test_repairs_case_only_fragment_label_and_aria_id_references(self):
        from scripts.auto_repair import repair_html_id_references

        original = (
            '<section id="Summary"></section>'
            '<a href="#summary">Summary</a>'
            '<label for="Email">Email</label><input id="email"/>'
            '<div id="helpPanel"></div>'
            '<button aria-controls="helppanel missingPanel">Open</button>'
        )
        self.page.write_text(original, encoding="utf-8")

        fixes = repair_html_id_references(self.page, self.root)
        updated = self.page.read_text(encoding="utf-8")

        self.assertEqual(len(fixes), 3)
        self.assertIn('href="#Summary"', updated)
        self.assertIn('for="email"', updated)
        self.assertIn('aria-controls="helpPanel missingPanel"', updated)
        self.assertEqual(repair_html_id_references(self.page, self.root), [])

    def test_dry_run_does_not_write_id_references(self):
        from scripts.auto_repair import repair_html_id_references

        original = '<div id="Reports"></div><a href="#reports">Reports</a>'
        self.page.write_text(original, encoding="utf-8")

        fixes = repair_html_id_references(self.page, self.root, dry_run=True)

        self.assertEqual(len(fixes), 1)
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)

    def test_ambiguous_casefold_targets_are_not_rewritten(self):
        from scripts.auto_repair import repair_html_id_references

        original = (
            '<div id="Panel"></div><div id="PANEL"></div>'
            '<a href="#panel">Open panel</a>'
        )
        self.page.write_text(original, encoding="utf-8")

        fixes = repair_html_id_references(self.page, self.root)

        self.assertEqual(fixes, [])
        self.assertEqual(self.page.read_text(encoding="utf-8"), original)


class CachedBundleRepairTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.bundle = self.root / "gc-app-v1.js"

    def tearDown(self):
        self.temp.cleanup()

    def test_repairs_known_missing_escape_helper_inside_bundle_marker(self):
        from scripts.auto_repair import repair_expense_escape_helper

        original = (
            "/* GC bundle script 01: gc-expenses-upgrade */\n"
            "(()=>{const $=id=>document.getElementById(id);"
            "const html=escv('<expense>');})();\n"
            "/* GC bundle script 02: next-module */\n"
        )
        self.bundle.write_text(original, encoding="utf-8")

        preview = repair_expense_escape_helper(self.bundle, self.root, dry_run=True)
        self.assertEqual(len(preview), 1)
        self.assertEqual(self.bundle.read_text(encoding="utf-8"), original)

        applied = repair_expense_escape_helper(self.bundle, self.root)
        updated = self.bundle.read_text(encoding="utf-8")

        self.assertEqual(preview, applied)
        self.assertIn("const escv=v=>String(v??'')", updated)
        self.assertLess(updated.index("const escv="), updated.index("const html=escv"))
        self.assertIn("/* GC bundle script 02: next-module */", updated)
        self.assertEqual(repair_expense_escape_helper(self.bundle, self.root), [])

    def test_repairs_known_liabilities_markup_inside_bundle_marker(self):
        from scripts.auto_repair import repair_known_liability_module_markup

        original = (
            "/* GC bundle script 47: gc-liabilities-module-v1 */\n"
            "const form='<textarea id=\"gcLiabilityTerms\"/>"
            "<textarea id=\"gcLiabilityNotes\"/>"
            "<textarea id=\"gcLiabilityPaymentNotes\"/>';"
            "nav.textContent='Liabilities';nav.removeAttribute('id');\n"
            "/* GC bundle script 48: next-module */"
        )
        self.bundle.write_text(original, encoding="utf-8")

        preview = repair_known_liability_module_markup(self.bundle, self.root, dry_run=True)
        applied = repair_known_liability_module_markup(self.bundle, self.root)
        updated = self.bundle.read_text(encoding="utf-8")

        self.assertEqual(len(preview), 4)
        self.assertEqual(preview, applied)
        self.assertEqual(updated.count("</textarea>"), 3)
        self.assertIn("gc-side-icon", updated)
        self.assertIn("gc-side-label", updated)
        self.assertIn("/* GC bundle script 48: next-module */", updated)
        self.assertEqual(repair_known_liability_module_markup(self.bundle, self.root), [])

    def test_bundle_module_matcher_fails_closed_when_marker_is_duplicated(self):
        from scripts.auto_repair import repair_expense_escape_helper

        original = (
            "/* GC bundle script 01: gc-expenses-upgrade */"
            "const $=id=>document.getElementById(id);const x=escv('x');"
            "/* GC bundle script 02: gc-expenses-upgrade */"
            "const $=id=>document.getElementById(id);const y=escv('y');"
        )
        self.bundle.write_text(original, encoding="utf-8")

        self.assertEqual(repair_expense_escape_helper(self.bundle, self.root), [])
        self.assertEqual(self.bundle.read_text(encoding="utf-8"), original)


class AppBundlePrecacheRepairTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.index = self.root / "index.html"
        self.bundle = self.root / "gc-app-v1.js"
        self.worker = self.root / "service-worker.js"
        self.index.write_text(
            '<script src="./gc-app-v1.js?v=6"></script>',
            encoding="utf-8",
        )
        self.bundle.write_text("// app bundle", encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

    def test_missing_app_bundle_is_added_to_offline_precache(self):
        from scripts.auto_repair import repair_app_bundle_precache

        original = "const GC_ASSETS = [\n  './index.html',\n  './manifest.webmanifest'\n];\n"
        self.worker.write_text(original, encoding="utf-8")

        preview = repair_app_bundle_precache(
            self.index, self.worker, self.root, dry_run=True
        )
        self.assertEqual(len(preview), 1)
        self.assertEqual(self.worker.read_text(encoding="utf-8"), original)

        applied = repair_app_bundle_precache(self.index, self.worker, self.root)
        updated = self.worker.read_text(encoding="utf-8")

        self.assertEqual(preview, applied)
        self.assertIn("'./gc-app-v1.js?v=6'", updated)
        self.assertEqual(
            repair_app_bundle_precache(self.index, self.worker, self.root), []
        )

    def test_stale_app_bundle_version_is_updated_in_offline_precache(self):
        from scripts.auto_repair import repair_app_bundle_precache

        self.worker.write_text(
            "const GC_ASSETS = ['./index.html', './gc-app-v1.js?v=5'];",
            encoding="utf-8",
        )

        fixes = repair_app_bundle_precache(self.index, self.worker, self.root)

        self.assertEqual(len(fixes), 1)
        self.assertIn("./gc-app-v1.js?v=6", self.worker.read_text(encoding="utf-8"))
        self.assertNotIn("./gc-app-v1.js?v=5", self.worker.read_text(encoding="utf-8"))

    def test_duplicate_bundle_precache_entries_are_left_for_review(self):
        from scripts.auto_repair import repair_app_bundle_precache

        original = (
            "const GC_ASSETS = ['./index.html', './gc-app-v1.js?v=5', "
            "'./gc-app-v1.js?v=6'];"
        )
        self.worker.write_text(original, encoding="utf-8")

        fixes = repair_app_bundle_precache(self.index, self.worker, self.root)

        self.assertEqual(fixes, [])
        self.assertEqual(self.worker.read_text(encoding="utf-8"), original)


class ExpandedRepairRunIntegrationTests(unittest.TestCase):
    def test_preview_apply_and_repeat_apply_match_for_bundle_html_and_precache_fixes(self):
        from scripts.auto_repair import run

        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory).resolve()
            (root / "gc-app-v1.js").write_text(
                "/* GC bundle script 01: gc-expenses-upgrade */\n"
                "(()=>{const $=id=>document.getElementById(id);"
                "const html=escv('<expense>');})();\n"
                "/* GC bundle script 47: gc-liabilities-module-v1 */\n"
                "const form='<textarea id=\"gcLiabilityTerms\"/>"
                "<textarea id=\"gcLiabilityNotes\"/>"
                "<textarea id=\"gcLiabilityPaymentNotes\"/>';"
                "nav.textContent='Liabilities';nav.removeAttribute('id');\n"
                "/* GC bundle script 48: next-module */",
                encoding="utf-8",
            )
            (root / "index.html").write_text(
                '<script src="./gc-app-v1.js?v=6"></script>'
                '<div id="Dashboard"></div><a href="#dashboard">Home</a>',
                encoding="utf-8",
            )
            (root / "service-worker.js").write_text(
                "const GC_ASSETS = ['./index.html'];",
                encoding="utf-8",
            )

            preview = run(root, dry_run=True)
            applied = run(root)

            self.assertEqual(preview["fixes"], applied["fixes"])
            self.assertGreaterEqual(applied["fixed_count"], 7)
            self.assertEqual(run(root)["fixed_count"], 0)
            self.assertIn("const escv=", (root / "gc-app-v1.js").read_text(encoding="utf-8"))
            self.assertIn('href="#Dashboard"', (root / "index.html").read_text(encoding="utf-8"))
            self.assertIn("./gc-app-v1.js?v=6", (root / "service-worker.js").read_text(encoding="utf-8"))

