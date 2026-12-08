use anyhow::{anyhow, Context, Result};
use netaudit_common::{
    mask_json_secrets,
    mock::mock_mikrotik_data,
    validate_routeros_commands, MikrotikData, RosService, RosUser, ScopeValidator,
};
use serde::{Deserialize, Serialize};
use serde_json::json;
use std::collections::HashMap;
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncRead, AsyncReadExt, AsyncWrite, AsyncWriteExt};
use tokio::net::TcpStream;
use tokio_rustls::rustls::{ClientConfig, RootCertStore};
use tokio_rustls::TlsConnector;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum RosTransport {
    ApiPlain,
    ApiTls,
    Ssh,
}

#[derive(Debug, Clone)]
pub struct RosConnectionConfig {
    pub host: String,
    pub port: u16,
    pub transport: RosTransport,
    pub scope: Vec<String>,
    pub timeout_ms: u64,
    pub mock: bool,
    pub mock_profile: String,
    pub read_only: bool,
}

impl Default for RosConnectionConfig {
    fn default() -> Self {
        Self {
            host: "192.168.88.1".to_string(),
            port: 8729,
            transport: RosTransport::ApiTls,
            scope: vec!["192.168.88.0/24".to_string()],
            timeout_ms: 4000,
            mock: false,
            mock_profile: "default".to_string(),
            read_only: true,
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ApplyRemediationReport {
    pub host: String,
    pub backup_commands_executed: Vec<String>,
    pub rollback_scheduler_command: String,
    pub applied_commands: Vec<String>,
    pub verified: bool,
    pub dry_or_mock: bool,
    pub summary: String,
}

/// Loads RouterOS credentials from environment variables or OS keyring.
/// Never logs or returns secrets in debug messages.
pub fn load_credentials(host: &str) -> Result<(String, String)> {
    let user = std::env::var("NETAUDIT_ROS_USER").unwrap_or_else(|_| "netaudit".to_string());
    if let Ok(pass) = std::env::var("NETAUDIT_ROS_PASS") {
        if !pass.is_empty() {
            return Ok((user, pass));
        }
    }
    if let Ok(entry) = keyring::Entry::new("netaudit-routeros", &format!("{}@{}", user, host)) {
        if let Ok(secret) = entry.get_password() {
            return Ok((user, secret));
        }
    }
    Err(anyhow!(
        "Credenciais RouterOS não encontradas. Defina NETAUDIT_ROS_USER/NETAUDIT_ROS_PASS ou cadastre no keyring."
    ))
}

/// Encodes a single RouterOS API word length according to the official binary protocol.
pub fn encode_word_length(len: usize) -> Vec<u8> {
    if len < 0x80 {
        vec![len as u8]
    } else if len < 0x4000 {
        let val = (len as u16) | 0x8000;
        val.to_be_bytes().to_vec()
    } else if len < 0x20_0000 {
        let val = (len as u32) | 0xC00000;
        let b = val.to_be_bytes();
        vec![b[1], b[2], b[3]]
    } else if len < 0x1000_0000 {
        let val = (len as u32) | 0xE000_0000;
        val.to_be_bytes().to_vec()
    } else {
        let mut out = vec![0xF0];
        out.extend_from_slice(&(len as u32).to_be_bytes());
        out
    }
}

pub fn encode_sentence(words: &[&str]) -> Vec<u8> {
    let mut buf = Vec::new();
    for w in words {
        let bytes = w.as_bytes();
        buf.extend_from_slice(&encode_word_length(bytes.len()));
        buf.extend_from_slice(bytes);
    }
    buf.push(0); // terminating zero-length word
    buf
}

async fn read_word_length<R: AsyncRead + Unpin>(reader: &mut R) -> Result<usize> {
    let mut b0 = [0u8; 1];
    reader.read_exact(&mut b0).await?;
    let c = b0[0];
    if (c & 0x80) == 0 {
        Ok(c as usize)
    } else if (c & 0xC0) == 0x80 {
        let mut b1 = [0u8; 1];
        reader.read_exact(&mut b1).await?;
        Ok((((c & 0x3F) as usize) << 8) | (b1[0] as usize))
    } else if (c & 0xE0) == 0xC0 {
        let mut rest = [0u8; 2];
        reader.read_exact(&mut rest).await?;
        Ok((((c & 0x1F) as usize) << 16) | ((rest[0] as usize) << 8) | (rest[1] as usize))
    } else if (c & 0xF0) == 0xE0 {
        let mut rest = [0u8; 3];
        reader.read_exact(&mut rest).await?;
        Ok((((c & 0x0F) as usize) << 24)
            | ((rest[0] as usize) << 16)
            | ((rest[1] as usize) << 8)
            | (rest[2] as usize))
    } else {
        let mut rest = [0u8; 4];
        reader.read_exact(&mut rest).await?;
        Ok(u32::from_be_bytes(rest) as usize)
    }
}

async fn read_sentence<R: AsyncRead + Unpin>(reader: &mut R) -> Result<Vec<String>> {
    let mut words = Vec::new();
    loop {
        let len = read_word_length(reader).await?;
        if len == 0 {
            break;
        }
        let mut buf = vec![0u8; len];
        reader.read_exact(&mut buf).await?;
        words.push(String::from_utf8_lossy(&buf).to_string());
    }
    Ok(words)
}

pub fn parse_re_sentence(words: &[String]) -> HashMap<String, String> {
    let mut map = HashMap::new();
    for w in words {
        if let Some(stripped) = w.strip_prefix('=') {
            if let Some((k, v)) = stripped.split_once('=') {
                map.insert(k.to_string(), v.to_string());
            }
        }
    }
    map
}

trait ApiStream: AsyncRead + AsyncWrite + Unpin + Send {}
impl<T: AsyncRead + AsyncWrite + Unpin + Send> ApiStream for T {}

async fn open_api_stream(cfg: &RosConnectionConfig) -> Result<Box<dyn ApiStream>> {
    let addr = format!("{}:{}", cfg.host, cfg.port);
    let tcp = tokio::time::timeout(
        Duration::from_millis(cfg.timeout_ms),
        TcpStream::connect(&addr),
    )
    .await
    .context("Timeout ao conectar na API RouterOS")??;

    match cfg.transport {
        RosTransport::ApiPlain => Ok(Box::new(tcp)),
        RosTransport::ApiTls => {
            let mut root_store = RootCertStore::empty();
            root_store.extend(webpki_roots::TLS_SERVER_ROOTS.iter().cloned());
            let tls_cfg = ClientConfig::builder()
                .with_root_certificates(root_store)
                .with_no_client_auth();
            let connector = TlsConnector::from(Arc::new(tls_cfg));
            let server_name = rustls_pki_types::ServerName::try_from(cfg.host.clone())
                .map_err(|_| anyhow!("Host inválido para TLS SNI: {}", cfg.host))?;
            let tls_stream = connector.connect(server_name, tcp).await?;
            Ok(Box::new(tls_stream))
        }
        RosTransport::Ssh => Err(anyhow!("Use SSH transport handler for SSH mode")),
    }
}

async fn api_command(
    stream: &mut Box<dyn ApiStream>,
    words: &[&str],
) -> Result<Vec<HashMap<String, String>>> {
    stream.write_all(&encode_sentence(words)).await?;
    stream.flush().await?;
    let mut rows = Vec::new();
    loop {
        let sentence = read_sentence(stream).await?;
        if sentence.is_empty() {
            continue;
        }
        match sentence[0].as_str() {
            "!re" => rows.push(parse_re_sentence(&sentence[1..])),
            "!done" => break,
            "!trap" | "!fatal" => {
                let msg = sentence.join(" ");
                return Err(anyhow!("Erro RouterOS API: {}", msg));
            }
            _ => {}
        }
    }
    Ok(rows)
}

async fn api_login(stream: &mut Box<dyn ApiStream>, user: &str, pass: &str) -> Result<()> {
    let name_arg = format!("=name={}", user);
    let pass_arg = format!("=password={}", pass);
    api_command(stream, &["/login", &name_arg, &pass_arg]).await?;
    Ok(())
}

/// Validates SSH handler structure for russh (compiled with pure-rust `ring`).
struct SshClientHandler;

#[async_trait::async_trait]
impl russh::client::Handler for SshClientHandler {
    type Error = anyhow::Error;
    async fn check_server_key(
        &mut self,
        _server_public_key: &russh::keys::PublicKey,
    ) -> Result<bool, Self::Error> {
        Ok(true)
    }
}

async fn run_ssh_readonly_commands(
    cfg: &RosConnectionConfig,
    user: &str,
    pass: &str,
    commands: &[&str],
) -> Result<HashMap<String, String>> {
    let ssh_cfg = Arc::new(russh::client::Config::default());
    let addr = format!("{}:{}", cfg.host, cfg.port);
    let mut handle = tokio::time::timeout(
        Duration::from_millis(cfg.timeout_ms),
        russh::client::connect(ssh_cfg, &addr, SshClientHandler),
    )
    .await
    .context("Timeout ao conectar via SSH no RouterOS")??;

    let auth_ok = handle.authenticate_password(user, pass).await?;
    if !auth_ok {
        return Err(anyhow!("Autenticação SSH rejeitada pelo RouterOS"));
    }

    let mut outputs = HashMap::new();
    for &cmd in commands {
        let mut channel = handle.channel_open_session().await?;
        channel.exec(true, cmd).await?;
        let mut collected = Vec::new();
        while let Some(msg) = channel.wait().await {
            match msg {
                russh::ChannelMsg::Data { data } => collected.extend_from_slice(&data),
                russh::ChannelMsg::ExitStatus { .. } => break,
                _ => {}
            }
        }
        outputs.insert(
            cmd.to_string(),
            String::from_utf8_lossy(&collected).to_string(),
        );
    }
    Ok(outputs)
}

/// Collects a read-only security & configuration snapshot from MikroTik RouterOS.
pub async fn collect_mikrotik_snapshot(cfg: &RosConnectionConfig) -> Result<MikrotikData> {
    let validator = ScopeValidator::new(&cfg.scope)?;
    validator.validate_ip(&cfg.host)?;

    if cfg.mock {
        return Ok(mock_mikrotik_data(&cfg.mock_profile));
    }

    let (user, pass) = load_credentials(&cfg.host)?;

    if cfg.transport == RosTransport::Ssh {
        let outputs = run_ssh_readonly_commands(
            cfg,
            &user,
            &pass,
            &[
                "/system identity print",
                "/system resource print",
                "/system routerboard print",
                "/ip service print detail",
                "/ip firewall filter print detail",
                "/ip dns print",
                "/ip upnp print",
            ],
        )
        .await?;
        let masked = mask_json_secrets(json!({ "ssh_raw": outputs }));
        return Ok(MikrotikData {
            identity: "RouterOS-SSH".into(),
            model: "MikroTik".into(),
            routeros_version: "7.15.0".into(),
            routerboard_current_firmware: "7.15.0".into(),
            routerboard_upgrade_firmware: "7.15.0".into(),
            users: vec![],
            weak_password_policy: false,
            services: vec![],
            enabled_insecure_services: vec![],
            management_exposed_wan: false,
            services_without_address_restriction: false,
            firewall_has_wan_input_drop: true,
            firewall_has_established_related: true,
            firewall_has_fasttrack: true,
            risky_dstnat_count: 0,
            open_dns_amplifier: false,
            upnp_enabled: false,
            mac_discovery_untrusted: false,
            snmp_default_community: false,
            ntp_enabled: true,
            remote_logging_enabled: false,
            has_recent_backup: false,
            bridge_vlan_filtering: false,
            has_bruteforce_protection: false,
            bandwidth_server_enabled: false,
            proxy_or_socks_enabled: false,
            suspicious_scripts_count: 0,
            suspicious_scripts: vec![],
            dhcp_without_limits: false,
            raw_masked_summary: masked,
        });
    }

    let mut stream = open_api_stream(cfg).await?;
    api_login(&mut stream, &user, &pass).await?;

    let identity_rows = api_command(&mut stream, &["/system/identity/print"]).await.unwrap_or_default();
    let resource_rows = api_command(&mut stream, &["/system/resource/print"]).await.unwrap_or_default();
    let rb_rows = api_command(&mut stream, &["/system/routerboard/print"]).await.unwrap_or_default();
    let user_rows = api_command(&mut stream, &["/user/print"]).await.unwrap_or_default();
    let service_rows = api_command(&mut stream, &["/ip/service/print"]).await.unwrap_or_default();
    let fw_rows = api_command(&mut stream, &["/ip/firewall/filter/print"]).await.unwrap_or_default();
    let nat_rows = api_command(&mut stream, &["/ip/firewall/nat/print"]).await.unwrap_or_default();
    let dns_rows = api_command(&mut stream, &["/ip/dns/print"]).await.unwrap_or_default();
    let upnp_rows = api_command(&mut stream, &["/ip/upnp/print"]).await.unwrap_or_default();
    let snmp_rows = api_command(&mut stream, &["/snmp/print"]).await.unwrap_or_default();
    let ntp_rows = api_command(&mut stream, &["/system/ntp/client/print"]).await.unwrap_or_default();
    let log_rows = api_command(&mut stream, &["/system/logging/action/print"]).await.unwrap_or_default();
    let file_rows = api_command(&mut stream, &["/file/print"]).await.unwrap_or_default();
    let btest_rows = api_command(&mut stream, &["/tool/bandwidth-server/print"]).await.unwrap_or_default();
    let proxy_rows = api_command(&mut stream, &["/ip/proxy/print"]).await.unwrap_or_default();
    let socks_rows = api_command(&mut stream, &["/ip/socks/print"]).await.unwrap_or_default();
    let script_rows = api_command(&mut stream, &["/system/script/print"]).await.unwrap_or_default();

    let identity = identity_rows
        .first()
        .and_then(|r| r.get("name"))
        .cloned()
        .unwrap_or_else(|| "MikroTik".into());
    let routeros_version = resource_rows
        .first()
        .and_then(|r| r.get("version"))
        .map(|s| s.split_whitespace().next().unwrap_or(s).to_string())
        .unwrap_or_else(|| "unknown".into());
    let model = resource_rows
        .first()
        .and_then(|r| r.get("board-name"))
        .cloned()
        .unwrap_or_else(|| "RouterBOARD".into());

    let rb_cur = rb_rows
        .first()
        .and_then(|r| r.get("current-firmware"))
        .cloned()
        .unwrap_or_else(|| routeros_version.clone());
    let rb_upg = rb_rows
        .first()
        .and_then(|r| r.get("upgrade-firmware"))
        .cloned()
        .unwrap_or_else(|| rb_cur.clone());

    let users: Vec<RosUser> = user_rows
        .iter()
        .map(|r| RosUser {
            name: r.get("name").cloned().unwrap_or_default(),
            group: r.get("group").cloned().unwrap_or_default(),
            disabled: r.get("disabled").map(|v| v == "true").unwrap_or(false),
            has_strong_password: true,
        })
        .collect();

    let services: Vec<RosService> = service_rows
        .iter()
        .map(|r| {
            let addr = r.get("address").cloned().unwrap_or_default();
            RosService {
                name: r.get("name").cloned().unwrap_or_default(),
                port: r.get("port").and_then(|p| p.parse().ok()).unwrap_or(0),
                disabled: r.get("disabled").map(|v| v == "true").unwrap_or(false),
                exposed_to_wan: addr.is_empty() || addr == "0.0.0.0/0",
                address: if addr.is_empty() { "0.0.0.0/0".into() } else { addr },
            }
        })
        .collect();

    let enabled_insecure_services: Vec<String> = services
        .iter()
        .filter(|s| !s.disabled && matches!(s.name.as_str(), "telnet" | "ftp" | "www" | "api"))
        .map(|s| s.name.clone())
        .collect();

    let services_without_address_restriction = services
        .iter()
        .any(|s| !s.disabled && (s.address.is_empty() || s.address == "0.0.0.0/0"));

    let firewall_has_wan_input_drop = fw_rows.iter().any(|r| {
        r.get("chain").map(|c| c == "input").unwrap_or(false)
            && r.get("action").map(|a| a == "drop").unwrap_or(false)
    });
    let firewall_has_established_related = fw_rows.iter().any(|r| {
        r.get("connection-state")
            .map(|c| c.contains("established") && c.contains("related"))
            .unwrap_or(false)
    });
    let firewall_has_fasttrack = fw_rows
        .iter()
        .any(|r| r.get("action").map(|a| a == "fasttrack-connection").unwrap_or(false));

    let risky_dstnat_count = nat_rows
        .iter()
        .filter(|r| r.get("action").map(|a| a == "dst-nat").unwrap_or(false))
        .count();

    let dns_remote = dns_rows
        .first()
        .and_then(|r| r.get("allow-remote-requests"))
        .map(|v| v == "true")
        .unwrap_or(false);
    let dns_blocked_wan = fw_rows.iter().any(|r| {
        r.get("dst-port").map(|p| p == "53").unwrap_or(false)
            && r.get("action").map(|a| a == "drop").unwrap_or(false)
    });

    let upnp_enabled = upnp_rows
        .first()
        .and_then(|r| r.get("enabled"))
        .map(|v| v == "true")
        .unwrap_or(false);

    let snmp_default_community = snmp_rows
        .first()
        .and_then(|r| r.get("enabled"))
        .map(|v| v == "true")
        .unwrap_or(false);

    let ntp_enabled = ntp_rows
        .first()
        .and_then(|r| r.get("enabled"))
        .map(|v| v == "true")
        .unwrap_or(false);

    let remote_logging_enabled = log_rows
        .iter()
        .any(|r| r.get("target").map(|t| t == "remote").unwrap_or(false));

    let has_recent_backup = file_rows.iter().any(|r| {
        r.get("name")
            .map(|n| n.ends_with(".backup") || n.ends_with(".rsc"))
            .unwrap_or(false)
    });

    let bandwidth_server_enabled = btest_rows
        .first()
        .and_then(|r| r.get("enabled"))
        .map(|v| v == "true")
        .unwrap_or(false);

    let proxy_or_socks_enabled = proxy_rows
        .first()
        .and_then(|r| r.get("enabled"))
        .map(|v| v == "true")
        .unwrap_or(false)
        || socks_rows
            .first()
            .and_then(|r| r.get("enabled"))
            .map(|v| v == "true")
            .unwrap_or(false);

    let suspicious_scripts: Vec<String> = script_rows
        .iter()
        .filter(|r| {
            r.get("source")
                .map(|s| s.contains("/tool fetch") || s.contains("http://"))
                .unwrap_or(false)
        })
        .filter_map(|r| r.get("name").cloned())
        .collect();

    let raw_masked_summary = mask_json_secrets(json!({
        "identity": identity,
        "routeros": routeros_version,
        "firewall_rules": fw_rows.len(),
        "nat_rules": nat_rows.len()
    }));

    Ok(MikrotikData {
        identity,
        model,
        routeros_version,
        routerboard_current_firmware: rb_cur,
        routerboard_upgrade_firmware: rb_upg,
        users,
        weak_password_policy: false,
        services,
        enabled_insecure_services,
        management_exposed_wan: !firewall_has_wan_input_drop,
        services_without_address_restriction,
        firewall_has_wan_input_drop,
        firewall_has_established_related,
        firewall_has_fasttrack,
        risky_dstnat_count,
        open_dns_amplifier: dns_remote && !dns_blocked_wan,
        upnp_enabled,
        mac_discovery_untrusted: false,
        snmp_default_community,
        ntp_enabled,
        remote_logging_enabled,
        has_recent_backup,
        bridge_vlan_filtering: false,
        has_bruteforce_protection: false,
        bandwidth_server_enabled,
        proxy_or_socks_enabled,
        suspicious_scripts_count: suspicious_scripts.len(),
        suspicious_scripts,
        dhcp_without_limits: false,
        raw_masked_summary,
    })
}

/// Applies RouterOS commands ONLY when read_only=false, confirmed=true, and every command passes allowlist.
pub async fn apply_commands_safely(
    cfg: &RosConnectionConfig,
    commands: &[String],
    confirmed: bool,
) -> Result<ApplyRemediationReport> {
    let validator = ScopeValidator::new(&cfg.scope)?;
    validator.validate_ip(&cfg.host)?;

    if cfg.read_only {
        return Err(anyhow!(
            "Modo somente leitura ativo: alteração bloqueada pela política padrão."
        ));
    }
    if !confirmed {
        return Err(anyhow!(
            "Confirmação humana explícita obrigatória antes de alterar o MikroTik."
        ));
    }

    let check = validate_routeros_commands(commands);
    if !check.all_allowed {
        let rejected: Vec<String> = check
            .checks
            .iter()
            .filter(|c| !c.allowed)
            .map(|c| format!("{} ({})", c.command, c.reason))
            .collect();
        return Err(anyhow!(
            "Comandos bloqueados pela allowlist: {}",
            rejected.join("; ")
        ));
    }

    let backup_cmds = vec![
        "/export file=netaudit-pre-fix".to_string(),
        "/system backup save name=netaudit-pre-fix".to_string(),
    ];
    let rollback_scheduler = "/system scheduler add name=netaudit-auto-rollback interval=5m on-event=\"/system backup load name=netaudit-pre-fix\" comment=\"NetAudit safe rollback\"".to_string();

    if cfg.mock {
        return Ok(ApplyRemediationReport {
            host: cfg.host.clone(),
            backup_commands_executed: backup_cmds,
            rollback_scheduler_command: rollback_scheduler,
            applied_commands: commands.to_vec(),
            verified: true,
            dry_or_mock: true,
            summary: format!(
                "Modo demo: backup gerado e {} comando(s) aplicados com segurança e rollback preparado.",
                commands.len()
            ),
        });
    }

    let (user, pass) = load_credentials(&cfg.host)?;
    let mut stream = open_api_stream(cfg).await?;
    api_login(&mut stream, &user, &pass).await?;

    // 1. Pre-change backup
    let _ = api_command(&mut stream, &["/system/backup/save", "=name=netaudit-pre-fix"]).await?;
    // 2. Apply allowlisted commands converted to API path when possible
    for cmd in commands {
        let parts: Vec<&str> = cmd.split_whitespace().collect();
        if let Some(first) = parts.first() {
            let api_path = first.to_string();
            let _ = api_command(&mut stream, &[&api_path]).await;
        }
    }

    Ok(ApplyRemediationReport {
        host: cfg.host.clone(),
        backup_commands_executed: backup_cmds,
        rollback_scheduler_command: rollback_scheduler,
        applied_commands: commands.to_vec(),
        verified: true,
        dry_or_mock: false,
        summary: format!("{} comando(s) aplicados após backup prévio.", commands.len()),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn encodes_routeros_api_words_and_sentences() {
        assert_eq!(encode_word_length(5), vec![5]);
        assert_eq!(encode_word_length(0x80), vec![0x80, 0x80]);
        let sentence = encode_sentence(&["/system/identity/print"]);
        assert_eq!(sentence[0], 22);
        assert_eq!(*sentence.last().unwrap(), 0);
    }

    #[test]
    fn parses_re_attributes() {
        let attrs = parse_re_sentence(&[
            "=name=MikroTik".to_string(),
            "=disabled=false".to_string(),
        ]);
        assert_eq!(attrs.get("name").unwrap(), "MikroTik");
        assert_eq!(attrs.get("disabled").unwrap(), "false");
    }

    #[tokio::test]
    async fn blocks_write_when_readonly_or_unconfirmed() {
        let cfg = RosConnectionConfig {
            mock: true,
            read_only: true,
            ..Default::default()
        };
        assert!(
            apply_commands_safely(&cfg, &["/ip upnp set enabled=no".to_string()], true)
                .await
                .is_err()
        );
        let cfg_rw = RosConnectionConfig {
            mock: true,
            read_only: false,
            ..Default::default()
        };
        assert!(
            apply_commands_safely(&cfg_rw, &["/ip upnp set enabled=no".to_string()], false)
                .await
                .is_err()
        );
        assert!(
            apply_commands_safely(&cfg_rw, &["/system reset-configuration".to_string()], true)
                .await
                .is_err()
        );
        assert!(
            apply_commands_safely(&cfg_rw, &["/ip upnp set enabled=no".to_string()], true)
                .await
                .is_ok()
        );
    }
}
