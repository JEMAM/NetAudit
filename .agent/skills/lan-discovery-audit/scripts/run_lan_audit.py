#!/usr/bin/env python3
"""Executa lan-scan via CoreBridge com resumo compacto em JSON."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "agents"))

from tools.core_bridge import CoreBridge  # noqa: E402


def main() -> int:
    scope = sys.argv[1:] or ["192.168.88.0/24"]
    data = CoreBridge().lan_scan(scope, mock="--mock" in sys.argv)
    print(json.dumps(data, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
