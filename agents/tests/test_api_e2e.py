from fastapi.testclient import TestClient

from api.main import create_app


def test_full_api_e2e_mock_workflow(tmp_path):
    app = create_app(db_path=tmp_path / "test_netaudit.db")
    client = TestClient(app)

    # 1. Health & consent gate
    health = client.get("/api/health")
    assert health.status_code == 200
    assert health.json()["core_binary_ok"] is True

    consent = client.get("/api/consent")
    assert consent.json()["accepted"] is False

    # Audit blocked before consent
    blocked = client.post("/api/audits", json={"profile": "full", "mock_mode": True, "use_llm": False})
    assert blocked.status_code == 403

    # Accept consent
    accepted = client.post("/api/consent", json={"accepted": True, "operator_name": "Tester"})
    assert accepted.status_code == 200
    assert accepted.json()["accepted"] is True

    # 2. Scope validation on config
    bad_cfg = client.put(
        "/api/config",
        json={
            "allowed_scope": ["192.168.88.0/24"],
            "mikrotik_host": "10.0.0.1",
            "mock_mode": True,
        },
    )
    assert bad_cfg.status_code == 400

    # 3. Start vulnerable mock audit & consume SSE stream
    started = client.post(
        "/api/audits",
        json={"profile": "full", "mock_mode": True, "mock_profile": "default", "use_llm": False},
    )
    assert started.status_code == 200
    audit_id_1 = started.json()["audit_id"]

    events = []
    with client.stream("GET", f"/api/audits/{audit_id_1}/stream") as resp:
        assert resp.status_code == 200
        for line in resp.iter_lines():
            if line.startswith("data: "):
                events.append(line[6:])
    assert any('"progress": 100' in e for e in events)

    detail_1 = client.get(f"/api/audits/{audit_id_1}").json()
    assert detail_1["score"] < 30
    assert len(detail_1["findings"]) >= 30
    assert len(detail_1["tool_calls"]) >= 4

    # 4. Generate remediation script for a finding with commands
    cmd_finding = next(f for f in detail_1["findings"] if f["routeros_commands"])
    rem_resp = client.post(
        f"/api/audits/{audit_id_1}/findings/{cmd_finding['id']}/remediation?use_llm=false"
    )
    assert rem_resp.status_code == 200
    rem = rem_resp.json()
    assert rem["allowlist_verified"] is True
    assert len(rem["backup_commands"]) >= 2

    # Apply blocked without confirmation
    no_confirm = client.post(
        f"/api/remediations/{rem['id']}/apply",
        json={"confirmed": False, "confirmation_phrase": ""},
    )
    assert no_confirm.status_code == 400

    # Apply with confirmation
    applied = client.post(
        f"/api/remediations/{rem['id']}/apply",
        json={"confirmed": True, "confirmation_phrase": "CONFIRMO APLICAR"},
    )
    assert applied.status_code == 200
    assert applied.json()["remediation"]["status"] == "applied"

    # Rollback
    rb = client.post(f"/api/remediations/{rem['id']}/rollback")
    assert rb.status_code == 200
    assert rb.json()["remediation"]["status"] == "rolled_back"

    # 5. Run second hardened audit and compare history
    started_2 = client.post(
        "/api/audits",
        json={"profile": "full", "mock_mode": True, "mock_profile": "hardened", "use_llm": False},
    )
    audit_id_2 = started_2.json()["audit_id"]
    with client.stream("GET", f"/api/audits/{audit_id_2}/stream") as resp:
        for _ in resp.iter_lines():
            pass

    comp = client.get(f"/api/audits/compare?a={audit_id_1}&b={audit_id_2}")
    assert comp.status_code == 200
    comp_json = comp.json()
    assert comp_json["score_delta"] > 50
    assert len(comp_json["resolved_findings"]) >= 30

    # 6. Export JSON, Markdown and PDF
    exp_json = client.get(f"/api/audits/{audit_id_1}/export?format=json")
    assert exp_json.status_code == 200
    exp_md = client.get(f"/api/audits/{audit_id_1}/export?format=md")
    assert exp_md.status_code == 200
    assert "# Relatório de Auditoria NetAudit" in exp_md.text
    exp_pdf = client.get(f"/api/audits/{audit_id_1}/export?format=pdf")
    assert exp_pdf.status_code == 200
    assert exp_pdf.content.startswith(b"%PDF-")
