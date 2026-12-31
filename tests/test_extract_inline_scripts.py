import tempfile
import unittest
from pathlib import Path

from scripts.extract_inline_scripts import extract


class InlineScriptExtractionTests(unittest.TestCase):
    def test_extracts_inline_javascript_and_skips_external_and_json_scripts(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "index.html").write_text(
                """<!doctype html>
                <script id="inline-one">window.one = 1;</script>
                <script src="https://cdn.example.test/app.js"></script>
                <script type="application/json">{"config": true}</script>
                <script type="module" id="inline-two">export const two = 2;</script>
                """,
                encoding="utf-8",
            )
            output = root / ".security-scan" / "inline"

            count = extract(root, output)

            files = sorted(output.glob("*.js"))
            self.assertEqual(count, 2)
            self.assertEqual(len(files), 2)
            contents = [file.read_text(encoding="utf-8") for file in files]
            self.assertTrue(any("window.one = 1;" in value for value in contents))
            self.assertTrue(any("export const two = 2;" in value for value in contents))
            self.assertFalse(any("config" in value for value in contents))

    def test_extracts_scripts_from_nested_html(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            nested = root / "pages" / "reports"
            nested.mkdir(parents=True)
            (nested / "index.html").write_text(
                '<script>window.reportReady = true;</script>', encoding="utf-8"
            )
            (root / "vendor").mkdir()
            (root / "vendor" / "third-party.html").write_text(
                '<script>window.vendor = true;</script>', encoding="utf-8"
            )
            output = root / ".security-scan" / "inline"

            count = extract(root, output)

            self.assertEqual(count, 1)
            extracted = next(output.glob("*.js")).read_text(encoding="utf-8")
            self.assertIn("pages/reports/index.html", extracted)
            self.assertIn("window.reportReady = true;", extracted)
            self.assertNotIn("window.vendor", extracted)

    def test_rebuilds_output_directory_without_stale_scripts(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "index.html").write_text(
                "<script>window.current = true;</script>", encoding="utf-8"
            )
            output = root / ".security-scan" / "inline"
            output.mkdir(parents=True)
            (output / "stale.js").write_text("old", encoding="utf-8")

            count = extract(root, output)

            self.assertEqual(count, 1)
            self.assertFalse((output / "stale.js").exists())
            self.assertEqual(len(list(output.glob("*.js"))), 1)


if __name__ == "__main__":
    unittest.main()
