import tempfile
import unittest
from pathlib import Path

from scripts.auto_repair import correct_reference


class CorrectReferenceTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name).resolve()
        self.page = self.root / "index.html"
        self.page.write_text("<html></html>", encoding="utf-8")

    def tearDown(self):
        self.temp.cleanup()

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

    def test_path_traversal_is_rejected(self):
        with tempfile.TemporaryDirectory() as outside_dir:
            outside = Path(outside_dir) / "outside.png"
            outside.write_bytes(b"x")
            self.assertIsNone(correct_reference("../outside.png", self.page, self.root))


if __name__ == "__main__":
    unittest.main()
