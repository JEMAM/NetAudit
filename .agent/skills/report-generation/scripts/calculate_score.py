#!/usr/bin/env python3
"""Calcula score NetAudit 0-100 a partir das contagens por severidade."""
import json
import sys

WEIGHTS = {"critical": 12, "high": 7, "medium": 3, "low": 1, "info": 0}


def compute_score(counts: dict[str, int]) -> int:
    penalty = sum(int(counts.get(k, 0)) * w for k, w in WEIGHTS.items())
    return max(0, min(100, 100 - penalty))


if __name__ == "__main__":
    sample = json.loads(sys.argv[1]) if len(sys.argv) > 1 else {"critical": 2, "high": 3, "medium": 4, "low": 2}
    print(json.dumps({"counts": sample, "score": compute_score(sample)}, indent=2))
