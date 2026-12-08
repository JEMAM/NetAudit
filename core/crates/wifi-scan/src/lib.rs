use anyhow::Result;
use netaudit_common::{mock::mock_wifi_data, WifiNetwork, WifiScanData};
use tokio::process::Command;

pub fn channel_to_band(ch: u16) -> String {
    if ch <= 14 {
        "2.4GHz".to_string()
    } else if ch <= 177 {
        "5GHz".to_string()
    } else {
        "6GHz".to_string()
    }
}

pub fn is_weak_encryption(enc: &str) -> bool {
    let lower = enc.to_ascii_lowercase();
    lower.contains("open") || lower.contains("wep") || lower.contains("tkip") || lower == "wpa"
}

pub fn is_default_ssid(ssid: &str) -> bool {
    let lower = ssid.to_ascii_lowercase();
    lower.starts_with("mikrotik")
        || lower.starts_with("tp-link")
        || lower.starts_with("dlink")
        || lower.starts_with("intelbras")
        || lower.starts_with("netgear")
        || lower.starts_with("default")
}

/// Parses `netsh wlan show networks mode=bssid` output on Windows.
pub fn parse_netsh_output(raw: &str) -> Vec<WifiNetwork> {
    let mut networks = Vec::new();
    let mut current_ssid = String::new();
    let mut current_auth = String::from("Unknown");
    let mut current_enc = String::from("Unknown");
    let mut current_bssid = String::new();
    let mut current_signal: u8 = 0;
    let mut current_channel: u16 = 0;

    let flush_bssid = |networks: &mut Vec<WifiNetwork>,
                       ssid: &str,
                       bssid: &str,
                       auth: &str,
                       enc: &str,
                       sig: u8,
                       ch: u16| {
        if bssid.is_empty() {
            return;
        }
        let combined_enc = if auth.to_ascii_lowercase().contains("open") {
            "Open".to_string()
        } else if auth.to_ascii_lowercase().contains("wep") || enc.to_ascii_lowercase().contains("wep") {
            "WEP".to_string()
        } else if auth.to_ascii_lowercase().contains("wpa3") {
            "WPA3-SAE".to_string()
        } else if enc.to_ascii_lowercase().contains("tkip") {
            "WPA-TKIP".to_string()
        } else {
            "WPA2-AES".to_string()
        };
        let band = channel_to_band(ch.max(1));
        let lower_ssid = ssid.to_ascii_lowercase();
        networks.push(WifiNetwork {
            ssid: if ssid.is_empty() { "<Oculto>".to_string() } else { ssid.to_string() },
            bssid: bssid.to_string(),
            channel: ch.max(1),
            band,
            channel_width_mhz: 20,
            signal_pct: sig,
            encryption: combined_enc,
            wps_enabled: false,
            default_ssid: is_default_ssid(ssid),
            client_isolation: false,
            is_guest_network: lower_ssid.contains("guest") || lower_ssid.contains("visit"),
            connected_clients: None,
        });
    };

    for line in raw.lines() {
        let trimmed = line.trim();
        if let Some((k, v)) = trimmed.split_once(':') {
            let key = k.trim().to_ascii_lowercase();
            let val = v.trim();
            if key.starts_with("ssid ") {
                flush_bssid(
                    &mut networks,
                    &current_ssid,
                    &current_bssid,
                    &current_auth,
                    &current_enc,
                    current_signal,
                    current_channel,
                );
                current_bssid.clear();
                current_ssid = val.to_string();
                current_auth = "Unknown".to_string();
                current_enc = "Unknown".to_string();
                current_signal = 0;
                current_channel = 1;
            } else if key.starts_with("authentication") || key.starts_with("autentica") {
                current_auth = val.to_string();
            } else if key.starts_with("encryption") || key.starts_with("criptografia") {
                current_enc = val.to_string();
            } else if key.starts_with("bssid") {
                flush_bssid(
                    &mut networks,
                    &current_ssid,
                    &current_bssid,
                    &current_auth,
                    &current_enc,
                    current_signal,
                    current_channel,
                );
                current_bssid = val.to_ascii_uppercase();
                current_signal = 0;
                current_channel = 1;
            } else if key.starts_with("signal") || key.starts_with("sinal") {
                current_signal = val.trim_end_matches('%').trim().parse().unwrap_or(0);
            } else if key.starts_with("channel") || key.starts_with("canal") {
                current_channel = val.parse().unwrap_or(1);
            }
        }
    }

    flush_bssid(
        &mut networks,
        &current_ssid,
        &current_bssid,
        &current_auth,
        &current_enc,
        current_signal,
        current_channel,
    );
    networks
}

