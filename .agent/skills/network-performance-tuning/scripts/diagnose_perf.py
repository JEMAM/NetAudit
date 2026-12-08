#!/usr/bin/env python3
"""Executa diagnóstico rápido de performance via CoreBridge."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "agents"))

from tools.core_bridge import CoreBridge  # noqa: E402


def main() -> int:
    gw = sys.argv[1] if len(sys.argv) > 1 and not sys.argv[1].startswith("--") else "192.168.88.1"
    data = CoreBridge().perf_test(gw, [f"{gw}/24"], mock="--mock" in sys.argv)
    print(json.dumps(data, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
