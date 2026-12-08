from __future__ import annotations

import os
import sys
from pathlib import Path

# Ensure local agents modules resolve cleanly when frozen
if getattr(sys, "frozen", False):
    exe_dir = Path(sys.executable).resolve().parent
    app_home = exe_dir.parent
    os.environ.setdefault("NETAUDIT_HOME", str(app_home))
    if str(exe_dir) not in sys.path:
        sys.path.insert(0, str(exe_dir))
else:
    agents_dir = Path(__file__).resolve().parents[1] / "agents"
    if str(agents_dir) not in sys.path:
        sys.path.insert(0, str(agents_dir))

# Bypass corporate/system proxy for localhost Ollama calls
existing_np = os.environ.get("NO_PROXY", "")
if "localhost" not in existing_np:
    os.environ["NO_PROXY"] = f"{existing_np},localhost,127.0.0.1".strip(",")

import uvicorn
from api.main import app


def main() -> None:
    host = os.environ.get("NETAUDIT_API_HOST", "127.0.0.1")
    port = int(os.environ.get("NETAUDIT_API_PORT", "8000"))
    uvicorn.run(app, host=host, port=port, log_level="info")


if __name__ == "__main__":
    main()
