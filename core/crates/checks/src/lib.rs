use anyhow::{Context, Result};
use netaudit_common::{mask_secrets, AuditSnapshot, Severity};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::BTreeMap;
use std::fs;
use std::path::Path;

#[derive(Debug, Clone, Deserialize)]
pub struct RuleCondition {
    #[serde(rename = "type")]
    pub cond_type: String,
    pub field: String,
    pub value: Option<Value>,
    pub v6_min: Option<String>,
    pub compare_field: Option<String>,
    pub match_field: Option<String>,
    pub match_value: Option<String>,
    pub extra_field: Option<String>,
    pub extra_value: Option<Value>,
    pub values: Option<Vec<String>>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct RuleDef {
    pub id: String,
    pub category: String,
    pub title: String,
    pub description: String,
    pub severity: Severity,
    pub condition: RuleCondition,
    pub evidence_template: String,
    pub remediation: String,
    #[serde(default)]
    pub routeros_commands: Vec<String>,
    #[serde(default)]
    pub rollback_commands: Vec<String>,
    #[serde(default)]
    pub cve_refs: Vec<String>,
}

#[derive(Debug, Clone, Deserialize)]
struct RulesFile {
    rules: Vec<RuleDef>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CveEntry {
    pub id: String,
    pub product: String,
    pub affected_before_v6: Option<String>,
    pub affected_before_v7: Option<String>,
    pub port: Option<u16>,
    pub cvss: f64,
    pub severity: Severity,
    pub summary: String,
    pub remediation: String,
}

#[derive(Debug, Clone, Deserialize)]
struct CvesFile {
    cves: Vec<CveEntry>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct Finding {
    pub rule_id: String,
    pub category: String,
    pub title: String,
    pub description: String,
    pub severity: Severity,
    pub evidence: String,
    pub remediation: String,
    pub routeros_commands: Vec<String>,
    pub rollback_commands: Vec<String>,
    pub cve_refs: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AuditEvaluation {
    pub score: u8,
    pub total_rules_evaluated: usize,
    pub total_findings: usize,
    pub severity_counts: BTreeMap<String, usize>,
    pub category_counts: BTreeMap<String, usize>,
    pub findings: Vec<Finding>,
    pub matched_cves: Vec<CveEntry>,
}

fn lookup_path<'a>(root: &'a Value, path: &str) -> Option<&'a Value> {
    let mut cur = root;
    for part in path.split('.') {
        cur = cur.get(part)?;
    }
    Some(cur)
}

fn parse_semver_tuple(ver: &str) -> Option<(u64, u64, u64)> {
    let clean = ver.trim().split_whitespace().next()?;
    let mut parts = clean.split('.');
    let major = parts.next()?.parse::<u64>().ok()?;
    let minor = parts.next().unwrap_or("0").parse::<u64>().ok()?;
    let patch_raw = parts.next().unwrap_or("0");
    let patch_digits: String = patch_raw.chars().take_while(|c| c.is_ascii_digit()).collect();
    let patch = patch_digits.parse::<u64>().unwrap_or(0);
    Some((major, minor, patch))
}

fn eval_condition(root: &Value, cond: &RuleCondition) -> Option<String> {
    let val = lookup_path(root, &cond.field)?;
    match cond.cond_type.as_str() {
        "bool_true" => {
            if val.as_bool() == Some(true) {
                Some("true".to_string())
            } else {
                None
            }
        }
        "bool_false" => {
            if val.as_bool() == Some(false) {
                Some("false".to_string())
            } else {
                None
            }
        }
        "count_gt" => {
            let threshold = cond.value.as_ref().and_then(|v| v.as_u64()).unwrap_or(0);
            let actual = val.as_u64().unwrap_or(0);
            if actual > threshold {
                Some(actual.to_string())
            } else {
                None
            }
        }
        "count_lt" => {
            let threshold = cond.value.as_ref().and_then(|v| v.as_u64()).unwrap_or(0);
            let actual = val.as_u64().unwrap_or(0);
            if actual < threshold {
                Some(actual.to_string())
            } else {
                None
            }
        }
        "float_gt" => {
            let threshold = cond.value.as_ref().and_then(|v| v.as_f64()).unwrap_or(0.0);
            let actual = val.as_f64().unwrap_or(0.0);
            if actual > threshold {
                Some(format!("{:.2}", actual))
            } else {
                None
            }
        }
        "field_ne" => {
            let cmp_path = cond.compare_field.as_deref()?;
            let cmp_val = lookup_path(root, cmp_path)?;
            if val != cmp_val {
                Some(format!(
                    "{}|{}",
                    val.as_str().unwrap_or(""),
                    cmp_val.as_str().unwrap_or("")
                ))
            } else {
                None
            }
        }
        "version_lt" => {
            let ver_str = val.as_str()?;
            let cur = parse_semver_tuple(ver_str)?;
            let min_str = if cur.0 == 6 {
                cond.v6_min.as_deref().unwrap_or("6.49.17")
            } else {
                cond.value.as_ref().and_then(|v| v.as_str()).unwrap_or("7.16.0")
            };
            let min_t = parse_semver_tuple(min_str)?;
            if cur < min_t {
                Some(ver_str.to_string())
            } else {
                None
            }
        }
        "list_any_in" => {
            let targets = cond.values.as_ref()?;
            let arr = val.as_array()?;
            let matched: Vec<String> = arr
                .iter()
                .filter_map(|v| v.as_str())
                .filter(|s| targets.iter().any(|t| t == s))
                .map(|s| s.to_string())
                .collect();
            if matched.is_empty() {
                None
            } else {
                Some(matched.join(", "))
            }
        }
        "list_any_match" => {
            let arr = val.as_array()?;
            let mf = cond.match_field.as_deref()?;
            let mv = cond.match_value.as_deref()?;
            for item in arr {
                let matches_main = item.get(mf).and_then(|v| v.as_str()) == Some(mv);
                let matches_extra = match (&cond.extra_field, &cond.extra_value) {
                    (Some(ef), Some(ev)) => item.get(ef) == Some(ev),
                    _ => true,
                };
                if matches_main && matches_extra {
                    return Some(mv.to_string());
                }
            }
            None
        }
        _ => None,
    }
}

pub fn load_rules(rules_dir: &Path) -> Result<(Vec<RuleDef>, Vec<CveEntry>)> {
    let mut rules = Vec::new();
    let mut cves = Vec::new();

    for entry in fs::read_dir(rules_dir)
        .with_context(|| format!("Falha ao ler diretório de regras {:?}", rules_dir))?
    {
        let path = entry?.path();
        if path.extension().and_then(|s| s.to_str()) != Some("yaml") {
            continue;
        }
        let content = fs::read_to_string(&path)?;
        if path.file_name().and_then(|s| s.to_str()) == Some("cves.yaml") {
            let cf: CvesFile = serde_yaml::from_str(&content)?;
            cves.extend(cf.cves);
        } else {
            let rf: RulesFile = serde_yaml::from_str(&content)?;
            rules.extend(rf.rules);
        }
    }
    Ok((rules, cves))
}

pub fn compute_score(findings: &[Finding]) -> u8 {
    let penalty: i32 = findings
        .iter()
        .map(|f| match f.severity {
            Severity::Critical => 12,
            Severity::High => 7,
            Severity::Medium => 3,
            Severity::Low => 1,
            Severity::Info => 0,
        })
        .sum();
    (100 - penalty).clamp(0, 100) as u8
}

pub fn evaluate_snapshot(snapshot: &AuditSnapshot, rules_dir: &Path) -> Result<AuditEvaluation> {
    let (rules, cve_catalog) = load_rules(rules_dir)?;
    let root = serde_json::to_value(snapshot)?;

    let mut findings = Vec::new();
    let mut sev_counts: BTreeMap<String, usize> = ["critical", "high", "medium", "low", "info"]
        .into_iter()
        .map(|s| (s.to_string(), 0))
        .collect();
    let mut cat_counts: BTreeMap<String, usize> = BTreeMap::new();

    for rule in &rules {
        if let Some(matched_val) = eval_condition(&root, &rule.condition) {
            let mut evidence = rule.evidence_template.replace("{value}", &matched_val);
            if let Some((a, b)) = matched_val.split_once('|') {
                evidence = rule
                    .evidence_template
                    .replace("{value}", a)
                    .replace("{compare_value}", b);
            }
            let masked_evidence = mask_secrets(&evidence);
            let sev_key = format!("{:?}", rule.severity).to_ascii_lowercase();
            *sev_counts.entry(sev_key).or_insert(0) += 1;
            *cat_counts.entry(rule.category.clone()).or_insert(0) += 1;

            findings.push(Finding {
                rule_id: rule.id.clone(),
                category: rule.category.clone(),
                title: rule.title.clone(),
                description: rule.description.clone(),
                severity: rule.severity.clone(),
                evidence: masked_evidence,
                remediation: rule.remediation.clone(),
                routeros_commands: rule.routeros_commands.clone(),
                rollback_commands: rule.rollback_commands.clone(),
                cve_refs: rule.cve_refs.clone(),
            });
        }
    }

    // Correlate CVEs from RouterOS version & LAN open ports
    let mut matched_cves = Vec::new();
    if let Some(mtk) = &snapshot.mikrotik {
        if let Some(ver) = parse_semver_tuple(&mtk.routeros_version) {
            for cve in &cve_catalog {
                if cve.product == "mikrotik_routeros" {
                    let threshold_str = if ver.0 == 6 {
                        cve.affected_before_v6.as_deref()
                    } else {
                        cve.affected_before_v7.as_deref()
                    };
                    if let Some(ts) = threshold_str.and_then(parse_semver_tuple) {
                        if ver < ts {
                            matched_cves.push(cve.clone());
                        }
                    }
                }
            }
        }
    }
    if let Some(lan) = &snapshot.lan {
        let open_ports: Vec<u16> = lan
            .hosts
            .iter()
            .flat_map(|h| h.open_ports.iter().map(|p| p.port))
            .collect();
        for cve in &cve_catalog {
            if let Some(port) = cve.port {
                if open_ports.contains(&port) && !matched_cves.iter().any(|c| c.id == cve.id) {
                    matched_cves.push(cve.clone());
                }
            }
        }
    }

    let score = compute_score(&findings);
    let total_findings = findings.len();

    Ok(AuditEvaluation {
        score,
        total_rules_evaluated: rules.len(),
        total_findings,
        severity_counts: sev_counts,
        category_counts: cat_counts,
        findings,
        matched_cves,
    })
}

#[cfg(test)]
mod tests {
    use super::*;
    use netaudit_common::mock::*;
    use std::path::PathBuf;

