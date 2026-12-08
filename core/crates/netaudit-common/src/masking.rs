use regex::Regex;
use serde_json::Value;
use std::sync::OnceLock;

static KV_SECRET_RE: OnceLock<Regex> = OnceLock::new();

fn secret_regex() -> &'static Regex {
    KV_SECRET_RE.get_or_init(|| {
        Regex::new(
            r#"(?i)(password|passwd|secret|community|passphrase|pre-shared-key|wpa2-pre-shared-key|token|api[_-]?key)\s*(=|:)\s*("[^"]*"|'[^']*'|[^\s,;]+)"#,
        )
        .expect("valid regex")
    })
}

pub fn mask_secrets(input: &str) -> String {
    secret_regex()
        .replace_all(input, |caps: &regex::Captures| {
            format!("{}{}***MASKED***", &caps[1], &caps[2])
        })
        .to_string()
}

pub fn mask_json_secrets(val: Value) -> Value {
    match val {
        Value::Object(map) => {
            let mut out = serde_json::Map::with_capacity(map.len());
            for (k, v) in map {
                let lower = k.to_ascii_lowercase();
                if lower.contains("password")
                    || lower.contains("secret")
                    || lower.contains("community")
                    || lower.contains("passphrase")
                    || lower.contains("token")
                    || lower == "key"
                    || lower.ends_with("_key")
                    || lower.contains("pre-shared-key")
                {
                    out.insert(k, Value::String("***MASKED***".to_string()));
                } else {
                    out.insert(k, mask_json_secrets(v));
                }
            }
            Value::Object(out)
        }
        Value::Array(arr) => Value::Array(arr.into_iter().map(mask_json_secrets).collect()),
        Value::String(s) => Value::String(mask_secrets(&s)),
        other => other,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn masks_inline_and_json_secrets() {
        let masked = mask_secrets("user add name=admin password=supersecret community=public");
        assert!(!masked.contains("supersecret"));
        assert!(!masked.contains("=public"));
        assert!(masked.contains("***MASKED***"));

        let obj = json!({
            "host": "192.168.88.1",
            "password": "my-password",
            "snmp": { "community": "private" }
        });
        let masked_obj = mask_json_secrets(obj);
        assert_eq!(masked_obj["password"], "***MASKED***");
        assert_eq!(masked_obj["snmp"]["community"], "***MASKED***");
        assert_eq!(masked_obj["host"], "192.168.88.1");
    }
}
