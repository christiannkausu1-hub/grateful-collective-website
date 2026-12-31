#!/usr/bin/env python3
"""Safely revert commits made after the last production-smoke-tested commit."""

from __future__ import annotations

import argparse
from pathlib import Path
import subprocess
import sys


class RollbackError(RuntimeError):
    pass


def git(root: Path, *args: str, check: bool = True) -> str:
    result = subprocess.run(
        ["git", *args],
        cwd=root,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=False,
    )
    if check and result.returncode:
        raise RollbackError(
            f"git {' '.join(args)} failed ({result.returncode}): "
            f"{result.stderr.strip()}"
        )
    return result.stdout.strip()


def rollback_to_last_good(
    root: Path,
    remote: str = "origin",
    branch: str = "main",
    tag: str = "gc-last-known-good",
) -> dict[str, object]:
    root = root.resolve()
    if git(root, "rev-parse", "--is-inside-work-tree") != "true":
        raise RollbackError("Rollback directory is not a Git worktree.")

    git(root, "fetch", remote, f"+refs/heads/{branch}:refs/remotes/{remote}/{branch}")
    git(root, "fetch", remote, "--tags")

    local_head = git(root, "rev-parse", "HEAD")
    remote_head = git(root, "rev-parse", f"refs/remotes/{remote}/{branch}")
    if local_head != remote_head:
        raise RollbackError(
            "Local HEAD does not match the fetched production branch. "
            "Refusing to revert a moving or stale checkout."
        )

    tag_ref = f"refs/tags/{tag}"
    if git(root, "show-ref", "--verify", tag_ref, check=False) == "":
        raise RollbackError(
            f"No {tag} tag exists. A successful production smoke test must "
            "seed the first known-good commit before automatic rollback is safe."
        )

    good = git(root, "rev-parse", f"{tag_ref}^{{commit}}")
    ancestor = subprocess.run(
        ["git", "merge-base", "--is-ancestor", good, local_head],
        cwd=root,
        check=False,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if ancestor.returncode != 0:
        raise RollbackError(
            f"Last-known-good commit {good} is not an ancestor of {local_head}. "
            "Refusing a history rewrite or cross-branch rollback."
        )

    commits = git(root, "rev-list", f"{good}..{local_head}").splitlines()
    if not commits:
        raise RollbackError(
            "The current production commit is already tagged last-known-good. "
            "No newer commit can be reverted automatically; investigate the "
            "failed smoke test as a possible transient or external-service issue."
        )

    git(root, "config", "user.name", "github-actions[bot]")
    git(
        root,
        "config",
        "user.email",
        "41898282+github-actions[bot]@users.noreply.github.com",
    )

    reverted: list[str] = []
    try:
        # git rev-list returns newest first, so dependent changes are reverted safely.
        for commit in commits:
            git(root, "revert", "--no-edit", commit)
            reverted.append(commit)
    except RollbackError:
        git(root, "revert", "--abort", check=False)
        raise

    current_remote = git(root, "ls-remote", remote, f"refs/heads/{branch}").split()[0]
    if current_remote != remote_head:
        git(root, "reset", "--hard", local_head)
        raise RollbackError(
            "The remote main branch changed during rollback preparation. "
            "No rollback was pushed; reconcile the newer commit first."
        )

    new_head = git(root, "rev-parse", "HEAD")
    git(root, "push", remote, f"HEAD:refs/heads/{branch}")
    return {
        "status": "rollback_pushed",
        "last_known_good": good,
        "previous_head": local_head,
        "new_head": new_head,
        "reverted_commits": reverted,
        "branch": branch,
    }


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, default=Path.cwd())
    parser.add_argument("--remote", default="origin")
    parser.add_argument("--branch", default="main")
    parser.add_argument("--tag", default="gc-last-known-good")
    args = parser.parse_args()

    try:
        result = rollback_to_last_good(
            args.root, remote=args.remote, branch=args.branch, tag=args.tag
        )
    except RollbackError as error:
        print(f"ROLLBACK BLOCKED: {error}", file=sys.stderr)
        return 1

    print(result)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
