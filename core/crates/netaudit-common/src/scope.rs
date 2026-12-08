use ipnet::IpNet;
use std::net::IpAddr;
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ScopeError {
    #[error("Escopo permitido vazio: informe ao menos uma sub-rede ou IP privado autorizado")]
    EmptyScope,
    #[error("CIDR ou IP inválido no escopo '{0}': {1}")]
    InvalidEntry(String, String),
    #[error("Alvo '{0}' fora do escopo autorizado")]
    OutOfScope(String),
    #[error("IP '{0}' inválido")]
    InvalidTargetIp(String),
}

#[derive(Debug, Clone)]
pub struct ScopeValidator {
    allowed: Vec<IpNet>,
}

impl ScopeValidator {
    pub fn new(entries: &[String]) -> Result<Self, ScopeError> {
        if entries.is_empty() {
            return Err(ScopeError::EmptyScope);
        }
        let mut allowed = Vec::with_capacity(entries.len());
        for raw in entries {
            let trimmed = raw.trim();
            if trimmed.is_empty() {
                continue;
            }
            let net: IpNet = if trimmed.contains('/') {
                trimmed
                    .parse()
                    .map_err(|e: ipnet::AddrParseError| ScopeError::InvalidEntry(trimmed.to_string(), e.to_string()))?
            } else {
                let ip: IpAddr = trimmed
                    .parse()
                    .map_err(|e: std::net::AddrParseError| ScopeError::InvalidEntry(trimmed.to_string(), e.to_string()))?;
                IpNet::from(ip)
            };
            allowed.push(net);
        }
        if allowed.is_empty() {
            return Err(ScopeError::EmptyScope);
        }
        Ok(Self { allowed })
    }

    pub fn allowed_cidrs(&self) -> &[IpNet] {
        &self.allowed
    }

    pub fn validate_ip(&self, ip_str: &str) -> Result<IpAddr, ScopeError> {
        let ip: IpAddr = ip_str
            .trim()
            .parse()
            .map_err(|_| ScopeError::InvalidTargetIp(ip_str.to_string()))?;
        if self.allowed.iter().any(|net| net.contains(&ip)) {
            Ok(ip)
        } else {
            Err(ScopeError::OutOfScope(ip_str.to_string()))
        }
    }

    pub fn validate_net(&self, cidr_str: &str) -> Result<IpNet, ScopeError> {
        let net: IpNet = cidr_str
            .trim()
            .parse()
            .map_err(|_| ScopeError::InvalidTargetIp(cidr_str.to_string()))?;
        if self
            .allowed
            .iter()
            .any(|allowed| allowed.contains(&net.network()) && allowed.contains(&net.broadcast()))
        {
            Ok(net)
        } else {
            Err(ScopeError::OutOfScope(cidr_str.to_string()))
        }
    }

    pub fn expand_hosts(&self, max_hosts: usize) -> Vec<IpAddr> {
        let mut ips = Vec::new();
        for net in &self.allowed {
            match net {
                IpNet::V4(v4) => {
                    if v4.prefix_len() == 32 {
                        ips.push(IpAddr::V4(v4.addr()));
                    } else {
                        for host in v4.hosts() {
                            ips.push(IpAddr::V4(host));
                            if ips.len() >= max_hosts {
                                return ips;
                            }
                        }
                    }
                }
                IpNet::V6(v6) => {
                    if v6.prefix_len() == 128 {
                        ips.push(IpAddr::V6(v6.addr()));
                    }
                }
            }
            if ips.len() >= max_hosts {
                break;
            }
        }
        ips
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn allows_target_inside_scope_and_blocks_outside() {
        let validator = ScopeValidator::new(&["192.168.88.0/24".to_string()]).unwrap();
        assert!(validator.validate_ip("192.168.88.1").is_ok());
        assert!(validator.validate_ip("192.168.88.42").is_ok());
        assert!(validator.validate_ip("192.168.1.1").is_err());
        assert!(validator.validate_ip("8.8.8.8").is_err());
    }

    #[test]
    fn expands_hosts_with_cap() {
        let validator = ScopeValidator::new(&["10.0.0.0/24".to_string()]).unwrap();
        let hosts = validator.expand_hosts(32);
        assert_eq!(hosts.len(), 32);
        assert_eq!(hosts[0].to_string(), "10.0.0.1");
    }
}
