from __future__ import annotations

import json
import os
import subprocess
import tempfile
from pathlib import Path
from typing import Any

from db.database import Database
from paths import get_app_home
from security import ensure_in_scope, mask_data, validate_scope_entries


class CoreBridgeError(RuntimeError):
    """Raised when netaudit-core fails or returns ok=false."""


def find_repo_root() -> Path:
    return get_app_home()


def find_core_binary() -> Path:
    env_bin = os.environ.get("NETAUDIT_CORE_BIN")
    if env_bin and Path(env_bin).exists():
        return Path(env_bin)

    root = find_repo_root()
    candidates = [
        root / "core" / "netaudit-core.exe",
        root / "core" / "netaudit-core",
        root / "core" / "target" / "release" / "netaudit-core.exe",
        root / "core" / "target" / "debug" / "netaudit-core.exe",
        root / "core" / "target" / "release" / "netaudit-core",
        root / "core" / "target" / "debug" / "netaudit-core",
    ]
    for c in candidates:
        if c.exists():
            return c
    raise FileNotFoundError(
        "Binário netaudit-core não encontrado. Execute `cargo build --release` em core/."
    )


class CoreBridge:
    def __init__(self, db: Database | None = None) -> None:
        self.root = find_repo_root()
        self.rules_dir = self.root / "rules"
        self.db = db

    def _run_cli(
        self,
        args: list[str],
        audit_id: str | None = None,
        agent_name: str = "system",
        tool_name: str = "netaudit-core",
    ) -> dict[str, Any]:
        binary = find_core_binary()
        cmd = [str(binary), *args]
        proc = subprocess.run(
            cmd,
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=60,
        )
        stdout = proc.stdout.strip()
        if not stdout:
            err_msg = proc.stderr.strip() or f"Código de saída {proc.returncode}"
            if self.db and audit_id:
                self.db.log_tool_call(audit_id, agent_name, tool_name, {"args": args}, False, 0)
            raise CoreBridgeError(f"Falha ao executar {tool_name}: {err_msg}")

        envelope = json.loads(stdout)
        ok = bool(envelope.get("ok"))
        dur = int(envelope.get("duration_ms", 0))
        if self.db and audit_id:
            self.db.log_tool_call(audit_id, agent_name, tool_name, {"args": args}, ok, dur)

        if not ok:
            raise CoreBridgeError(envelope.get("error") or "Erro desconhecido no netaudit-core")
        return mask_data(envelope["data"])

    def lan_scan(
        self,
        scope: list[str],
        mock: bool = True,
        mock_profile: str = "default",
        audit_id: str | None = None,
    ) -> dict[str, Any]:
        validate_scope_entries(scope)
        args = ["lan-scan"]
        for s in scope:
            args.extend(["--scope", s])
        if mock:
            args.extend(["--mock", "--mock-profile", mock_profile])
        return self._run_cli(args, audit_id=audit_id, agent_name="lan_agent", tool_name="lan-scan")

    def wifi_scan(
        self,
        mock: bool = True,
        mock_profile: str = "default",
        audit_id: str | None = None,
    ) -> dict[str, Any]:
        args = ["wifi-scan"]
        if mock:
            args.extend(["--mock", "--mock-profile", mock_profile])
        return self._run_cli(args, audit_id=audit_id, agent_name="wifi_agent", tool_name="wifi-scan")

    def mikrotik_collect(
        self,
        host: str,
        scope: list[str],
        port: int = 8729,
        transport: str = "api-tls",
        mock: bool = True,
        mock_profile: str = "default",
        audit_id: str | None = None,
    ) -> dict[str, Any]:
        ensure_in_scope(host, scope)
        args = [
            "mikrotik-collect",
            "--host",
            host,
            "--port",
            str(port),
            "--transport",
            transport,
        ]
        for s in scope:
            args.extend(["--scope", s])
        if mock:
            args.extend(["--mock", "--mock-profile", mock_profile])
        return self._run_cli(
            args, audit_id=audit_id, agent_name="mikrotik_agent", tool_name="mikrotik-collect"
        )

    def perf_test(
        self,
        gateway: str,
        scope: list[str],
        mock: bool = True,
        mock_profile: str = "default",
        audit_id: str | None = None,
    ) -> dict[str, Any]:
        ensure_in_scope(gateway, scope)
        args = ["perf-test", "--gateway", gateway]
        for s in scope:
            args.extend(["--scope", s])
        if mock:
            args.extend(["--mock", "--mock-profile", mock_profile])
        return self._run_cli(
            args, audit_id=audit_id, agent_name="performance_agent", tool_name="perf-test"
        )

    def evaluate_rules(
        self, snapshot: dict[str, Any], audit_id: str | None = None
    ) -> dict[str, Any]:
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".json", delete=False, encoding="utf-8"
        ) as tf:
            json.dump(snapshot, tf, ensure_ascii=False)
            tmp_path = tf.name
        try:
            args = [
                "evaluate-rules",
                "--rules-dir",
                str(self.rules_dir),
                "--input",
                tmp_path,
            ]
            return self._run_cli(
                args, audit_id=audit_id, agent_name="orchestrator", tool_name="evaluate-rules"
            )
        finally:
            Path(tmp_path).unlink(missing_ok=True)

    def validate_commands_cli(self, commands: list[str]) -> dict[str, Any]:
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".rsc", delete=False, encoding="utf-8"
        ) as tf:
            tf.write("\n".join(commands))
            tmp_path = tf.name
        try:
            return self._run_cli(
                ["validate-commands", "--commands-file", tmp_path],
                agent_name="remediation_agent",
                tool_name="validate-commands",
            )
        finally:
            Path(tmp_path).unlink(missing_ok=True)

    def apply_remediation(
        self,
        host: str,
        scope: list[str],
        port: int,
        transport: str,
        commands: list[str],
        confirmed: bool,
        mock: bool = True,
        audit_id: str | None = None,
    ) -> dict[str, Any]:
        ensure_in_scope(host, scope)
        if not confirmed:
            raise CoreBridgeError("Confirmação humana obrigatória.")
        with tempfile.NamedTemporaryFile(
            mode="w", suffix=".rsc", delete=False, encoding="utf-8"
        ) as tf:
            tf.write("\n".join(commands))
            tmp_path = tf.name
        try:
            args = [
                "apply-remediation",
                "--host",
                host,
                "--port",
                str(port),
                "--transport",
                transport,
                "--commands-file",
                tmp_path,
                "--allow-write",
                "--confirmed",
            ]
            for s in scope:
                args.extend(["--scope", s])
            if mock:
                args.append("--mock")
            return self._run_cli(
                args,
                audit_id=audit_id,
                agent_name="remediation_agent",
                tool_name="apply-remediation",
            )
        finally:
            Path(tmp_path).unlink(missing_ok=True)
