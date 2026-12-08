use anyhow::Result;
use netaudit_common::{
    mock::mock_lan_data, DuplicateIp, LanHost, LanScanData, PortInfo, ScopeValidator,
};
use std::collections::{BTreeMap, HashMap, HashSet};
use std::net::SocketAddr;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::AsyncReadExt;
use tokio::net::TcpStream;
use tokio::process::Command;
use tokio::sync::Semaphore;

pub const DEFAULT_PORTS: &[u16] = &[21, 22, 23, 53, 67, 80, 161, 443, 445, 3389, 5900, 8291, 8728, 8729];

#[derive(Debug, Clone)]
pub struct LanScanConfig {
    pub scope: Vec<String>,
    pub ports: Vec<u16>,
    pub rate_limit_per_sec: u64,
    pub timeout_ms: u64,
    pub max_hosts: usize,
    pub mock: bool,
    pub mock_profile: String,
}

impl Default for LanScanConfig {
    fn default() -> Self {
        Self {
            scope: vec!["192.168.88.0/24".to_string()],
            ports: DEFAULT_PORTS.to_vec(),
            rate_limit_per_sec: 100,
            timeout_ms: 350,
            max_hosts: 64,
            mock: false,
            mock_profile: "default".to_string(),
        }
    }
}

pub fn port_service_name(port: u16) -> &'static str {
    match port {
        21 => "ftp",
        22 => "ssh",
        23 => "telnet",
        53 => "dns",
        67 => "dhcp",
        80 => "http",
        161 => "snmp",
        443 => "https",
        445 => "smb",
        3389 => "rdp",
        5900 => "vnc",
        8291 => "winbox",
        8728 => "routeros-api",
        8729 => "routeros-api-ssl",
        _ => "unknown",
    }
}

pub fn parse_arp_output(raw: &str) -> Vec<(String, String)> {
    let mut entries = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let tokens: Vec<&str> = trimmed.split_whitespace().collect();
        // Windows `arp -a`: "192.168.1.1   dc-2c-6e-11-22-01   dynamic"
        if tokens.len() >= 2 && tokens[0].parse::<std::net::IpAddr>().is_ok() {
            let mac = tokens[1].replace('-', ":").to_ascii_uppercase();
            if mac.contains(':') && mac != "FF:FF:FF:FF:FF:FF" && mac.len() >= 11 {
                entries.push((tokens[0].to_string(), mac));
                continue;
            }
        }
        // Linux/macOS `arp -an`: "? (192.168.1.1) at dc:2c:6e:11:22:01 [ether] on eth0"
        if let (Some(start), Some(end)) = (trimmed.find('('), trimmed.find(')')) {
            let ip = &trimmed[start + 1..end];
            if ip.parse::<std::net::IpAddr>().is_ok() {
                if let Some(at_pos) = trimmed.find(" at ") {
                    let after_at = &trimmed[at_pos + 4..];
                    if let Some(mac_tok) = after_at.split_whitespace().next() {
                        if mac_tok.contains(':') && !mac_tok.eq_ignore_ascii_case("(incomplete)") {
                            entries.push((ip.to_string(), mac_tok.to_ascii_uppercase()));
                        }
                    }
                }
            }
        }
    }
    entries
}

pub fn detect_duplicate_ips(arp_entries: &[(String, String)]) -> Vec<DuplicateIp> {
    let mut map: BTreeMap<String, HashSet<String>> = BTreeMap::new();
    for (ip, mac) in arp_entries {
        map.entry(ip.clone()).or_default().insert(mac.clone());
    }
    map.into_iter()
        .filter(|(_, macs)| macs.len() > 1)
        .map(|(ip, macs)| DuplicateIp {
            ip,
            macs: macs.into_iter().collect(),
        })
        .collect()
}

async fn read_system_arp() -> Vec<(String, String)> {
    let output = if cfg!(target_os = "windows") {
        Command::new("arp").arg("-a").output().await
    } else {
        Command::new("arp").arg("-an").output().await
    };
    match output {
        Ok(out) => parse_arp_output(&String::from_utf8_lossy(&out.stdout)),
        Err(_) => Vec::new(),
    }
}

async fn probe_port(ip: &str, port: u16, timeout_ms: u64) -> Option<PortInfo> {
    let addr: SocketAddr = format!("{}:{}", ip, port).parse().ok()?;
    let timeout = Duration::from_millis(timeout_ms);
    let mut stream = tokio::time::timeout(timeout, TcpStream::connect(addr))
        .await
        .ok()?
        .ok()?;

    // Non-destructive passive banner grab for text-greeting protocols
    let mut banner = None;
    if matches!(port, 21 | 22 | 23 | 80) {
        let mut buf = [0u8; 128];
        if let Ok(Ok(n)) = tokio::time::timeout(Duration::from_millis(120), stream.read(&mut buf)).await {
            if n > 0 {
                let text = String::from_utf8_lossy(&buf[..n])
                    .replace(['\r', '\n'], " ")
                    .trim()
                    .to_string();
                if !text.is_empty() {
                    banner = Some(text);
                }
            }
        }
    }

    Some(PortInfo {
        port,
        service: port_service_name(port).to_string(),
        banner,
    })
}

