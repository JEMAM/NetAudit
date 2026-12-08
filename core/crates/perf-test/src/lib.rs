use anyhow::Result;
use netaudit_common::{mock::mock_perf_data, PerformanceData, ScopeValidator};
use std::time::{Duration, Instant};
use tokio::net::UdpSocket;
use tokio::process::Command;

#[derive(Debug, Clone)]
pub struct PerfConfig {
    pub gateway_ip: String,
    pub internet_target: String,
    pub dns_server: String,
    pub scope: Vec<String>,
    pub mock: bool,
    pub mock_profile: String,
}

impl Default for PerfConfig {
    fn default() -> Self {
        Self {
            gateway_ip: "192.168.88.1".to_string(),
            internet_target: "1.1.1.1".to_string(),
            dns_server: "192.168.88.1".to_string(),
            scope: vec!["192.168.88.0/24".to_string()],
            mock: false,
            mock_profile: "default".to_string(),
        }
    }
}

#[derive(Debug, Clone, PartialEq)]
pub struct PingStats {
    pub avg_ms: f64,
    pub jitter_ms: f64,
    pub loss_pct: f64,
}

pub fn parse_ping_output(raw: &str) -> PingStats {
    let mut rtts = Vec::new();
    let mut loss_pct = 0.0;

    for line in raw.lines() {
        let lower = line.to_ascii_lowercase();
        if let Some(idx) = lower.find("time=") {
            let after = &lower[idx + 5..];
            let num_str: String = after
                .chars()
                .take_while(|c| c.is_ascii_digit() || *c == '.')
                .collect();
            if let Ok(v) = num_str.parse::<f64>() {
                rtts.push(v);
            }
        } else if let Some(idx) = lower.find("tempo=") {
            let after = &lower[idx + 6..];
            let num_str: String = after
                .chars()
                .take_while(|c| c.is_ascii_digit() || *c == '.')
                .collect();
            if let Ok(v) = num_str.parse::<f64>() {
                rtts.push(v);
            }
        } else if lower.contains("time<1ms") || lower.contains("tempo<1ms") {
            rtts.push(0.5);
        }

        if lower.contains("% loss") || lower.contains("packet loss") || lower.contains("% de perda") {
            for tok in lower.split_whitespace() {
                if let Some(pct) = tok.strip_suffix('%') {
                    let clean = pct.trim_start_matches('(');
                    if let Ok(v) = clean.parse::<f64>() {
                        loss_pct = v;
                    }
                }
            }
        }
    }

    if rtts.is_empty() {
        return PingStats {
            avg_ms: 0.0,
            jitter_ms: 0.0,
            loss_pct,
        };
    }

    let avg_ms = rtts.iter().sum::<f64>() / rtts.len() as f64;
    let mut diffs = Vec::new();
    for w in rtts.windows(2) {
        diffs.push((w[1] - w[0]).abs());
    }
    let jitter_ms = if diffs.is_empty() {
        0.0
    } else {
        diffs.iter().sum::<f64>() / diffs.len() as f64
    };

    PingStats {
        avg_ms: (avg_ms * 100.0).round() / 100.0,
        jitter_ms: (jitter_ms * 100.0).round() / 100.0,
        loss_pct,
    }
}

async fn run_ping(target: &str) -> PingStats {
    let out = if cfg!(target_os = "windows") {
        Command::new("ping").args(["-n", "4", "-w", "1000", target]).output().await
    } else {
        Command::new("ping").args(["-c", "4", "-W", "1", target]).output().await
    };
    match out {
        Ok(o) => parse_ping_output(&String::from_utf8_lossy(&o.stdout)),
        Err(_) => PingStats {
            avg_ms: 0.0,
            jitter_ms: 0.0,
            loss_pct: 100.0,
        },
    }
}

/// Measures DNS resolution latency with a minimal UDP A-record query for `example.com`.
async fn measure_dns_ms(dns_ip: &str) -> f64 {
    let query: [u8; 29] = [
        0x12, 0x34, 0x01, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00,
        7, b'e', b'x', b'a', b'm', b'p', b'l', b'e', 3, b'c', b'o', b'm', 0,
        0x00, 0x01, 0x00, 0x01,
    ];
    let sock = match UdpSocket::bind("0.0.0.0:0").await {
        Ok(s) => s,
        Err(_) => return 0.0,
    };
    let target = format!("{}:53", dns_ip);
    let started = Instant::now();
    if sock.send_to(&query, &target).await.is_err() {
        return 0.0;
    }
    let mut buf = [0u8; 512];
    match tokio::time::timeout(Duration::from_millis(1500), sock.recv_from(&mut buf)).await {
        Ok(Ok(_)) => (started.elapsed().as_secs_f64() * 1000.0 * 100.0).round() / 100.0,
        _ => 1500.0,
    }
}

pub async fn run_perf_test(cfg: &PerfConfig) -> Result<PerformanceData> {
    let validator = ScopeValidator::new(&cfg.scope)?;
    validator.validate_ip(&cfg.gateway_ip)?;

    if cfg.mock {
        return Ok(mock_perf_data(&cfg.gateway_ip, &cfg.mock_profile));
    }

    let gw = run_ping(&cfg.gateway_ip).await;
    let inet = run_ping(&cfg.internet_target).await;
    let dns_avg_ms = measure_dns_ms(&cfg.dns_server).await;

    Ok(PerformanceData {
        gateway_ip: cfg.gateway_ip.clone(),
        gateway_latency_ms: gw.avg_ms,
        gateway_jitter_ms: gw.jitter_ms,
        gateway_packet_loss_pct: gw.loss_pct,
        internet_target: cfg.internet_target.clone(),
        internet_latency_ms: inet.avg_ms,
        internet_jitter_ms: inet.jitter_ms,
        internet_packet_loss_pct: inet.loss_pct,
        dns_server: cfg.dns_server.clone(),
        dns_avg_ms,
        effective_mtu: 1500,
        throughput_mbps: None,
        traceroute_hops: vec![cfg.gateway_ip.clone(), cfg.internet_target.clone()],
        router_cpu_pct: 0.0,
        router_ram_pct: 0.0,
        qos_configured: false,
        conntrack_usage_pct: 0.0,
        interface_errors_total: 0,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_ping_rtts_and_loss() {
        let win = r#"
Reply from 192.168.88.1: bytes=32 time=2ms TTL=64
Reply from 192.168.88.1: bytes=32 time=4ms TTL=64
Reply from 192.168.88.1: bytes=32 time=2ms TTL=64
Ping statistics for 192.168.88.1:
    Packets: Sent = 4, Received = 3, Lost = 1 (25% loss),
"#;
        let stats = parse_ping_output(win);
        assert!((stats.avg_ms - 2.67).abs() < 0.05);
        assert!((stats.jitter_ms - 2.0).abs() < 0.05);
        assert!((stats.loss_pct - 25.0).abs() < 0.01);
    }
}
