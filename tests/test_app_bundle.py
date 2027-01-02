import unittest
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


class ScriptParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.inline = []
        self.external = []

    def handle_starttag(self, tag, attrs):
        if tag.lower() != "script":
            return
        values = dict(attrs)
        if values.get("src"):
            self.external.append(values["src"])
        else:
            self.inline.append(values.get("id", ""))


class AppBundleTests(unittest.TestCase):
    def setUp(self):
        self.html = (ROOT / "index.html").read_text(encoding="utf-8")
        self.bundle = (ROOT / "gc-app-v1.js").read_text(encoding="utf-8")

    def test_early_device_detection_stays_inline_and_app_code_is_external(self):
        parser = ScriptParser()
        parser.feed(self.html)
        parser.close()
        self.assertEqual(parser.inline, ["gc-device-mode-detection-v64"])
        self.assertIn("./gc-app-v1.js?v=4", parser.external)
        self.assertIn("gc-app-v1.js?v=4", self.html)

    def test_bundle_preserves_core_and_later_feature_modules_in_original_order(self):
        markers = [
            "/* GC bundle script 01: unnamed */",
            "/* GC bundle script 02: gc-related-section-panel */",
            "/* GC bundle script 03: gc-dashboard-upgrades-js */",
            "/* GC bundle script 19: gc-phase3-search-notifications-reports-js */",
            "/* GC bundle script 47: gc-liabilities-module-v1 */",
            "/* GC bundle script 50: unnamed */",
        ]
        positions = [self.bundle.index(marker) for marker in markers]
        self.assertEqual(positions, sorted(positions))
        self.assertIn("function themedConfirm", self.bundle)
        self.assertIn("let gcTransfers", self.bundle)
        self.assertIn("gcTradeReceivables", self.bundle)

    def test_table_html_to_text_uses_inert_parser_and_single_pass_entity_decoding(self):
        self.assertIn("new DOMParser().parseFromString", self.bundle)
        self.assertIn("parsed.querySelectorAll('script,style,template')", self.bundle)
        self.assertNotIn(".replace(/<[^>]*>/g,'')", self.bundle)
        self.assertNotIn(".replace(/&amp;/gi,'&')", self.bundle)
        self.assertIn("duration|no\\.?)$/.test(x)", self.bundle)

    def test_html_payload_is_reduced_and_bundle_is_present(self):
        html_bytes = (ROOT / "index.html").stat().st_size
        bundle_bytes = (ROOT / "gc-app-v1.js").stat().st_size
        self.assertLess(html_bytes, 700 * 1024)
        self.assertGreater(bundle_bytes, 800 * 1024)
        self.assertLess(bundle_bytes, 1024 * 1024)


if __name__ == "__main__":
    unittest.main()
