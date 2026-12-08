# -*- mode: python ; coding: utf-8 -*-
from pathlib import Path
from PyInstaller.utils.hooks import collect_all, collect_submodules

ROOT = Path(SPECPATH).resolve().parent
AGENTS_DIR = ROOT / "agents"

datas = []
binaries = []
hiddenimports = [
    "api.main",
    "orchestrator",
    "agent_common",
    "knowledge_base",
    "paths",
    "lan_agent",
    "wifi_agent",
    "mikrotik_agent",
    "vuln_agent",
    "performance_agent",
    "remediation_agent",
    "report_agent",
    "db.database",
    "schemas.models",
    "security",
    "security.allowlist",
    "security.masking",
    "security.scope",
    "tools.core_bridge",
    "uvicorn.logging",
    "uvicorn.loops.auto",
    "uvicorn.protocols.http.auto",
    "uvicorn.protocols.websockets.auto",
    "uvicorn.lifespan.on",
]

for pkg in ("agno", "lancedb", "pyarrow", "reportlab", "ollama", "openai", "sqlalchemy"):
    d, b, h = collect_all(pkg)
    datas += d
    binaries += b
    hiddenimports += h

hiddenimports += collect_submodules("pydantic")

a = Analysis(
    [str(ROOT / "packaging" / "netaudit_api_entry.py")],
    pathex=[str(AGENTS_DIR)],
    binaries=binaries,
    datas=datas,
    hiddenimports=hiddenimports,
    hookspath=[],
    hooksconfig={},
    runtime_hooks=[],
    excludes=[],
    noarchive=False,
)

pyz = PYZ(a.pure)

exe = EXE(
    pyz,
    a.scripts,
    [],
    exclude_binaries=True,
    name="netaudit-api",
    debug=False,
    bootloader_ignore_signals=False,
    strip=False,
    upx=False,
    console=True,
)

coll = COLLECT(
    exe,
    a.binaries,
    a.datas,
    strip=False,
    upx=False,
    name="netaudit-api",
)