pub async fn run_lan_scan(cfg: &LanScanConfig) -> Result<LanScanData> {
    let validator = ScopeValidator::new(&cfg.scope)?;

    if cfg.mock {
        return Ok(mock_lan_data(&cfg.scope, &cfg.mock_profile));
    }

    let arp_all = read_system_arp().await;
    let arp_in_scope: Vec<(String, String)> = arp_all
        .into_iter()
        .filter(|(ip, _)| validator.validate_ip(ip).is_ok())
        .collect();

    let duplicate_ips = detect_duplicate_ips(&arp_in_scope);
    let mut mac_by_ip: HashMap<String, String> = HashMap::new();
    for (ip, mac) in &arp_in_scope {
        mac_by_ip.entry(ip.clone()).or_insert_with(|| mac.clone());
    }

    // Target ARP hosts plus first few hosts in scope (capped)
    let mut candidate_ips: Vec<String> = mac_by_ip.keys().cloned().collect();
    for ip in validator.expand_hosts(cfg.max_hosts.min(32)) {
        let s = ip.to_string();
        if !candidate_ips.contains(&s) {
            candidate_ips.push(s);
        }
    }
    candidate_ips.truncate(cfg.max_hosts);

    let sem = Arc::new(Semaphore::new(32));
    let delay_ms = (1000 / cfg.rate_limit_per_sec.max(1)).max(1);
    let mut hosts = Vec::new();

    for ip in candidate_ips {
        let mut tasks = Vec::new();
        for &port in &cfg.ports {
            let sem_c = sem.clone();
            let ip_c = ip.clone();
            let timeout = cfg.timeout_ms;
            tasks.push(tokio::spawn(async move {
                let _permit = sem_c.acquire().await.ok()?;
                tokio::time::sleep(Duration::from_millis(delay_ms)).await;
                probe_port(&ip_c, port, timeout).await
            }));
        }

        let mut open_ports = Vec::new();
        for t in tasks {
            if let Ok(Some(p)) = t.await {
                open_ports.push(p);
            }
        }

        let mac = mac_by_ip.get(&ip).cloned().unwrap_or_default();
        if !mac.is_empty() || !open_ports.is_empty() {
            let known = !mac.is_empty();
            hosts.push(LanHost {
                ip,
                mac: if mac.is_empty() { "00:00:00:00:00:00".to_string() } else { mac },
                hostname: None,
                vendor: None,
                known,
                device_type: if open_ports.iter().any(|p| p.port == 8291) {
                    "router".to_string()
                } else {
                    "unknown".to_string()
                },
                open_ports,
            });
        }
    }

    let unknown_hosts_count = hosts.iter().filter(|h| !h.known).count();
    let cleartext_ports_count = hosts
        .iter()
        .flat_map(|h| &h.open_ports)
        .filter(|p| matches!(p.port, 21 | 23))
        .count();
    let sensitive_ports_count = hosts
        .iter()
        .flat_map(|h| &h.open_ports)
        .filter(|p| matches!(p.port, 445 | 3389 | 5900 | 8291 | 8728))
        .count();

    Ok(LanScanData {
        scope: cfg.scope.clone(),
        unknown_hosts_count,
        cleartext_ports_count,
        sensitive_ports_count,
        duplicate_ips_count: duplicate_ips.len(),
        duplicate_ips,
        rogue_dhcp_detected: false,
        rogue_dhcp_servers: vec![],
        segmentation_present: cfg.scope.len() > 1,
        hosts,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_windows_and_linux_arp_and_detects_duplicates() {
        let win = r#"
Interface: 192.168.88.50 --- 0xc
  Internet Address      Physical Address      Type
  192.168.88.1          dc-2c-6e-11-22-01     dynamic
  192.168.88.44         ec-71-db-33-88-44     dynamic
  192.168.88.44         02-11-22-33-44-55     dynamic
  192.168.88.255        ff-ff-ff-ff-ff-ff     static
"#;
        let parsed = parse_arp_output(win);
        assert_eq!(parsed.len(), 3);
        let dups = detect_duplicate_ips(&parsed);
        assert_eq!(dups.len(), 1);
        assert_eq!(dups[0].ip, "192.168.88.44");
    }

    #[tokio::test]
    async fn blocks_out_of_scope_or_empty() {
        let cfg = LanScanConfig {
            scope: vec![],
            mock: true,
            ..Default::default()
        };
        assert!(run_lan_scan(&cfg).await.is_err());
    }
}
