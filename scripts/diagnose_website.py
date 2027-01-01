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

    repair = read_json(repair_report) if repair_report else None
    if isinstance(repair, dict) and repair.get("fixed_count", 0):
        add("info", "automatic-repairs-applied",
            f"{repair.get('fixed_count')} deterministic repair(s): {repair.get('fixes', [])}",
            "The guarded repair engine found and applied one or more pre-approved, uniquely identifiable fixes.",
            "Review the repair list and confirm the post-repair browser and static checks passed.")

    findings.sort(key=lambda item: ({"critical": 0, "high": 1, "medium": 2, "low": 3, "info": 4}.get(item["severity"], 5), item["category"]))
    return {
        "status": "findings" if any(x["severity"] in ("critical", "high", "medium") for x in findings) else "clear",
        "finding_count": len(findings),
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

    lines = ["GRATEFUL COLLECTIVE PROBABLE-CAUSE DIAGNOSTICS", "", f"Status: {report['status']}", f"Findings: {report['finding_count']}", ""]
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
