#!/usr/bin/env python3
"""Valida um arquivo de script RouterOS contra a allowlist do NetAudit."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "agents"))

from security import validate_commands  # noqa: E402


def main() -> int:
    if len(sys.argv) < 2:
        print("Uso: validate_ros_script.py <arquivo.rsc>")
        return 2
    lines = [
        l.strip()
        for l in Path(sys.argv[1]).read_text(encoding="utf-8").splitlines()
        if l.strip() and not l.strip().startswith("#")
    ]
    all_ok, checks = validate_commands(lines)
    print(
        json.dumps(
            {
                "all_allowed": all_ok,
                "checks": [c.__dict__ for c in checks],
            },
            indent=2,
            ensure_ascii=False,
        )
    )
    return 0 if all_ok else 1


if __name__ == "__main__":
    raise SystemExit(main())
