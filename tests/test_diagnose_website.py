import json
import tempfile
import unittest
from pathlib import Path

from scripts.diagnose_website import diagnose


class WebsiteDiagnosticsTests(unittest.TestCase):
    def test_classifies_missing_production_asset(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "live-site.json").write_text(
                json.dumps({
                    "success": False,
                    "errors": ["Asset returned HTTP 404: https://example.test/missing.css"]
                }),
                encoding="utf-8",
            )

            report = diagnose(root)

            self.assertEqual(report["status"], "findings")
            self.assertIn(
                "missing-production-asset",
                [item["category"] for item in report["findings"]],
            )

    def test_classifies_javascript_syntax_failure(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "javascript.txt").write_text(
                "SyntaxError: Unexpected token\nFAIL: audit/inline-js/inline-003.js\n",
                encoding="utf-8",
            )

            report = diagnose(root)

            finding = next(item for item in report["findings"] if item["category"] == "javascript-syntax")
            self.assertEqual(finding["severity"], "high")
            self.assertIn("parse", finding["probable_cause"])

    def test_classifies_performance_bottlenecks(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "live-performance.json").write_text(
                json.dumps({
                    "viewports": [{
                        "viewport": 390,
                        "sameOriginResponsesWithoutCacheHeader": 2,
                        "metrics": {
                            "navigation": {"documentDecodedBytes": 2_500_000},
                            "resources": {"totalTransferBytes": 9_000_000},
                            "vitals": {"lcp": 5100, "cls": 0.31}
                        }
                    }]
                }),
                encoding="utf-8",
            )

            report = diagnose(root)
            categories = {item["category"] for item in report["findings"]}

            self.assertEqual(report["status"], "findings")
            self.assertIn("large-html-document", categories)
            self.assertIn("heavy-resource-payload", categories)
            self.assertIn("slow-largest-contentful-paint", categories)
            self.assertIn("layout-instability", categories)
            self.assertIn("cache-policy-review", categories)

    def test_reports_clear_when_no_audit_failures_exist(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "live-site.json").write_text(
                json.dumps({"success": True, "errors": [], "assets_checked": 12}),
                encoding="utf-8",
            )

            report = diagnose(root)

            self.assertEqual(report["status"], "clear")
            self.assertEqual(report["finding_count"], 1)
            self.assertEqual(report["findings"][0]["severity"], "info")


    def test_classifies_liability_form_and_navigation_integrity_errors(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "report.txt").write_text(
                "FAIL: Invalid self-closing textarea in liabilities module: gcLiabilityTerms\n"
                "FAIL: Liabilities navigation is missing its dedicated section icon or label.\n",
                encoding="utf-8",
            )

            report = diagnose(root)
            by_category = {item["category"]: item for item in report["findings"]}

            self.assertEqual(report["status"], "findings")
            self.assertIn("liability-form-markup", by_category)
            self.assertIn("liability-navigation-integrity", by_category)



if __name__ == "__main__":
    unittest.main()
