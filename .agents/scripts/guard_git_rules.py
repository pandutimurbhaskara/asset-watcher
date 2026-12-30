#!/usr/bin/env python3
"""PreToolUse hook: enforce git history integrity and forbid Co-authored-by trailers."""

import json
import os
import re
import shlex
import sys


CO_AUTHORED_BY_TRAILER = re.compile(r"co-authored-by\s*:", re.IGNORECASE)
HEREDOC_OP = re.compile(r"<<(-?)\s*['\"]?([A-Za-z_][A-Za-z0-9_]*)['\"]?")
ENV_ASSIGN = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")
FALLBACK_SEP = re.compile(r"(&&|\|\||[;&|()])")

SEPARATORS = {";", "&&", "||", "|", "&", "\n", "(", ")"}
GIT_GLOBAL_OPTS_WITH_VALUE = {
    "-C",
    "-c",
    "--git-dir",
    "--work-tree",
    "--namespace",
    "--config-env",
}
COMMIT_OPTS_WITH_VALUE = {
    "-m",
    "--message",
    "-F",
    "--file",
    "-C",
    "--reuse-message",
    "-c",
    "--reedit-message",
    "--author",
    "--date",
    "-t",
    "--template",
    "--trailer",
}
COMMIT_SHORT_VALUE_CHARS = {"m", "F", "C", "c", "t"}
MERGE_OPTS_WITH_VALUE = {"-m", "-F", "-s", "--strategy", "-X", "--strategy-option"}
PUSH_OPTS_WITH_VALUE = {"-o", "--push-option", "--repo"}


def tokens_to_segments(tokens: list[str]) -> list[list[str]]:
    segments: list[list[str]] = []
    current: list[str] = []
    for tok in tokens:
        if tok in SEPARATORS:
            if current:
                segments.append(current)
                current = []
        else:
            current.append(tok)
    if current:
        segments.append(current)
    return segments


def tokenize_line(line: str) -> list[list[str]]:
    try:
        lexer = shlex.shlex(line, posix=True, punctuation_chars=";&|()")
        lexer.whitespace = " \t\r"
        lexer.whitespace_split = True
        return tokens_to_segments(list(lexer))
    except ValueError:
        segments: list[list[str]] = []
        for chunk in FALLBACK_SEP.split(line):
            if chunk and chunk not in SEPARATORS:
                parts = chunk.split()
                if parts:
                    segments.append(parts)
        return segments


def split_shell_segments(cmd: str) -> list[list[str]]:
    """Split a shell command string into per-command token lists."""
    try:
        lexer = shlex.shlex(cmd, posix=True, punctuation_chars=";&|\n()")
        lexer.whitespace = " \t\r"
        lexer.whitespace_split = True
        return tokens_to_segments(list(lexer))
    except ValueError:
        segments: list[list[str]] = []
        for line in cmd.splitlines():
            segments.extend(tokenize_line(line))
        return segments


def parse_git_invocation(tokens: list[str]) -> tuple[str | None, list[str]]:
    """Return (subcommand, args) if tokens invoke git, else (None, [])."""
    idx = 0
    while idx < len(tokens) and ENV_ASSIGN.match(tokens[idx]):
        idx += 1
    if idx >= len(tokens) or os.path.basename(tokens[idx]) != "git":
        return None, []

    idx += 1
    while idx < len(tokens):
        tok = tokens[idx]
        if tok in GIT_GLOBAL_OPTS_WITH_VALUE:
            idx += 2
            continue
        if tok.startswith("-"):
            idx += 1
            continue
        return tok, tokens[idx + 1 :]
    return None, []


def split_flags_and_positionals(
    args: list[str],
    opts_with_value: set[str],
    short_value_chars: set[str] | None = None,
) -> tuple[list[str], list[str]]:
    """Separate CLI flags from positional args while skipping option values."""
    flags: list[str] = []
    positionals: list[str] = []
    idx = 0
    while idx < len(args):
        tok = args[idx]
        if tok == "--":
            positionals.extend(args[idx + 1 :])
            break
        takes_next = tok in opts_with_value or (
            short_value_chars is not None
            and tok.startswith("-")
            and not tok.startswith("--")
            and len(tok) > 1
            and tok[-1] in short_value_chars
        )
        if takes_next:
            flags.append(tok)
            idx += 2
            continue
        if tok.startswith("-"):
            flags.append(tok)
        else:
            positionals.append(tok)
        idx += 1
    return flags, positionals


