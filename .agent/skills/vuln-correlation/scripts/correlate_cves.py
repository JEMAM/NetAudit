#!/usr/bin/env python3
"""Correlaciona uma versão do RouterOS com o catálogo local rules/cves.yaml."""
import json
import sys
from pathlib import Path
import yaml

ROOT = Path(__file__).resolve().parents[3]


def ver_tuple(v: str) -> tuple[int, ...]:
    return tuple(int(p) for p in v.split(".")[:3] if p.isdigit())


def main() -> int:
    version = sys.argv[1] if len(sys.argv) > 1 else "7.10.0"
    vt = ver_tuple(version)
    cves = yaml.safe_load((ROOT / "rules" / "cves.yaml").read_text(encoding="utf-8"))["cves"]
    matches = []
    for c in cves:
        if c.get("product") != "mikrotik_routeros":
            continue
        lim = c.get("affected_before_v6") if vt and vt[0] == 6 else c.get("affected_before_v7")
        if lim and vt < ver_tuple(lim):
            matches.append(c)
    print(json.dumps({"version": version, "matched_cves": matches}, indent=2, ensure_ascii=False))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
