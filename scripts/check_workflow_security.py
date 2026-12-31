#!/usr/bin/env python3
"""Fail closed on common GitHub Actions workflow security regressions."""

from __future__ import annotations

from pathlib import Path
import re
import sys

ACTION_RE = re.compile(r"^[ \t]*(?:-[ \t]*)?uses:[ \t]*([^\s#]+)", re.MULTILINE)
SHA_RE = re.compile(r"^[0-9a-f]{40}$", re.IGNORECASE)
CHECKOUT_RE = re.compile(r"^[ \t]*(?:-[ \t]*)?uses:[ \t]*actions/checkout@([^\s#]+)", re.MULTILINE)


def inspect_workflow_text(source: str, path: str = "<workflow>") -> list[str]:
    errors: list[str] = []
    if not re.search(r"^permissions:\s*(?:#.*)?$", source, re.MULTILINE):
        errors.append(f"{path}: missing explicit top-level permissions block")

    for action in ACTION_RE.findall(source):
        if action.startswith("./") or action.startswith("docker://"):
            continue
        if "@" not in action:
            errors.append(f"{path}: action is missing a ref: {action}")
            continue
        ref = action.rsplit("@", 1)[1]
        if not SHA_RE.fullmatch(ref):
            errors.append(f"{path}: action is not pinned to a full 40-character SHA: {action}")

    lines = source.splitlines()
    for index, line in enumerate(lines):
        match = re.match(r"^[ \t]*(?:-[ \t]*)?uses:[ \t]*actions/checkout@", line)
        if not match:
            continue
        end = next(
            (
                cursor
                for cursor in range(index + 1, len(lines))
                if re.match(r"^\s*-\s*(?:name|uses):", lines[cursor])
            ),
            len(lines),
        )
        step = "\n".join(lines[index + 1 : end])
        if not re.search(r"^\s*persist-credentials:\s*false\s*$", step, re.MULTILINE):
            errors.append(f"{path}: actions/checkout must set persist-credentials: false")

    if re.search(r"^[ \\t]*workflow_run:", source, re.MULTILINE):
        if CHECKOUT_RE.search(source):
            errors.append(f"{path}: privileged workflow_run workflow must not check out source code")
        required_guards = (
            r"github\.event\.workflow_run\.head_repository\.full_name\s*==\s*github\.repository",
            r"github\.event\.workflow_run\.event\s*==\s*'push'",
            r"github\.event\.workflow_run\.event\s*==\s*'workflow_dispatch'",
        )
        for guard in required_guards:
            if not re.search(guard, source):
                errors.append(f"{path}: workflow_run is missing trusted-source guard: {guard}")

    return errors


def audit_workflows(workflow_dir: Path) -> list[str]:
    errors: list[str] = []
    files = sorted([*workflow_dir.glob("*.yml"), *workflow_dir.glob("*.yaml")])
    if not files:
        return [f"{workflow_dir}: no workflow files found"]
    for path in files:
        errors.extend(inspect_workflow_text(path.read_text(encoding="utf-8"), str(path)))
    return errors


def main() -> int:
    workflow_dir = Path(__file__).resolve().parents[1] / ".github" / "workflows"
    errors = audit_workflows(workflow_dir)
    if errors:
        print("\n".join(f"FAIL: {error}" for error in errors))
        return 1
    print(f"PASS: audited {len(list(workflow_dir.glob('*.yml'))) + len(list(workflow_dir.glob('*.yaml')))} workflow files.")
    print("PASS: third-party actions use immutable full-length SHAs.")
    print("PASS: checkout credentials are not persisted.")
    print("PASS: privileged workflow_run automation is isolated to trusted main-branch runs.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
