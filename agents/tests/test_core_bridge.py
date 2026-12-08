from tools.core_bridge import CoreBridge


def test_core_bridge_mock_lan_wifi_mikrotik_perf_and_rules():
    bridge = CoreBridge()
    scope = ["192.168.88.0/24"]

    lan = bridge.lan_scan(scope, mock=True, mock_profile="default")
    wifi = bridge.wifi_scan(mock=True, mock_profile="default")
    mtk = bridge.mikrotik_collect("192.168.88.1", scope, mock=True, mock_profile="default")
    perf = bridge.perf_test("192.168.88.1", scope, mock=True, mock_profile="default")

    assert len(lan["hosts"]) >= 4
    assert len(wifi["networks"]) >= 2
    assert mtk["routeros_version"] == "7.10.0"
    assert perf["router_cpu_pct"] > 70.0

    eval_res = bridge.evaluate_rules(
        {
            "scope": scope,
            "mock_mode": True,
            "lan": lan,
            "wifi": wifi,
            "mikrotik": mtk,
            "performance": perf,
        }
    )
    assert eval_res["score"] < 30
    assert eval_res["total_findings"] >= 30
    assert len(eval_res["matched_cves"]) >= 3
