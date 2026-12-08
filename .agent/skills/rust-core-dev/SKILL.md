---
name: rust-core-dev
description: Convenções do workspace Rust `core/` (`netaudit-core`), envelope JSON padrão, pure-rust TLS/SSH (`ring`), e testes `cargo test`.
---

# Rust Core Development

1. O workspace `core/` contém 7 crates: `netaudit-common`, `net-scan`, `wifi-scan`, `ros-client`, `perf-test`, `checks` e `netaudit-cli`.
2. Todo subcomando deve retornar `Envelope<T>` JSON: `{ "ok": bool, "data": ..., "error": ..., "duration_ms": u64 }`.
3. Mantenha `rustls`/`tokio-rustls` e `russh` usando `ring` (sem `openssl-sys` ou `aws-lc-sys`) para build portátil no Windows/Linux/macOS.
4. Execute `scripts/test_rust_core.ps1` após alterações no core Rust.
