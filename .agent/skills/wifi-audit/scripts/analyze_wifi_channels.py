#!/usr/bin/env python3
"""Analisa canais e criptografia a partir de `netaudit-core wifi-scan`."""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "agents"))

from tools.core_bridge import CoreBridge  # noqa: E402


def main() -> int:
    data = CoreBridge().wifi_scan(mock="--mock" in sys.argv)
    summary = {
        "platform": data["platform"],
        "weak_encryption_count": data["weak_encryption_count"],
        "wps_enabled_count": data["wps_enabled_count"],
        "overlapping_channels_24ghz": data["overlapping_channels_24ghz"],
        "wide_channel_24ghz": data["wide_channel_24ghz"],
    }
    print(json.dumps(summary, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
