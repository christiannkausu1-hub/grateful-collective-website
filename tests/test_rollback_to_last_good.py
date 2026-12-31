import subprocess
import tempfile
import unittest
from pathlib import Path

from scripts.rollback_to_last_good import RollbackError, rollback_to_last_good


def run_git(cwd: Path, *args: str) -> str:
    result = subprocess.run(
        ["git", *args],
        cwd=cwd,
        text=True,
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        check=True,
    )
    return result.stdout.strip()


class LastKnownGoodRollbackTests(unittest.TestCase):
    def make_remote_repo(self, root: Path, add_tag: bool = True):
        remote = root / "remote.git"
        repo = root / "repo"
        subprocess.run(["git", "init", "--bare", str(remote)], check=True, capture_output=True)
        repo.mkdir()
        subprocess.run(["git", "init", "-b", "main"], cwd=repo, check=True, capture_output=True)
        run_git(repo, "config", "user.name", "Test")
        run_git(repo, "config", "user.email", "test@example.test")
        (repo / "index.html").write_text("known-good", encoding="utf-8")
        run_git(repo, "add", "index.html")
        run_git(repo, "commit", "-m", "known good")
        good = run_git(repo, "rev-parse", "HEAD")
        run_git(repo, "remote", "add", "origin", str(remote))
        run_git(repo, "push", "-u", "origin", "main")
        if add_tag:
            run_git(repo, "tag", "gc-last-known-good", good)
            run_git(repo, "push", "origin", "refs/tags/gc-last-known-good")

        (repo / "index.html").write_text("broken release", encoding="utf-8")
        run_git(repo, "commit", "-am", "broken release")
        run_git(repo, "push", "origin", "main")
        return repo, remote, good

    def test_reverts_newer_commit_and_pushes_recovery_commit(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            repo, remote, good = self.make_remote_repo(root)

            result = rollback_to_last_good(repo)

            self.assertEqual(result["status"], "rollback_pushed")
            self.assertEqual(result["last_known_good"], good)
            self.assertEqual((repo / "index.html").read_text(encoding="utf-8"), "known-good")
            self.assertNotEqual(run_git(repo, "rev-parse", "HEAD"), good)
            self.assertEqual(
                run_git(repo, "rev-parse", "refs/remotes/origin/main"),
                run_git(repo, "rev-parse", "HEAD"),
            )
            self.assertEqual(run_git(repo, "log", "-1", "--pretty=%s"), "Revert \\"broken release\\"")

    def test_refuses_to_rollback_without_a_seeded_known_good_tag(self):
        with tempfile.TemporaryDirectory() as temp:
            repo, _, _ = self.make_remote_repo(Path(temp), add_tag=False)

            with self.assertRaisesRegex(RollbackError, "No gc-last-known-good tag exists"):
                rollback_to_last_good(repo)

    def test_refuses_to_rollback_when_current_commit_is_already_last_good(self):
        with tempfile.TemporaryDirectory() as temp:
            root = Path(temp)
            remote = root / "remote.git"
            repo = root / "repo"
            subprocess.run(["git", "init", "--bare", str(remote)], check=True, capture_output=True)
            repo.mkdir()
            subprocess.run(["git", "init", "-b", "main"], cwd=repo, check=True, capture_output=True)
            run_git(repo, "config", "user.name", "Test")
            run_git(repo, "config", "user.email", "test@example.test")
            (repo / "index.html").write_text("known-good", encoding="utf-8")
            run_git(repo, "add", "index.html")
            run_git(repo, "commit", "-m", "known good")
            run_git(repo, "remote", "add", "origin", str(remote))
            run_git(repo, "push", "-u", "origin", "main")
            run_git(repo, "tag", "gc-last-known-good")
            run_git(repo, "push", "origin", "refs/tags/gc-last-known-good")

            with self.assertRaisesRegex(RollbackError, "already tagged last-known-good"):
                rollback_to_last_good(repo)


if __name__ == "__main__":
    unittest.main()
