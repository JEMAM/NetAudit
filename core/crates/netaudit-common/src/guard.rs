use serde::{Deserialize, Serialize};

const DENYLIST_PREFIXES: &[&str] = &[
    "/system reset-configuration",
    "/system shutdown",
    "/system reboot",
    "/user remove",
    "/file remove",
    "/tool fetch",
    "/system script add",
    "/system scheduler add",
    "/ip firewall filter flush",
    "/ip route remove",
    "/interface disable",
];

const ALLOWLIST_PREFIXES: &[&str] = &[
    "/export",
    "/system backup save",
    "/system backup load",
    "/system package update",
    "/system routerboard",
    "/system ntp client",
    "/system logging",
    "/system scheduler print",
    "/system script print",
    "/user disable",
    "/user enable",
    "/user settings set",
    "/ip service set",
    "/ip service disable",
    "/ip service enable",
    "/ip firewall filter add",
    "/ip firewall filter set",
    "/ip firewall filter remove [find comment=\"NetAudit:",
    "/ip firewall filter print",
    "/ip firewall mangle add",
    "/ip firewall mangle remove [find comment=\"NetAudit:",
    "/ip firewall nat print",
    "/ip dns set",
    "/ip upnp set",
    "/ip neighbor discovery-settings set",
    "/ip proxy set",
    "/ip socks set",
    "/ip dhcp-server set",
    "/tool mac-server",
    "/tool bandwidth-server set",
    "/snmp set",
    "/interface bridge print",
    "/interface bridge set",
    "/interface bridge port set",
    "/interface wireless set",
    "/interface wireless security-profiles print",
    "/queue type add",
    "/queue type remove",
    "/queue simple",
];

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommandCheck {
    pub command: String,
    pub allowed: bool,
    pub reason: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CommandValidationResult {
    pub all_allowed: bool,
    pub checks: Vec<CommandCheck>,
}

pub fn validate_routeros_commands(commands: &[String]) -> CommandValidationResult {
    let mut checks = Vec::with_capacity(commands.len());
    let mut all_allowed = true;

    for raw in commands {
        let cmd = raw.trim();
        if cmd.is_empty() {
            continue;
        }
        let lower = cmd.to_ascii_lowercase();

        if lower.contains(';') || lower.contains("&&") || lower.contains("||") || lower.contains('`') {
            all_allowed = false;
            checks.push(CommandCheck {
                command: cmd.to_string(),
                allowed: false,
                reason: "Encadeamento de comandos ou metacaracteres proibidos".to_string(),
            });
            continue;
        }

        if let Some(denied) = DENYLIST_PREFIXES.iter().find(|p| lower.starts_with(*p)) {
            all_allowed = false;
            checks.push(CommandCheck {
                command: cmd.to_string(),
                allowed: false,
                reason: format!("Comando explicitamente bloqueado pela política de segurança: {}", denied),
            });
            continue;
        }

        let is_allowed = ALLOWLIST_PREFIXES
            .iter()
            .any(|p| lower.starts_with(&p.to_ascii_lowercase()));
        if is_allowed {
            checks.push(CommandCheck {
                command: cmd.to_string(),
                allowed: true,
                reason: "Aprovado pela allowlist de hardening RouterOS".to_string(),
            });
        } else {
            all_allowed = false;
            checks.push(CommandCheck {
                command: cmd.to_string(),
                allowed: false,
                reason: "Comando fora da allowlist permitida".to_string(),
            });
        }
    }

    CommandValidationResult { all_allowed, checks }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn blocks_dangerous_and_allows_hardening_commands() {
        let cmds = vec![
            "/ip service disable telnet".to_string(),
            "/system reset-configuration".to_string(),
            "/user remove admin".to_string(),
            "/ip upnp set enabled=no".to_string(),
        ];
        let res = validate_routeros_commands(&cmds);
        assert!(!res.all_allowed);
        assert!(res.checks[0].allowed);
        assert!(!res.checks[1].allowed);
        assert!(!res.checks[2].allowed);
        assert!(res.checks[3].allowed);
    }
}
