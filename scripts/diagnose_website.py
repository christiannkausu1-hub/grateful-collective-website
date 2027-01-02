#!/usr/bin/env python3
"""Turn website audit artifacts into evidence-backed probable-cause diagnostics."""

from __future__ import annotations

import argparse
import json
from pathlib import Path
import re


def read_text(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


def read_json(path: Path):
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return None


CHECK_LOGS = {
    "playwright-install": "playwright-install.txt",
    "chromium-deps": "chromium-dependencies.txt",
    "chromium-install": "chromium-install.txt",
    "unit-tests": "unit-tests.txt",
    "repair-preview": "repair-preview.log",
    "repair-apply": "repair-apply.log",
    "verify-source": "source-verification.txt",
    "working-capital": "working-capital-tests.txt",
    "receivables": "receivables-tests.txt",
    "local-server": "local-server.txt",
    "local-browser": "local-browser-smoke.txt",
    "local-browser-deep": "local-browser-deep-smoke.txt",
    "local-performance": "local-performance.json",
    "commit-repairs": "commit-repairs.txt",
    "live-smoke": "live-browser-smoke.txt",
    "rollback": "rollback.txt",
    "rollback-deploy": "rollback-deploy.txt",
    "rollback-retest": "rollback-retest.txt",
    "mark-last-known-good": "mark-last-known-good.txt",
}


def diagnose(reports_dir: Path, repair_report: Path | None = None) -> dict:
    findings: list[dict[str, str]] = []
    seen: set[tuple[str, str]] = set()

    def add(severity: str, category: str, evidence: str, cause: str, recommendation: str):
        key = (category, evidence)
        if key in seen:
            return
        seen.add(key)
        findings.append({
            "severity": severity,
            "category": category,
            "evidence": evidence[:1200],
            "probable_cause": cause,
            "recommended_action": recommendation,
        })

    live = read_json(reports_dir / "live-site.json")
    if isinstance(live, dict):
        if live.get("success") is False:
            for error in live.get("errors", []):
                message = str(error)
                if re.search(r"HTTP 5\d\d|request failed|timed out|connection", message, re.I):
                    add("critical", "production-origin", message,
                        "The deployed origin or its upstream delivery path is unavailable or returning server errors.",
                        "Check the Cloudflare Pages deployment and origin availability; compare the latest successful deployment before changing application code.")
                elif re.search(r"HTTP 404|Missing local|Asset returned HTTP 404", message, re.I):
                    add("high", "missing-production-asset", message,
                        "The deployed HTML or CSS references a file that is absent at the expected path, possibly due to a path or filename-case mismatch.",
                        "Compare the reference with the repository path and filename casing; restore the asset or correct the reference, then rerun the public asset audit.")
                elif re.search(r"content type|HTML content type", message, re.I):
                    add("high", "content-type", message,
                        "Cloudflare Pages may be serving the resource with an incorrect MIME type or the URL may resolve to the wrong document.",
                        "Check the deployed file extension, Pages response headers, and any rewrite rules.")
                elif re.search(r"title|search input|search results container", message, re.I):
                    add("high", "unexpected-deployment-content", message,
                        "The deployed HTML may be stale, incomplete, or from an unexpected build output directory.",
                        "Compare the deployed commit and root document with the current main branch; verify the Pages build output directory.")
                else:
                    add("medium", "production-audit", message,
                        "The public-site auditor detected a condition that needs source and deployment comparison.",
                        "Inspect the cited URL or HTML condition in the audit artifact before changing code.")
        else:
            add("info", "production-audit", "Public homepage and discovered same-origin assets passed.",
                "No production-origin or asset failure was detected by the public-site auditor.",
                "Continue scheduled checks; this does not prove authenticated business workflows.")

    for filename in ("javascript.txt", "css.txt", "sql.txt", "local-assets.txt", "report.txt"):
        content = read_text(reports_dir / filename)
        for line in content.splitlines():
            if "FAIL:" not in line and "ERROR:" not in line:
                continue
            if filename == "javascript.txt":
                add("high", "javascript-syntax", line,
                    "A JavaScript file or extracted inline script did not parse successfully.",
                    "Use the file and parser error in the audit log to locate the syntax defect; apply a narrow, tested repair and rerun the syntax suite.")
            elif filename == "css.txt":
                add("medium", "css-validation", line,
                    "A stylesheet contains an invalid or structurally unbalanced CSS construct.",
                    "Inspect the cited stylesheet and fix only the reported declaration or unmatched block; rerun CSS validation.")
            elif filename == "sql.txt":
                add("high", "database-sql-validation", line,
                    "A migration or RPC SQL statement failed static parsing or coverage validation.",
                    "Review the migration and RPC reference together; do not apply production SQL until schema and migration history are reconciled.")
            elif filename == "local-assets.txt":
                add("high", "local-asset-reference", line,
                    "A local asset reference does not resolve to a file in the repository.",
                    "Check the exact relative path and filename case; use the deterministic asset repair only when the match is unique.")
            elif re.search(r"liabilit.*(?:textarea|form field|module)", line, re.I):
                add("high", "liability-form-markup", line,
                    "The liabilities page contains invalid embedded form markup or is missing a required form field.",
                    "Inspect the liabilities module template; only use the exact deterministic textarea repair when the field identity is unambiguous, then rerun source and browser checks.")
            elif "Login form field is missing an associated label:" in line:
                add("medium", "form-control-label-missing", line,
                    "A login credential field has placeholder text but is not programmatically associated with its visible label.",
                    "Add a matching label for attribute to the exact login input ID; do not rely on placeholder text as the only field label.")
            elif "SHOW PASSWORD label tap area is below 32px" in line:
                add("low", "login-password-toggle-hit-area", line,
                    "The password visibility checkbox has a label hit area shorter than the mobile tap-height threshold.",
                    "Increase only the SHOW PASSWORD label's minimum height to 32px; preserve the checkbox size and login behavior.")
            elif "Navigation target has no matching page section:" in line:
                add("high", "navigation-target-missing", line,
                    "A visible menu item points to a page that is neither present in the static HTML nor declared as a literal dynamically-created page section.",
                    "Check the navigation data-page value against the owning page module; do not invent a destination or remove an item without confirming its intended workflow.")
            elif re.search(r"liabilit.*(?:navigation|icon|label)", line, re.I):
                add("medium", "liability-navigation-integrity", line,
                    "The dynamically-created liabilities navigation item may have lost its section icon or accessible label.",
                    "Restore the dedicated icon and label in the liabilities module and verify the generated navigation item.")
            else:
                add("medium", "static-site-validation", line,
                    "A static HTML, manifest, or local-resource invariant failed.",
                    "Use the failed invariant as the starting point and correct the source file that owns it.")

    browser_logs = (
        "live-browser-smoke.txt",
        "live-browser-deep-smoke.txt",
        "rollback-browser-smoke.txt",
    )
    for filename in browser_logs:
        content = read_text(reports_dir / filename)
        for pattern, category, cause, recommendation in (
            (r"ReferenceError|is not defined", "javascript-reference-error",
             "A browser code path refers to a variable or helper that is not defined in that execution scope.",
             "Identify the exact script and call site; add or restore only the owning module's tested helper or correct the scope/order."),
            (r"TypeError|Cannot read propert|undefined is not an object", "javascript-runtime-error",
             "A browser code path accessed a property or method on a null or undefined value.",
             "Trace the failing element/data state and add a narrowly scoped existence or state guard; add a regression test."),
            (r"ERR_NAME_NOT_RESOLVED|ERR_CONNECTION|net::ERR_", "browser-network-error",
             "A browser request could not reach a required host or resource.",
             "Check DNS, the external provider, CSP, and the referenced URL before changing application logic."),
        ):
            match = re.search(pattern, content, re.I)
            if match:
                excerpt = content[max(0, match.start() - 180):match.start() + 420].strip()
                add("high", category, filename + ": " + excerpt, cause, recommendation)

    browser_report = read_json(reports_dir / "browser-diagnostics.json")
    if isinstance(browser_report, dict):
        if browser_report.get("status") == "failed":
            failure = browser_report.get("failure") or {}
            add("high", "browser-smoke-failure",
                str(failure.get("message") or "Unauthenticated browser smoke test failed."),
                "The browser could not complete its public-page structural, responsive, or keyboard verification.",
                "Review the attached browser-failure screenshot and structured event report; reproduce the failure locally before changing application code.")
        for item in browser_report.get("pageErrors", []):
            if isinstance(item, dict):
                message = str(item.get("message") or item)
                stack = str(item.get("stack") or "")
                add("high", "javascript-runtime-error",
                    message + (("\n" + stack[:700]) if stack else ""),
                    "A page-level JavaScript exception interrupted execution in the browser.",
                    "Use the stack trace to identify the owning script and lifecycle; add a narrow regression test and rerun the full browser suite.")
        for item in browser_report.get("consoleErrors", []):
            if isinstance(item, dict):
                message = str(item.get("message") or item)
                location = item.get("location") or {}
                source = str(location.get("url") or "")
                if re.search(r"TypeError|ReferenceError|SyntaxError|Cannot read propert|is not defined", message, re.I):
                    add("high", "javascript-console-exception",
                        message + ((" at " + source) if source else ""),
                        "The browser console reports a code-level error that may not have produced a caught page exception.",
                        "Inspect the recorded script location and call path, then create a focused browser regression test before applying a source change.")
                else:
                    add("low", "browser-console-warning",
                        message[:900] + ((" at " + source) if source else ""),
                        "The browser emitted a console error that may come from an optional or external resource.",
                        "Check whether the failing resource is required for the page workflow; do not modify the app solely to silence optional third-party messages.")
        for item in browser_report.get("failedRequests", []):
            if isinstance(item, dict):
                if item.get("sameOrigin"):
                    severity, category = "high", "same-origin-request-failure"
                else:
                    severity, category = "medium", "external-request-failure"
                add(severity, category,
                    str(item.get("method") or "GET") + " " + str(item.get("url") or "") + " (" + str(item.get("failure") or "failed") + ")",
                    "A browser request failed before receiving a successful response.",
                    "Check the exact endpoint, resource type, browser failure reason, and provider availability; avoid changing credentials or business data in an automated repair.")
        for item in browser_report.get("httpErrors", []):
            if isinstance(item, dict):
                status = int(item.get("status") or 0)
                category = "same-origin-http-error" if item.get("sameOrigin") else "external-http-error"
                severity = "high" if item.get("sameOrigin") and status >= 500 else "medium"
                add(severity, category,
                    str(status) + " " + str(item.get("url") or ""),
                    "The browser received an HTTP error for a page or resource.",
                    "Check the response status and the deployed resource owner; do not automatically retry or alter authenticated data writes.")
        visual_groups: dict[str, dict[str, Any]] = {}
        for item in browser_report.get("visualWarnings", []):
            if not isinstance(item, dict):
                continue
            category = str(item.get("category") or "visual-layout-warning")
            group = visual_groups.setdefault(category, {"viewports": set(), "counts": [], "samples": {}})
            group["viewports"].add(item.get("viewport", "unknown"))
            group["counts"].append(int(item.get("count") or 0))
            for sample in item.get("samples") or []:
                if not isinstance(sample, dict):
                    continue
                sample_key = str(
                    sample.get("id") or sample.get("text") or
                    sample.get("className") or repr(sample)
                )
                group["samples"][sample_key] = sample

        for category, group in visual_groups.items():
            viewports = sorted(group["viewports"], key=lambda value: (isinstance(value, str), value))
            viewport_text = ", ".join(str(value) for value in viewports)
            samples = list(group["samples"].values())[:8]
            count = len(group["samples"]) or max(group["counts"], default=0)
            if category == "small-touch-targets":
                add("low", "small-mobile-touch-targets",
                    f"{count} distinct visible controls below 32px across viewport widths {viewport_text}: {samples}",
                    "Some visible buttons or controls may be harder to tap accurately on mobile.",
                    "Review the effective clickable area, including associated labels for checkbox/radio controls; enlarge only the affected control when the surrounding layout permits.")
            elif category == "very-small-text":
                add("medium", "very-small-mobile-text",
                    f"{count} distinct visible text elements below 10px across viewport widths {viewport_text}: {samples}",
                    "Some text may be too small to read comfortably on a phone.",
                    "Inspect the sample elements and increase only genuinely important labels or helper text while preserving compact decorative metadata.")
            elif category == "cards-outside-viewport":
                add("high", "cards-outside-viewport",
                    f"{count} distinct card elements extend past viewport widths {viewport_text}: {samples}",
                    "A card or mini-card may be clipped or positioned beyond the visible screen.",
                    "Inspect the failing viewport screenshot and repair the specific grid/container sizing rather than applying a global scale or width override.")

    for filename in ("local-performance.json", "live-performance.json", "rollback-performance.json"):
        perf = read_json(reports_dir / filename)
        if not isinstance(perf, dict):
            continue
        for viewport in perf.get("viewports", []):
            width = viewport.get("viewport", "unknown")
            metrics = viewport.get("metrics", {})
            nav = metrics.get("navigation") or {}
            resources = metrics.get("resources") or {}
            vitals = metrics.get("vitals") or {}
            decoded = nav.get("documentDecodedBytes", 0) or 0
            total = resources.get("totalTransferBytes", 0) or 0
            lcp = vitals.get("lcp", 0) or 0
            cls = vitals.get("cls", 0) or 0
            if decoded > 2_000_000:
                add("medium", "large-html-document", f"{filename}: {decoded} decoded bytes at {width}px",
                    "A large amount of markup and inline code is increasing document parsing and transfer cost.",
                    "Review inline script and style size; split non-critical code into versioned assets only after verifying script order and measuring compressed production transfer.")
            if total > 8_000_000:
                add("high", "heavy-resource-payload", f"{filename}: {total} resource transfer bytes at {width}px",
                    "Large images, scripts, fonts, or stylesheets are dominating the page payload.",
                    "Use the largest-resource list to identify the exact assets; resize or recompress images and remove unused resources before altering application logic.")
            if lcp > 4000:
                add("medium", "slow-largest-contentful-paint", f"{filename}: LCP {round(lcp)} ms at {width}px",
                    "The main visible content is arriving late, often because of a large hero asset, render-blocking resource, or slow external dependency.",
                    "Inspect the largest resources and critical rendering path; optimize the main visual asset and defer non-critical work.")
            if cls > 0.25:
                add("medium", "layout-instability", f"{filename}: CLS {round(cls, 3)} at {width}px",
                    "Visible elements are shifting after initial render, commonly because image dimensions or late-loading content are not reserved.",
                    "Set stable dimensions or aspect ratios for media and reserve space for asynchronously inserted content.")
            if filename.startswith("live-") and viewport.get("sameOriginResponsesWithoutCacheHeader", 0):
                add("low", "cache-policy-review",
                    f"{filename}: {viewport['sameOriginResponsesWithoutCacheHeader']} same-origin responses lacked Cache-Control",
                    "Some static responses may not be using an explicit browser caching policy.",
                    "Review Cloudflare Pages _headers; use moderate caching for unversioned assets and avoid immutable caching unless filenames are versioned.")

    workflow_status = read_json(reports_dir / "workflow-status.json")
    failed_checks: list[dict[str, str]] = []
    if isinstance(workflow_status, dict):
        for check in workflow_status.get("checks", []):
            if not isinstance(check, dict):
                continue
            outcome = str(check.get("outcome") or "unknown").lower()
            if outcome not in ("failure", "cancelled", "timed_out", "action_required"):
                continue
            name = str(check.get("name") or "unnamed-check")
            failed_checks.append({"name": name, "outcome": outcome})
            log_name = CHECK_LOGS.get(name)
            log_content = read_text(reports_dir / log_name) if log_name else ""
            useful_lines = [line.strip() for line in log_content.splitlines() if line.strip()]
            log_excerpt = "\n".join(useful_lines[-10:])[:900]
            evidence = f"{name} ended with outcome: {outcome}"
            if log_excerpt:
                evidence += "\nStep evidence: " + log_excerpt

            severity = "critical" if name in ("repair-apply", "rollback", "rollback-deploy", "rollback-retest") else "high"
            if name == "commit-repairs" and re.search(
                r"GitHub Actions is not permitted to create or approve pull requests|createPullRequest",
                log_content,
                re.I,
            ):
                add(
                    severity,
                    "repair-pull-request-permission",
                    evidence,
                    "The guarded repair passed its preview and verification stages, but GitHub rejected the pull-request creation request because repository Actions settings do not allow the GITHUB_TOKEN to create pull requests. The repair branch may already have been pushed, but it cannot be submitted automatically under the current repository permission setting.",
                    "In the repository, open Settings > Actions > General > Workflow permissions and enable \"Allow GitHub Actions to create and approve pull requests\". Keep the existing branch-protection and required status checks enabled. Then rerun the guarded repair workflow; it will open a repair PR and request auto-merge only after the required checks pass.",
                )
            elif name == "verify-source" and "Liabilities module script is missing or duplicated." in log_content:
                add(
                    severity,
                    "liability-module-bundle-validation",
                    evidence,
                    "The verifier is looking for the liabilities module as an inline script in index.html, but application scripts are stored in gc-app-v1.js after the cached-bundle extraction. The module exists in the bundle; the validation path has not followed that source move.",
                    "Read the preserved gc-liabilities-module-v1 bundle marker and validate that single module's form fields and navigation markup there. Keep the required form-field and icon checks; do not weaken or remove them.",
                )
            elif name == "receivables" and "Trade receivable payment must create its linked income transaction" in log_content:
                add(
                    severity,
                    "receivables-test-source-location",
                    evidence,
                    "The regression test searches only index.html for payment logic, while the application code has been moved into the cached gc-app-v1.js bundle. The assertion can fail before it reaches the transaction-payload checks.",
                    "Search the combined HTML and app-bundle source for the payment transaction and its linked receivable payload. Preserve the assertions for valid transaction area, category, and payment ordering.",
                )
            elif re.search(r"AssertionError|assertion failed|TEST FAILED", log_content, re.I):
                add(
                    severity,
                    "automated-test-assertion",
                    evidence,
                    "A targeted regression test reached an assertion that the expected behavior or source contract was not present.",
                    "Use the assertion text and stack location above to inspect the owning function and test contract; fix the underlying behavior or stale test source without deleting the assertion.",
                )
            else:
                add(
                    severity,
                    "workflow-check-failed",
                    evidence,
                    "A required automatic-repair or verification stage did not complete successfully. The step output is included above when available.",
                    "Open the linked workflow run, inspect the attached evidence and full step log, fix the underlying issue, and rerun the guarded repair cycle. Do not bypass failed verification.",
                )

    preview = read_json(reports_dir / "repair-preview.json")
    repair = read_json(repair_report) if repair_report else None
    if repair_report is not None and not isinstance(preview, dict):
        add(
            "high",
            "repair-preview-missing",
            "The automatic repair dry-run did not produce repair-preview.json.",
            "The repair engine could not complete its no-write preview stage or the report was not saved.",
            "Inspect the repair-preview step log and resolve the preview failure before allowing any repair to be committed.",
        )
    if repair_report is not None and not isinstance(repair, dict):
        add(
            "high",
            "repair-report-missing",
            "The automatic repair apply stage did not produce auto-repair.json.",
            "The guarded repair engine failed before it could write its completion report.",
            "Inspect the repair-apply step log. Do not assume any partial file edit is safe; review the working-tree diff and rerun all checks.",
        )
    if isinstance(preview, dict) and isinstance(repair, dict):
        if preview.get("fixes") != repair.get("fixes"):
            add(
                "critical",
                "repair-preview-apply-mismatch",
                "The fixes proposed by the no-write preview differ from the fixes reported by the apply stage.",
                "The source changed between preview and apply, or the two repair passes did not produce the same deterministic result.",
                "Do not commit the automatic changes. Review both JSON reports, restore the pre-repair source if needed, and correct the repair engine so preview and apply produce identical results.",
            )
    if isinstance(repair, dict) and repair.get("fixed_count", 0):
        add("info", "automatic-repairs-applied",
            f"{repair.get('fixed_count')} deterministic repair(s): {repair.get('fixes', [])}",
            "The guarded repair engine found and applied one or more pre-approved, uniquely identifiable fixes.",
            "Review the repair list and confirm the post-repair browser and static checks passed.")

    findings.sort(key=lambda item: ({"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}.get(item["severity"], 5), item["category"]))
    unresolved_findings = [item for item in findings if item["severity"] != "info"]
    repair_summary = {
        "preview_count": len(preview.get("fixes", [])) if isinstance(preview, dict) else None,
        "fixed_count": int(repair.get("fixed_count", 0) or 0) if isinstance(repair, dict) else None,
        "changed_files": repair.get("changed_files", []) if isinstance(repair, dict) else [],
    }
    return {
        "status": "findings" if unresolved_findings else "clear",
        "finding_count": len(findings),
        "unresolved_count": len(unresolved_findings),
        "unresolved_findings": unresolved_findings,
        "failed_checks": failed_checks,
        "repair_summary": repair_summary,
        "findings": findings,
        "limitations": [
            "Diagnostics infer likely causes from available test evidence; they do not prove root cause.",
            "No application code, database schema, policies, or business records are changed.",
            "Authenticated user journeys are intentionally excluded from these unauthenticated checks."
        ],
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--reports-dir", type=Path, default=Path("audit"))
    parser.add_argument("--repair-report", type=Path)
    parser.add_argument("--output", type=Path, default=Path("diagnostics.json"))
    parser.add_argument("--markdown", type=Path, default=Path("diagnostics.txt"))
    args = parser.parse_args()

    report = diagnose(args.reports_dir, args.repair_report)
    args.output.parent.mkdir(parents=True, exist_ok=True)
    args.output.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")

    lines = ["GRATEFUL COLLECTIVE PROBABLE-CAUSE DIAGNOSTICS", "", f"Status: {report['status']}", f"Findings: {report['finding_count']}", f"Unresolved: {report['unresolved_count']}", ""]
    for finding in report["findings"]:
        lines.extend([
            f"[{finding['severity'].upper()}] {finding['category']}",
            "Evidence: " + finding["evidence"],
            "Probable cause: " + finding["probable_cause"],
            "Recommended action: " + finding["recommended_action"],
            "",
        ])
    lines.extend(["LIMITATIONS", *["- " + item for item in report["limitations"]]])
    args.markdown.parent.mkdir(parents=True, exist_ok=True)
    args.markdown.write_text("\n".join(lines) + "\n", encoding="utf-8")
    print("\n".join(lines))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
