from __future__ import annotations

import json
import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

from paths import get_data_dir
from schemas.models import (
    AuditComparison,
    AuditConfig,
    AuditDetail,
    AuditSummaryItem,
    ConsentStatus,
    CveMatch,
    FindingItem,
    RemediationPlan,
)
from security import mask_data

DISCLAIMER_TEXT = (
    "AVISO DE USO AUTORIZADO: O NetAudit realiza varreduras de rede, coleta de "
    "configurações MikroTik e testes de performance que devem ser executados "
    "EXCLUSIVAMENTE em redes próprias ou com autorização formal explícita do proprietário. "
    "O uso não autorizado é proibido."
)


def _utc_now() -> str:
    return datetime.now(timezone.utc).isoformat()


class Database:
    def __init__(self, db_path: str | Path | None = None) -> None:
        if db_path is None:
            db_path = get_data_dir() / "netaudit.db"
        self.db_path = Path(db_path)
        self.db_path.parent.mkdir(parents=True, exist_ok=True)
        self._init_schema()

    @contextmanager
    def connect(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()

    def _init_schema(self) -> None:
        with self.connect() as conn:
            conn.executescript(
                """
                CREATE TABLE IF NOT EXISTS consent (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    accepted INTEGER NOT NULL DEFAULT 0,
                    operator_name TEXT,
                    accepted_at TEXT
                );

                CREATE TABLE IF NOT EXISTS app_config (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    config_json TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );

                CREATE TABLE IF NOT EXISTS audits (
                    id TEXT PRIMARY KEY,
                    created_at TEXT NOT NULL,
                    profile TEXT NOT NULL,
                    mock_mode INTEGER NOT NULL,
                    mock_profile TEXT NOT NULL,
                    status TEXT NOT NULL,
                    score INTEGER NOT NULL DEFAULT 0,
                    executive_summary TEXT NOT NULL DEFAULT '',
                    severity_counts_json TEXT NOT NULL DEFAULT '{}',
                    category_counts_json TEXT NOT NULL DEFAULT '{}',
                    snapshot_json TEXT NOT NULL DEFAULT '{}',
                    cves_json TEXT NOT NULL DEFAULT '[]'
                );

                CREATE TABLE IF NOT EXISTS findings (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    audit_id TEXT NOT NULL,
                    rule_id TEXT NOT NULL,
                    category TEXT NOT NULL,
                    title TEXT NOT NULL,
                    description TEXT NOT NULL,
                    severity TEXT NOT NULL,
                    evidence TEXT NOT NULL,
                    remediation TEXT NOT NULL,
                    ai_explanation TEXT NOT NULL DEFAULT '',
                    routeros_commands_json TEXT NOT NULL DEFAULT '[]',
                    rollback_commands_json TEXT NOT NULL DEFAULT '[]',
                    cve_refs_json TEXT NOT NULL DEFAULT '[]',
                    status TEXT NOT NULL DEFAULT 'open',
                    FOREIGN KEY (audit_id) REFERENCES audits(id)
                );

                CREATE TABLE IF NOT EXISTS remediations (
                    id TEXT PRIMARY KEY,
                    audit_id TEXT NOT NULL,
                    finding_id INTEGER NOT NULL,
                    rule_id TEXT NOT NULL,
                    backup_commands_json TEXT NOT NULL,
                    commands_json TEXT NOT NULL,
                    rollback_commands_json TEXT NOT NULL,
                    allowlist_verified INTEGER NOT NULL,
                    validation_details_json TEXT NOT NULL,
                    explanation TEXT NOT NULL,
                    status TEXT NOT NULL,
                    applied_at TEXT
                );

                CREATE TABLE IF NOT EXISTS tool_call_logs (
                    id INTEGER PRIMARY KEY AUTOINCREMENT,
                    audit_id TEXT NOT NULL,
                    agent_name TEXT NOT NULL,
                    tool_name TEXT NOT NULL,
                    args_json TEXT NOT NULL,
                    ok INTEGER NOT NULL,
                    duration_ms INTEGER NOT NULL,
                    created_at TEXT NOT NULL
                );
                """
            )
            row = conn.execute("SELECT id FROM consent WHERE id = 1").fetchone()
            if not row:
                conn.execute("INSERT INTO consent (id, accepted) VALUES (1, 0)")
            cfg_row = conn.execute("SELECT id FROM app_config WHERE id = 1").fetchone()
            if not cfg_row:
                default_cfg = AuditConfig(
                    ollama_host=os.environ.get("OLLAMA_HOST", "http://localhost:11434")
                )
                conn.execute(
                    "INSERT INTO app_config (id, config_json, updated_at) VALUES (1, ?, ?)",
                    (default_cfg.model_dump_json(), _utc_now()),
                )

    def get_consent(self) -> ConsentStatus:
        with self.connect() as conn:
            row = conn.execute("SELECT accepted, accepted_at FROM consent WHERE id = 1").fetchone()
            return ConsentStatus(
                accepted=bool(row["accepted"]) if row else False,
                accepted_at=row["accepted_at"] if row else None,
                disclaimer=DISCLAIMER_TEXT,
            )

    def set_consent(self, accepted: bool, operator_name: str) -> ConsentStatus:
        ts = _utc_now() if accepted else None
        with self.connect() as conn:
            conn.execute(
                "UPDATE consent SET accepted = ?, operator_name = ?, accepted_at = ? WHERE id = 1",
                (1 if accepted else 0, operator_name, ts),
            )
        return self.get_consent()

    def get_config(self) -> AuditConfig:
        with self.connect() as conn:
            row = conn.execute("SELECT config_json FROM app_config WHERE id = 1").fetchone()
            return AuditConfig.model_validate_json(row["config_json"])

    def update_config(self, cfg: AuditConfig) -> AuditConfig:
        with self.connect() as conn:
            conn.execute(
                "UPDATE app_config SET config_json = ?, updated_at = ? WHERE id = 1",
                (cfg.model_dump_json(), _utc_now()),
            )
        return cfg

    def create_audit(self, profile: str, mock_mode: bool, mock_profile: str) -> str:
        audit_id = uuid.uuid4().hex[:12]
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO audits (id, created_at, profile, mock_mode, mock_profile, status)
                VALUES (?, ?, ?, ?, ?, 'running')
                """,
                (audit_id, _utc_now(), profile, 1 if mock_mode else 0, mock_profile),
            )
        return audit_id

    def log_tool_call(
        self,
        audit_id: str,
        agent_name: str,
        tool_name: str,
        args: dict[str, Any],
        ok: bool,
        duration_ms: int,
    ) -> None:
        safe_args = mask_data(args)
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO tool_call_logs (audit_id, agent_name, tool_name, args_json, ok, duration_ms, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    audit_id,
                    agent_name,
                    tool_name,
                    json.dumps(safe_args, ensure_ascii=False),
                    1 if ok else 0,
                    duration_ms,
                    _utc_now(),
                ),
            )

    def complete_audit(
        self,
        audit_id: str,
        score: int,
        executive_summary: str,
        severity_counts: dict[str, int],
        category_counts: dict[str, int],
        snapshot: dict[str, Any],
        matched_cves: list[dict[str, Any]],
        findings: list[FindingItem],
        status: str = "completed",
    ) -> None:
        safe_snapshot = mask_data(snapshot)
        with self.connect() as conn:
            conn.execute(
                """
                UPDATE audits
                SET status = ?, score = ?, executive_summary = ?,
                    severity_counts_json = ?, category_counts_json = ?,
                    snapshot_json = ?, cves_json = ?
                WHERE id = ?
                """,
                (
                    status,
                    score,
                    executive_summary,
                    json.dumps(severity_counts, ensure_ascii=False),
                    json.dumps(category_counts, ensure_ascii=False),
                    json.dumps(safe_snapshot, ensure_ascii=False),
                    json.dumps(matched_cves, ensure_ascii=False),
                    audit_id,
                ),
            )
            for f in findings:
                conn.execute(
                    """
                    INSERT INTO findings (
                        audit_id, rule_id, category, title, description, severity,
                        evidence, remediation, ai_explanation, routeros_commands_json,
                        rollback_commands_json, cve_refs_json, status
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        audit_id,
                        f.rule_id,
                        f.category,
                        f.title,
                        f.description,
                        f.severity,
                        f.evidence,
                        f.remediation,
                        f.ai_explanation,
                        json.dumps(f.routeros_commands, ensure_ascii=False),
                        json.dumps(f.rollback_commands, ensure_ascii=False),
                        json.dumps(f.cve_refs, ensure_ascii=False),
                        f.status,
                    ),
                )

    def list_audits(self) -> list[AuditSummaryItem]:
        with self.connect() as conn:
            rows = conn.execute(
                "SELECT * FROM audits ORDER BY created_at DESC"
            ).fetchall()
            items: list[AuditSummaryItem] = []
            for r in rows:
                sev = json.loads(r["severity_counts_json"] or "{}")
                cat = json.loads(r["category_counts_json"] or "{}")
                total = sum(int(v) for v in sev.values())
                items.append(
                    AuditSummaryItem(
                        id=r["id"],
                        created_at=r["created_at"],
                        profile=r["profile"],
                        mock_mode=bool(r["mock_mode"]),
                        mock_profile=r["mock_profile"],
                        status=r["status"],
                        score=r["score"],
                        total_findings=total,
                        severity_counts=sev,
                        category_counts=cat,
                    )
                )
            return items

    def _row_to_finding(self, r: sqlite3.Row) -> FindingItem:
        return FindingItem(
            id=r["id"],
            audit_id=r["audit_id"],
            rule_id=r["rule_id"],
            category=r["category"],
            title=r["title"],
            description=r["description"],
            severity=r["severity"],
            evidence=r["evidence"],
            remediation=r["remediation"],
            ai_explanation=r["ai_explanation"],
            routeros_commands=json.loads(r["routeros_commands_json"] or "[]"),
            rollback_commands=json.loads(r["rollback_commands_json"] or "[]"),
            cve_refs=json.loads(r["cve_refs_json"] or "[]"),
            status=r["status"],
        )

    def get_audit(self, audit_id: str) -> AuditDetail | None:
        with self.connect() as conn:
            r = conn.execute("SELECT * FROM audits WHERE id = ?", (audit_id,)).fetchone()
            if not r:
                return None
            f_rows = conn.execute(
                "SELECT * FROM findings WHERE audit_id = ? ORDER BY id ASC", (audit_id,)
            ).fetchall()
            t_rows = conn.execute(
                "SELECT agent_name, tool_name, args_json, ok, duration_ms, created_at FROM tool_call_logs WHERE audit_id = ? ORDER BY id ASC",
                (audit_id,),
            ).fetchall()
            cves_raw = json.loads(r["cves_json"] or "[]")
            return AuditDetail(
                id=r["id"],
                created_at=r["created_at"],
                profile=r["profile"],
                mock_mode=bool(r["mock_mode"]),
                mock_profile=r["mock_profile"],
                status=r["status"],
                score=r["score"],
                executive_summary=r["executive_summary"],
                severity_counts=json.loads(r["severity_counts_json"] or "{}"),
                category_counts=json.loads(r["category_counts_json"] or "{}"),
                snapshot=json.loads(r["snapshot_json"] or "{}"),
                matched_cves=[CveMatch(**c) for c in cves_raw],
                findings=[self._row_to_finding(fr) for fr in f_rows],
                tool_calls=[
                    {
                        "agent_name": tr["agent_name"],
                        "tool_name": tr["tool_name"],
                        "args": json.loads(tr["args_json"] or "{}"),
                        "ok": bool(tr["ok"]),
                        "duration_ms": tr["duration_ms"],
                        "created_at": tr["created_at"],
                    }
                    for tr in t_rows
                ],
            )

    def get_finding(self, finding_id: int) -> FindingItem | None:
        with self.connect() as conn:
            r = conn.execute("SELECT * FROM findings WHERE id = ?", (finding_id,)).fetchone()
            return self._row_to_finding(r) if r else None

    def save_remediation(self, plan: RemediationPlan) -> RemediationPlan:
        rem_id = plan.id or uuid.uuid4().hex[:12]
        plan.id = rem_id
        with self.connect() as conn:
            conn.execute(
                """
                INSERT INTO remediations (
                    id, audit_id, finding_id, rule_id, backup_commands_json,
                    commands_json, rollback_commands_json, allowlist_verified,
                    validation_details_json, explanation, status, applied_at
                ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    rem_id,
                    plan.audit_id,
                    plan.finding_id,
                    plan.rule_id,
                    json.dumps(plan.backup_commands, ensure_ascii=False),
                    json.dumps(plan.commands, ensure_ascii=False),
                    json.dumps(plan.rollback_commands, ensure_ascii=False),
                    1 if plan.allowlist_verified else 0,
                    json.dumps(plan.validation_details, ensure_ascii=False),
                    plan.explanation,
                    plan.status,
                    plan.applied_at,
                ),
            )
        return plan

    def get_remediation(self, rem_id: str) -> RemediationPlan | None:
        with self.connect() as conn:
            r = conn.execute("SELECT * FROM remediations WHERE id = ?", (rem_id,)).fetchone()
            if not r:
                return None
            return RemediationPlan(
                id=r["id"],
                audit_id=r["audit_id"],
                finding_id=r["finding_id"],
                rule_id=r["rule_id"],
                backup_commands=json.loads(r["backup_commands_json"]),
                commands=json.loads(r["commands_json"]),
                rollback_commands=json.loads(r["rollback_commands_json"]),
                allowlist_verified=bool(r["allowlist_verified"]),
                validation_details=json.loads(r["validation_details_json"]),
                explanation=r["explanation"],
                status=r["status"],
                applied_at=r["applied_at"],
            )

    def update_remediation_status(
        self, rem_id: str, rem_status: str, finding_id: int, finding_status: str
    ) -> RemediationPlan | None:
        ts = _utc_now()
        with self.connect() as conn:
            conn.execute(
                "UPDATE remediations SET status = ?, applied_at = ? WHERE id = ?",
                (rem_status, ts, rem_id),
            )
            conn.execute(
                "UPDATE findings SET status = ? WHERE id = ?",
                (finding_status, finding_id),
            )
        return self.get_remediation(rem_id)

    def compare_audits(self, id_a: str, id_b: str) -> AuditComparison | None:
        a = self.get_audit(id_a)
        b = self.get_audit(id_b)
        if not a or not b:
            return None
        summaries = {s.id: s for s in self.list_audits()}
        map_a = {f.rule_id: f for f in a.findings}
        map_b = {f.rule_id: f for f in b.findings}

        resolved = [f for rid, f in map_a.items() if rid not in map_b]
        new_f = [f for rid, f in map_b.items() if rid not in map_a]
        persistent = [f for rid, f in map_b.items() if rid in map_a]

        return AuditComparison(
            audit_a=summaries[id_a],
            audit_b=summaries[id_b],
            score_delta=b.score - a.score,
            resolved_findings=resolved,
            new_findings=new_f,
            persistent_findings=persistent,
        )