/// Parses `nmcli -t -f SSID,BSSID,CHAN,SIGNAL,SECURITY dev wifi list` output on Linux.
pub fn parse_nmcli_output(raw: &str) -> Vec<WifiNetwork> {
    let mut networks = Vec::new();
    for line in raw.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        // nmcli escapes ':' inside BSSID as '\:'
        let normalized = trimmed.replace("\\:", "#");
        let parts: Vec<&str> = normalized.split(':').collect();
        if parts.len() < 5 {
            continue;
        }
        let ssid = parts[0].replace('#', ":");
        let bssid = parts[1].replace('#', ":").to_ascii_uppercase();
        let ch: u16 = parts[2].parse().unwrap_or(1);
        let sig: u8 = parts[3].parse().unwrap_or(0);
        let sec = parts[4..].join(":");
        let enc = if sec.is_empty() || sec == "--" {
            "Open".to_string()
        } else if sec.contains("WEP") {
            "WEP".to_string()
        } else if sec.contains("WPA3") {
            "WPA3-SAE".to_string()
        } else if sec.contains("TKIP") {
            "WPA-TKIP".to_string()
        } else {
            "WPA2-AES".to_string()
        };
        let lower_ssid = ssid.to_ascii_lowercase();
        networks.push(WifiNetwork {
            ssid: if ssid.is_empty() { "<Oculto>".to_string() } else { ssid },
            bssid,
            channel: ch,
            band: channel_to_band(ch),
            channel_width_mhz: 20,
            signal_pct: sig,
            encryption: enc,
            wps_enabled: false,
            default_ssid: is_default_ssid(&parts[0]),
            client_isolation: false,
            is_guest_network: lower_ssid.contains("guest") || lower_ssid.contains("visit"),
            connected_clients: None,
        });
    }
    networks
}

/// Parses `airport -s` output on macOS.
pub fn parse_airport_output(raw: &str) -> Vec<WifiNetwork> {
    let mut networks = Vec::new();
    for (idx, line) in raw.lines().enumerate() {
        if idx == 0 && line.contains("BSSID") {
            continue;
        }
        let tokens: Vec<&str> = line.split_whitespace().collect();
        if tokens.len() < 7 {
            continue;
        }
        let bssid_pos = tokens.iter().position(|t| t.len() == 17 && t.matches(':').count() == 5);
        if let Some(pos) = bssid_pos {
            let ssid = tokens[..pos].join(" ");
            let bssid = tokens[pos].to_ascii_uppercase();
            let rssi: i32 = tokens.get(pos + 1).and_then(|s| s.parse().ok()).unwrap_or(-70);
            let signal_pct = ((rssi + 100) * 2).clamp(0, 100) as u8;
            let ch_raw = tokens.get(pos + 2).copied().unwrap_or("1");
            let ch: u16 = ch_raw.split(',').next().and_then(|s| s.parse().ok()).unwrap_or(1);
            let sec = tokens[pos + 5..].join(" ");
            let enc = if sec.contains("NONE") {
                "Open".to_string()
            } else if sec.contains("WEP") {
                "WEP".to_string()
            } else if sec.contains("WPA3") {
                "WPA3-SAE".to_string()
            } else {
                "WPA2-AES".to_string()
            };
            let lower_ssid = ssid.to_ascii_lowercase();
            networks.push(WifiNetwork {
                ssid: ssid.clone(),
                bssid,
                channel: ch,
                band: channel_to_band(ch),
                channel_width_mhz: if ch_raw.contains(",1") || ch_raw.contains(",-1") { 40 } else { 20 },
                signal_pct,
                encryption: enc,
                wps_enabled: false,
                default_ssid: is_default_ssid(&ssid),
                client_isolation: false,
                is_guest_network: lower_ssid.contains("guest") || lower_ssid.contains("visit"),
                connected_clients: None,
            });
        }
    }
    networks
}

