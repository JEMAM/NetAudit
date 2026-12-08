use serde::{Deserialize, Serialize};
use std::time::Instant;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Envelope<T> {
    pub ok: bool,
    pub data: Option<T>,
    pub error: Option<String>,
    pub duration_ms: u64,
}

impl<T> Envelope<T> {
    pub fn success(data: T, started: Instant) -> Self {
        Self {
            ok: true,
            data: Some(data),
            error: None,
            duration_ms: started.elapsed().as_millis() as u64,
        }
    }

    pub fn failure(err: impl Into<String>, started: Instant) -> Self {
        Self {
            ok: false,
            data: None,
            error: Some(err.into()),
            duration_ms: started.elapsed().as_millis() as u64,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord)]
#[serde(rename_all = "lowercase")]
pub enum Severity {
    Info,
    Low,
    Medium,
    High,
    Critical,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PortInfo {
    pub port: u16,
    pub service: String,
    pub banner: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LanHost {
    pub ip: String,
    pub mac: String,
    pub hostname: Option<String>,
    pub vendor: Option<String>,
    pub known: bool,
    pub device_type: String, // router, server, workstation, iot, unknown
    pub open_ports: Vec<PortInfo>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DuplicateIp {
    pub ip: String,
    pub macs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct LanScanData {
    pub scope: Vec<String>,
    pub hosts: Vec<LanHost>,
    pub unknown_hosts_count: usize,
    pub cleartext_ports_count: usize,
    pub sensitive_ports_count: usize,
    pub duplicate_ips: Vec<DuplicateIp>,
    pub duplicate_ips_count: usize,
    pub rogue_dhcp_detected: bool,
    pub rogue_dhcp_servers: Vec<String>,
    pub segmentation_present: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WifiNetwork {
    pub ssid: String,
    pub bssid: String,
    pub channel: u16,
    pub band: String, // "2.4GHz" | "5GHz" | "6GHz"
    pub channel_width_mhz: u16,
    pub signal_pct: u8,
    pub encryption: String, // "WPA3-SAE", "WPA2-AES", "WPA-TKIP", "WEP", "Open"
    pub wps_enabled: bool,
    pub default_ssid: bool,
    pub client_isolation: bool,
    pub is_guest_network: bool,
    pub connected_clients: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WifiScanData {
    pub platform: String,
    pub networks: Vec<WifiNetwork>,
    pub weak_encryption_count: usize,
    pub wps_enabled_count: usize,
    pub default_ssid_count: usize,
    pub overlapping_channels_24ghz: bool,
    pub wide_channel_24ghz: bool,
    pub client_isolation_enabled: bool,
    pub guest_network_present: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RosUser {
    pub name: String,
    pub group: String,
    pub disabled: bool,
    pub has_strong_password: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RosService {
    pub name: String,
    pub port: u16,
    pub disabled: bool,
    pub address: String,
    pub exposed_to_wan: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MikrotikData {
    pub identity: String,
    pub model: String,
    pub routeros_version: String,
    pub routerboard_current_firmware: String,
    pub routerboard_upgrade_firmware: String,
    pub users: Vec<RosUser>,
    pub weak_password_policy: bool,
    pub services: Vec<RosService>,
    pub enabled_insecure_services: Vec<String>,
    pub management_exposed_wan: bool,
    pub services_without_address_restriction: bool,
    pub firewall_has_wan_input_drop: bool,
    pub firewall_has_established_related: bool,
    pub firewall_has_fasttrack: bool,
    pub risky_dstnat_count: usize,
    pub open_dns_amplifier: bool,
    pub upnp_enabled: bool,
    pub mac_discovery_untrusted: bool,
    pub snmp_default_community: bool,
    pub ntp_enabled: bool,
    pub remote_logging_enabled: bool,
    pub has_recent_backup: bool,
    pub bridge_vlan_filtering: bool,
    pub has_bruteforce_protection: bool,
    pub bandwidth_server_enabled: bool,
    pub proxy_or_socks_enabled: bool,
    pub suspicious_scripts_count: usize,
    pub suspicious_scripts: Vec<String>,
    pub dhcp_without_limits: bool,
    pub raw_masked_summary: serde_json::Value,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct PerformanceData {
    pub gateway_ip: String,
    pub gateway_latency_ms: f64,
    pub gateway_jitter_ms: f64,
    pub gateway_packet_loss_pct: f64,
    pub internet_target: String,
    pub internet_latency_ms: f64,
    pub internet_jitter_ms: f64,
    pub internet_packet_loss_pct: f64,
    pub dns_server: String,
    pub dns_avg_ms: f64,
    pub effective_mtu: u16,
    pub throughput_mbps: Option<f64>,
    pub traceroute_hops: Vec<String>,
    pub router_cpu_pct: f64,
    pub router_ram_pct: f64,
    pub qos_configured: bool,
    pub conntrack_usage_pct: f64,
    pub interface_errors_total: usize,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditSnapshot {
    pub scope: Vec<String>,
    pub mock_mode: bool,
    pub lan: Option<LanScanData>,
    pub wifi: Option<WifiScanData>,
    pub mikrotik: Option<MikrotikData>,
    pub performance: Option<PerformanceData>,
}