    fn rules_path() -> PathBuf {
        PathBuf::from(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .join("rules")
    }

    #[test]
    fn evaluates_vulnerable_vs_hardened_mock_snapshots() {
        let scope = vec!["192.168.88.0/24".to_string()];
        let vuln_snapshot = AuditSnapshot {
            scope: scope.clone(),
            mock_mode: true,
            lan: Some(mock_lan_data(&scope, "default")),
            wifi: Some(mock_wifi_data("default")),
            mikrotik: Some(mock_mikrotik_data("default")),
            performance: Some(mock_perf_data("192.168.88.1", "default")),
        };
        let eval_vuln = evaluate_snapshot(&vuln_snapshot, &rules_path()).unwrap();
        assert!(eval_vuln.total_rules_evaluated >= 40);
        assert!(eval_vuln.total_findings >= 30);
        assert!(eval_vuln.score < 30);
        assert!(!eval_vuln.matched_cves.is_empty());

        let hardened_snapshot = AuditSnapshot {
            scope: scope.clone(),
            mock_mode: true,
            lan: Some(mock_lan_data(&scope, "hardened")),
            wifi: Some(mock_wifi_data("hardened")),
            mikrotik: Some(mock_mikrotik_data("hardened")),
            performance: Some(mock_perf_data("192.168.88.1", "hardened")),
        };
        let eval_hard = evaluate_snapshot(&hardened_snapshot, &rules_path()).unwrap();
        assert_eq!(eval_hard.total_findings, 0);
        assert_eq!(eval_hard.score, 100);
    }
}