pub fn summarize_wifi(platform: &str, networks: Vec<WifiNetwork>) -> WifiScanData {
    let weak_encryption_count = networks.iter().filter(|n| is_weak_encryption(&n.encryption)).count();
    let wps_enabled_count = networks.iter().filter(|n| n.wps_enabled).count();
    let default_ssid_count = networks.iter().filter(|n| n.default_ssid).count();
    let overlapping_channels_24ghz = networks
        .iter()
        .any(|n| n.band == "2.4GHz" && !matches!(n.channel, 1 | 6 | 11));
    let wide_channel_24ghz = networks
        .iter()
        .any(|n| n.band == "2.4GHz" && n.channel_width_mhz >= 40);
    let client_isolation_enabled = networks
        .iter()
        .filter(|n| n.is_guest_network)
        .all(|n| n.client_isolation)
        && networks.iter().any(|n| n.is_guest_network);
    let guest_network_present = networks.iter().any(|n| n.is_guest_network);

    WifiScanData {
        platform: platform.to_string(),
        networks,
        weak_encryption_count,
        wps_enabled_count,
        default_ssid_count,
        overlapping_channels_24ghz,
        wide_channel_24ghz,
        client_isolation_enabled,
        guest_network_present,
    }
}

pub async fn run_wifi_scan(mock: bool, mock_profile: &str) -> Result<WifiScanData> {
    if mock {
        return Ok(mock_wifi_data(mock_profile));
    }

    if cfg!(target_os = "windows") {
        let out = Command::new("netsh")
            .args(["wlan", "show", "networks", "mode=bssid"])
            .output()
            .await;
        let nets = match out {
            Ok(o) => parse_netsh_output(&String::from_utf8_lossy(&o.stdout)),
            Err(_) => vec![],
        };
        Ok(summarize_wifi("windows-netsh", nets))
    } else if cfg!(target_os = "macos") {
        let out = Command::new("/System/Library/PrivateFrameworks/Apple80211.framework/Versions/Current/Resources/airport")
            .arg("-s")
            .output()
            .await;
        let nets = match out {
            Ok(o) => parse_airport_output(&String::from_utf8_lossy(&o.stdout)),
            Err(_) => vec![],
        };
        Ok(summarize_wifi("macos-airport", nets))
    } else {
        let out = Command::new("nmcli")
            .args(["-t", "-f", "SSID,BSSID,CHAN,SIGNAL,SECURITY", "dev", "wifi", "list"])
            .output()
            .await;
        let nets = match out {
            Ok(o) => parse_nmcli_output(&String::from_utf8_lossy(&o.stdout)),
            Err(_) => vec![],
        };
        Ok(summarize_wifi("linux-nmcli", nets))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_windows_netsh_sample() {
        let sample = r#"
SSID 1 : MikroTik-2201
    Network type            : Infrastructure
    Authentication          : WPA2-Personal
    Encryption              : CCMP
    BSSID 1                 : dc:2c:6e:11:22:10
         Signal             : 90%
         Channel            : 3
"#;
        let nets = parse_netsh_output(sample);
        assert_eq!(nets.len(), 1);
        assert_eq!(nets[0].ssid, "MikroTik-2201");
        assert!(nets[0].default_ssid);
        assert_eq!(nets[0].channel, 3);
        let summary = summarize_wifi("windows-netsh", nets);
        assert!(summary.overlapping_channels_24ghz);
    }

    #[test]
    fn parses_linux_nmcli_sample() {
        let sample = "Corp-5G:DC\\:2C\\:6E\\:11\\:22\\:10:36:88:WPA2\nGuest-WiFi:DC\\:2C\\:6E\\:11\\:22\\:11:6:75:WPA3\n";
        let nets = parse_nmcli_output(sample);
        assert_eq!(nets.len(), 2);
        assert_eq!(nets[0].band, "5GHz");
        assert!(nets[1].is_guest_network);
    }
}
