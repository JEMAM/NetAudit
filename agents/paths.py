from __future__ import annotations

import os
import sys
from pathlib import Path


def get_app_home() -> Path:
    """Returns root directory containing `core/`, `rules/`, and `knowledge/`."""
    env_home = os.environ.get("NETAUDIT_HOME")
    if env_home:
        return Path(env_home).resolve()
    if getattr(sys, "frozen", False):
        # dist/NetAudit/api/netaudit-api.exe -> parents[1] is dist/NetAudit
        return Path(sys.executable).resolve().parents[1]
    return Path(__file__).resolve().parents[1]


def get_data_dir() -> Path:
    """Returns writable directory for SQLite databases and LanceDB."""
    env_data = os.environ.get("NETAUDIT_DATA_DIR")
    if env_data:
        p = Path(env_data).resolve()
    elif getattr(sys, "frozen", False):
        local_app = os.environ.get("LOCALAPPDATA")
        if local_app:
            p = Path(local_app) / "NetAudit" / "data"
        else:
            p = get_app_home() / "data"
    else:
        p = get_app_home() / "data"
    p.mkdir(parents=True, exist_ok=True)
    return p
