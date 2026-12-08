# Estilo de Código — NetAudit

- **Rust (`core/`):** retornar sempre o envelope JSON `{ "ok": bool, "data": ..., "error": ..., "duration_ms": u64 }`. Usar `rustls` com `ring` (sem `openssl-sys`/`aws-lc-sys`). Cobrir parsers e guardrails com `cargo test`.
- **Python (`agents/`):** usar Python 3.12 via `uv`, Pydantic para schemas estruturados (`output_schema`), máx. 4–5 tools por agente para respeitar os limites do `qwen2.5-coder:7b`, e nunca passar dumps brutos grandes ao LLM.
- **TypeScript / Next.js (`web/`):** App Router, Tailwind CSS, componentes padrão shadcn/ui, gráficos Recharts, sem dados sensíveis expostos no client.
