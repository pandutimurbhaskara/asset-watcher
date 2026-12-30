#!/usr/bin/env python3
"""Tests for workspace PreToolUse hook scripts."""

import json
import subprocess
import tempfile
import unittest
from pathlib import Path


AGENTS_DIR = Path(__file__).resolve().parent.parent


def run_hook(script_name: str, payload: dict) -> dict:
    proc = subprocess.run(
        ["python3", f"./scripts/{script_name}"],
        cwd=AGENTS_DIR,
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(proc.stdout)


class TestGeneratedFilesGuard(unittest.TestCase):
    def check_path(self, path: str, key: str = "Path") -> str:
        payload = {"toolCall": {"name": "edit_file", "args": {key: path}}}
        return run_hook("guard_generated_files.py", payload)["decision"]

    def test_blocks_direct_relative_and_unnormalized_paths(self) -> None:
        blocked = [
            "mobile/src/data/api/generated/schema.ts",
            "/repo/mobile/src/data/api/generated/schema.ts",
            "mobile/src/data/api/./generated/schema.ts",
            "mobile/src/data/api/foo/../generated/schema.ts",
            "mobile/src/data/api/Generated/schema.ts",
            "mobile/src/data/api/generated",
        ]
        for path in blocked:
            with self.subTest(path=path):
                self.assertEqual(self.check_path(path), "deny")

    def test_blocks_target_file_key_for_ide_tools(self) -> None:
        self.assertEqual(
            self.check_path("mobile/src/data/api/generated/index.ts", key="TargetFile"),
            "deny",
        )

    def test_allows_non_generated_files(self) -> None:
        self.assertEqual(
            self.check_path("mobile/src/features/watchlist/data/mapper.ts"),
            "allow",
        )


class TestGitRulesGuard(unittest.TestCase):
    def check_cmd(self, cmd: str, cwd: str = "") -> str:
        payload = {
            "toolCall": {"name": "run_command", "args": {"CommandLine": cmd}},
            "cwd": cwd,
        }
        return run_hook("guard_git_rules.py", payload)["decision"]

    def test_allows_normal_git_commands(self) -> None:
        allowed = [
            "git commit -m 'feat: init backend'",
            "git add . && git commit -m 'feat: add api'",
            "git commit -m 'chore: add hook blocking git rebase and --amend'",
            'git commit -m "chore: forbid Co-authored-by trailers"',
            'grep -i "co-authored-by:" AGENTS.md && git commit -m "chore: add rules"',
            "cat <<'EOF' > notes.txt\nCo-authored-by: example\nEOF\ngit commit -m 'chore: add notes'",
            "git push origin main",
            "git push -u origin main",
            "git push -o k=+v origin main",
            "git commit -am '--amend'",
        ]
        for cmd in allowed:
            with self.subTest(cmd=cmd):
                self.assertEqual(self.check_cmd(cmd), "allow")

    def test_blocks_history_rewrites_and_subshells(self) -> None:
        blocked = [
            "git rebase -i HEAD~2",
            "(git rebase main)",
            "/usr/bin/git rebase main",
            "git commit --amend -m 'fix'",
            "git commit -m 'fix' --amend",
            "git -C backend commit --amend --no-edit",
            "git status\ngit commit --amend --no-edit",
            "git add . && git commit --amend -F - <<'EOF'\nit's a fix\nEOF",
            "git merge --squash feature",
            "git reset --hard HEAD~1",
            "git push --force origin main",
            "git push -f origin main",
            "git push --force-with-lease origin main",
            "git push -uf origin main",
            "git push -fv origin main",
            "git push origin +main",
            "git push -- origin +HEAD:main",
        ]
        for cmd in blocked:
            with self.subTest(cmd=cmd):
                self.assertEqual(self.check_cmd(cmd), "deny")

    def test_blocks_co_authored_by_in_args_and_heredocs(self) -> None:
        blocked = [
            "git commit -m 'feat: init\n\nCo-authored-by: Bot <b@x.com>'",
            "git commit -am 'feat: init\n\nCo-authored-by: Bot <b@x.com>'",
            "git commit -m 'feat: init' -m 'Co-Authored-By: Bot <b@x.com>'",
            'git commit -m "feat: x" --trailer="Co-authored-by: Bot <b@x.com>"',
            "git commit -F - <<'EOF'\nfeat: x\n\nCo-authored-by: Bot <b@x.com>\nEOF",
            "git add . && git commit -F - <<'EOF'\nit's a fix\n\nCo-authored-by: Bot <b@x.com>\nEOF",
            'git commit -m "$(cat <<\'EOF\'\nit\'s a fix\n\nCo-authored-by: Bot <b@x.com>\nEOF\n)"',
        ]
        for cmd in blocked:
            with self.subTest(cmd=cmd):
                self.assertEqual(self.check_cmd(cmd), "deny")

    def test_checks_commit_message_file_flag(self) -> None:
        with tempfile.TemporaryDirectory() as tmpdir:
            bad = Path(tmpdir) / "bad.txt"
            bad.write_text("feat: add api\n\nCo-authored-by: Bot <b@x.com>\n")
            good = Path(tmpdir) / "good.txt"
            good.write_text("feat: add api\n")

            self.assertEqual(self.check_cmd(f"git commit -F {bad}"), "deny")
            self.assertEqual(self.check_cmd("git commit --file=bad.txt", cwd=tmpdir), "deny")
            self.assertEqual(self.check_cmd(f"git commit -F {good}"), "allow")


if __name__ == "__main__":
    unittest.main()