def commit_message_files(subargs: list[str]) -> list[str]:
    """Return file paths passed via -F/--file to git commit."""
    paths: list[str] = []
    idx = 0
    while idx < len(subargs):
        tok = subargs[idx]
        if tok == "--":
            break
        if tok in ("-F", "--file"):
            if idx + 1 < len(subargs):
                paths.append(subargs[idx + 1])
            idx += 2
            continue
        if tok.startswith("--file="):
            paths.append(tok.split("=", 1)[1])
        elif tok.startswith("-F") and len(tok) > 2:
            paths.append(tok[2:])
        elif (
            tok.startswith("-")
            and not tok.startswith("--")
            and len(tok) > 2
            and tok[-1] == "F"
            and idx + 1 < len(subargs)
        ):
            paths.append(subargs[idx + 1])
            idx += 2
            continue
        idx += 1
    return paths


def extract_commit_heredocs(cmd: str) -> list[str]:
    """Extract heredoc bodies attached to lines that invoke git commit."""
    lines = cmd.splitlines()
    bodies: list[str] = []
    idx = 0
    while idx < len(lines):
        line = lines[idx]
        matches = list(HEREDOC_OP.finditer(line))
        if not matches:
            idx += 1
            continue

        line_has_commit = any(
            parse_git_invocation(seg)[0] == "commit" for seg in tokenize_line(line)
        )
        idx += 1
        for match in matches:
            strip_tabs = bool(match.group(1))
            delimiter = match.group(2)
            body_lines: list[str] = []
            while idx < len(lines):
                candidate = lines[idx].lstrip("\t") if strip_tabs else lines[idx]
                idx += 1
                if candidate == delimiter:
                    break
                body_lines.append(candidate)
            if line_has_commit:
                bodies.append("\n".join(body_lines))
    return bodies


def commit_has_co_authored_by(subargs: list[str], cmd: str, cwd: str) -> bool:
    if any(CO_AUTHORED_BY_TRAILER.search(arg) for arg in subargs):
        return True

    for body in extract_commit_heredocs(cmd):
        if CO_AUTHORED_BY_TRAILER.search(body):
            return True

    for rel_or_abs in commit_message_files(subargs):
        if rel_or_abs == "-":
            continue
        full_path = rel_or_abs if os.path.isabs(rel_or_abs) else os.path.join(cwd, rel_or_abs)
        try:
            with open(full_path, "r", encoding="utf-8", errors="replace") as fh:
                if CO_AUTHORED_BY_TRAILER.search(fh.read()):
                    return True
        except OSError:
            continue

    return False


def is_force_push(flags: list[str], positionals: list[str]) -> bool:
    for flag in flags:
        if flag in ("--force", "--force-with-lease") or flag.startswith("--force-with-lease="):
            return True
        if flag.startswith("-") and not flag.startswith("--") and "f" in flag[1:]:
            return True
    return any(pos.startswith("+") for pos in positionals)


def check_command(cmd: str, cwd: str = "") -> str | None:
    for segment in split_shell_segments(cmd):
        subcmd, subargs = parse_git_invocation(segment)
        if not subcmd:
            continue

        if subcmd == "rebase":
            return "Do not run git rebase. Keep the full commit history."

        if subcmd == "commit":
            flags, _ = split_flags_and_positionals(
                subargs, COMMIT_OPTS_WITH_VALUE, COMMIT_SHORT_VALUE_CHARS
            )
            if "--amend" in flags:
                return "Do not run git commit --amend. Keep the full commit history."
            if commit_has_co_authored_by(subargs, cmd, cwd):
                return (
                    "Do not add a Co-authored-by trailer to a commit message. "
                    "Delete the trailer. "
                    "Then run the commit command again."
                )

        if subcmd == "merge":
            flags, _ = split_flags_and_positionals(subargs, MERGE_OPTS_WITH_VALUE)
            if "--squash" in flags:
                return "Do not run git merge --squash. Keep the full commit history."

        if subcmd == "reset":
            flags, _ = split_flags_and_positionals(subargs, set())
            if "--hard" in flags:
                return "Do not run git reset --hard. Keep the full commit history."

        if subcmd == "push":
            flags, positionals = split_flags_and_positionals(subargs, PUSH_OPTS_WITH_VALUE)
            if is_force_push(flags, positionals):
                return "Do not force-push to git. Keep the full commit history."

    return None


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print(json.dumps({"decision": "allow"}))
        return

    args = payload.get("toolCall", {}).get("args", {}) or {}
    cmd = args.get("CommandLine") or args.get("command") or ""
    if not isinstance(cmd, str) or not cmd.strip():
        print(json.dumps({"decision": "allow"}))
        return

    cwd = payload.get("cwd") if isinstance(payload.get("cwd"), str) else ""
    deny_reason = check_command(cmd, cwd)
    if deny_reason:
        print(json.dumps({"decision": "deny", "reason": deny_reason}))
    else:
        print(json.dumps({"decision": "allow"}))


if __name__ == "__main__":
    main()
