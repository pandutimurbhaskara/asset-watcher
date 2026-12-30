#!/usr/bin/env python3
"""PreToolUse hook: block manual edits to generated mobile API types."""

import json
import posixpath
import sys


GENERATED_DIR = "mobile/src/data/api/generated"
DENY_REASON = (
    "Do not edit files in mobile/src/data/api/generated/. "
    "Change the backend API instead. "
    "Then use the sync-api-contract skill to regenerate these files."
)


def is_generated_path(raw_path: str) -> bool:
    normalized = posixpath.normpath(raw_path.replace("\\", "/")).lower()
    return (
        normalized == GENERATED_DIR
        or normalized.startswith(f"{GENERATED_DIR}/")
        or normalized.endswith(f"/{GENERATED_DIR}")
        or f"/{GENERATED_DIR}/" in normalized
    )


def main() -> None:
    try:
        payload = json.load(sys.stdin)
    except Exception:
        print(json.dumps({"decision": "allow"}))
        return

    args = payload.get("toolCall", {}).get("args", {}) or {}
    for key in ("Path", "TargetFile", "path", "file_path"):
        raw_path = args.get(key)
        if isinstance(raw_path, str) and is_generated_path(raw_path):
            print(json.dumps({"decision": "deny", "reason": DENY_REASON}))
            return

    print(json.dumps({"decision": "allow"}))


if __name__ == "__main__":
    main()
