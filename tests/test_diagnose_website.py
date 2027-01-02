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




    def test_classifies_structured_browser_runtime_and_network_failures(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "browser-diagnostics.json").write_text(
                json.dumps({
                    "status": "failed",
                    "failure": {"message": "Browser smoke test failed"},
                    "pageErrors": [
                        {"message": "Cannot read properties of null", "stack": "at saveRecord (index.html:20)"}
                    ],
                    "consoleErrors": [
                        {"message": "TypeError: item is undefined", "location": {"url": "https://site.test/index.html"}}
                    ],
                    "failedRequests": [
                        {"sameOrigin": True, "method": "GET", "url": "https://site.test/app.js", "failure": "net::ERR_ABORTED"}
                    ],
                    "httpErrors": [
                        {"sameOrigin": False, "status": 503, "url": "https://api.example.test/rest/v1/data"}
                    ],
                    "visualWarnings": [
                        {"category": "cards-outside-viewport", "viewport": 390, "count": 1, "samples": [{"className": "mini-card"}]},
                        {"category": "very-small-text", "viewport": 390, "count": 2, "samples": [{"fontSize": 9}]},
                        {"category": "small-touch-targets", "viewport": 390, "count": 1, "samples": [{"width": 24, "height": 24}]}
                    ]
                }),
                encoding="utf-8",
            )

            report = diagnose(root)
            categories = {item["category"] for item in report["findings"]}

            self.assertEqual(report["status"], "findings")
            self.assertIn("browser-smoke-failure", categories)
            self.assertIn("javascript-runtime-error", categories)
            self.assertIn("javascript-console-exception", categories)
            self.assertIn("same-origin-request-failure", categories)
            self.assertIn("external-http-error", categories)
            self.assertIn("cards-outside-viewport", categories)
            self.assertIn("very-small-mobile-text", categories)
            self.assertIn("small-mobile-touch-targets", categories)

    def test_structured_browser_diagnostics_do_not_expose_query_strings(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "browser-diagnostics.json").write_text(
                json.dumps({
                    "status": "passed",
                    "failedRequests": [
                        {"sameOrigin": True, "method": "GET", "url": "https://site.test/app.js", "failure": "timeout"}
                    ]
                }),
                encoding="utf-8",
            )

            report = diagnose(root)
            evidence = " ".join(item["evidence"] for item in report["findings"])
            self.assertNotIn("access_token", evidence)



    def test_aggregates_the_same_touch_target_across_viewports(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            sample = {
                "tag": "input",
                "id": "showLoginPassword",
                "label": "SHOW PASSWORD",
                "measuredAs": "associated-label",
                "width": 140,
                "height": 18,
            }
            (root / "browser-diagnostics.json").write_text(
                json.dumps({
                    "status": "passed",
                    "visualWarnings": [
                        {"category": "small-touch-targets", "viewport": width, "count": 1, "samples": [sample]}
                        for width in (320, 360, 390)
                    ]
                }),
                encoding="utf-8",
            )

            report = diagnose(root)
            findings = [
                item for item in report["findings"]
                if item["category"] == "small-mobile-touch-targets"
            ]

            self.assertEqual(len(findings), 1)
            self.assertIn("1 distinct visible controls", findings[0]["evidence"])
            self.assertIn("320, 360, 390", findings[0]["evidence"])
            self.assertIn("associated-label", findings[0]["evidence"])

    def test_classifies_small_login_password_toggle_hit_area(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "report.txt").write_text(
                "FAIL: Login SHOW PASSWORD label tap area is below 32px.\n",
                encoding="utf-8",
            )

            report = diagnose(root)
            finding = next(
                item for item in report["findings"]
                if item["category"] == "login-password-toggle-hit-area"
            )

            self.assertEqual(finding["severity"], "low")
            self.assertIn("32px", finding["evidence"])


    def test_classifies_missing_navigation_page_target(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "report.txt").write_text(
                "FAIL: Navigation target has no matching page section: unknown-page\n",
                encoding="utf-8",
            )

            report = diagnose(root)
            finding = next(
                item for item in report["findings"]
                if item["category"] == "navigation-target-missing"
            )

            self.assertEqual(finding["severity"], "high")
            self.assertIn("unknown-page", finding["evidence"])


    def test_classifies_login_form_fields_missing_explicit_labels(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "report.txt").write_text(
                "FAIL: Login form field is missing an associated label: email\n",
                encoding="utf-8",
            )

            report = diagnose(root)
            finding = next(
                item for item in report["findings"]
                if item["category"] == "form-control-label-missing"
            )

            self.assertEqual(finding["severity"], "medium")
            self.assertIn("email", finding["evidence"])



    def test_failed_workflow_checks_become_unresolved_findings(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "workflow-status.json").write_text(
                json.dumps({
                    "checks": [
                        {"name": "unit-tests", "outcome": "failure"},
                        {"name": "local-browser", "outcome": "skipped"},
                    ]
                }),
                encoding="utf-8",
            )
            repair = root / "auto-repair.json"
            repair.write_text(json.dumps({"fixed_count": 0, "fixes": []}), encoding="utf-8")
            (root / "repair-preview.json").write_text(
                json.dumps({"fixed_count": 0, "fixes": []}), encoding="utf-8"
            )

            report = diagnose(root, repair)

            self.assertEqual(report["status"], "findings")
            self.assertEqual(report["unresolved_count"], 1)
            self.assertEqual(report["failed_checks"], [{"name": "unit-tests", "outcome": "failure"}])
            finding = next(item for item in report["unresolved_findings"] if item["category"] == "workflow-check-failed")
            self.assertIn("unit-tests", finding["evidence"])

    def test_blocked_auto_repair_pull_request_permission_has_exact_manual_fix(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "workflow-status.json").write_text(
                json.dumps({"checks": [{"name": "commit-repairs", "outcome": "failure"}]}),
                encoding="utf-8",
            )
            (root / "commit-repairs.txt").write_text(
                "pull request create failed: GraphQL: GitHub Actions is not permitted to create or approve pull requests (createPullRequest)\\n",
                encoding="utf-8",
            )

            report = diagnose(root)
            finding = next(
                item for item in report["unresolved_findings"]
                if item["category"] == "repair-pull-request-permission"
            )

            self.assertIn("GITHUB_TOKEN", finding["probable_cause"])
            self.assertIn("Settings > Actions > General > Workflow permissions", finding["recommended_action"])
            self.assertIn("Allow GitHub Actions to create and approve pull requests", finding["recommended_action"])

    def test_failed_bundle_verification_includes_specific_log_evidence(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "workflow-status.json").write_text(
                json.dumps({"checks": [{"name": "verify-source", "outcome": "failure"}]}),
                encoding="utf-8",
            )
            (root / "source-verification.txt").write_text(
                "WEBSITE VERIFICATION FAILED\nFAIL: Liabilities module script is missing or duplicated.\n",
                encoding="utf-8",
            )

            report = diagnose(root)
            finding = next(
                item for item in report["unresolved_findings"]
                if item["category"] == "liability-module-bundle-validation"
            )

            self.assertIn("gc-app-v1.js", finding["probable_cause"])
            self.assertIn("Liabilities module script is missing or duplicated", finding["evidence"])
            self.assertIn("preserved gc-liabilities-module-v1 bundle marker", finding["recommended_action"])

    def test_failed_receivables_check_includes_assertion_and_bundle_cause(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "workflow-status.json").write_text(
                json.dumps({"checks": [{"name": "receivables", "outcome": "failure"}]}),
                encoding="utf-8",
            )
            (root / "receivables-tests.txt").write_text(
                "AssertionError [ERR_ASSERTION]: Trade receivable payment must create its linked income transaction\n",
                encoding="utf-8",
            )

            report = diagnose(root)
            finding = next(
                item for item in report["unresolved_findings"]
                if item["category"] == "receivables-test-source-location"
            )

            self.assertIn("gc-app-v1.js", finding["probable_cause"])
            self.assertIn("Trade receivable payment must create its linked income transaction", finding["evidence"])
            self.assertIn("transaction area", finding["recommended_action"])

    def test_missing_preview_and_repair_reports_are_explicit(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            report = diagnose(root, root / "auto-repair.json")
            categories = {item["category"] for item in report["unresolved_findings"]}

            self.assertIn("repair-preview-missing", categories)
            self.assertIn("repair-report-missing", categories)
            self.assertEqual(report["unresolved_count"], 2)

    def test_preview_and_apply_must_report_identical_fix_sets(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "repair-preview.json").write_text(
                json.dumps({"fixes": [{"file": "index.html", "tag": "safe-fix"}]}),
                encoding="utf-8",
            )
            repair = root / "auto-repair.json"
            repair.write_text(
                json.dumps({"fixed_count": 0, "fixes": [], "changed_files": []}),
                encoding="utf-8",
            )

            report = diagnose(root, repair)
            finding = next(
                item for item in report["unresolved_findings"]
                if item["category"] == "repair-preview-apply-mismatch"
            )

            self.assertEqual(finding["severity"], "critical")
            self.assertEqual(report["repair_summary"]["preview_count"], 1)

    def test_information_only_repairs_do_not_trigger_unresolved_alerts(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            (root / "live-site.json").write_text(
                json.dumps({"success": True, "errors": [], "assets_checked": 12}),
                encoding="utf-8",
            )

            report = diagnose(root)

            self.assertEqual(report["status"], "clear")
            self.assertEqual(report["unresolved_count"], 0)

if __name__ == "__main__":
    unittest.main()
