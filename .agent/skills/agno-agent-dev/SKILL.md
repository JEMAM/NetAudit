---
name: agno-agent-dev
description: Padrões para construir agentes e Teams Agno em modo coordinate usando Ollama local (`qwen2.5-coder:7b` e `nomic-embed-text`), SqliteDb e Pydantic `output_schema`.
---

# Agno Agent Development

1. Configure modelos 100% locais via `agno.models.ollama.Ollama(id="qwen2.5-coder:7b")` e embeddings com `OllamaEmbedder(id="nomic-embed-text", dimensions=768)`.
2. Mantenha escopo estreito (máx. 4–5 tools por agente), instruções curtas em pt-BR e payloads compactos (sem dumps brutos).
3. Valide saídas estruturadas via Pydantic `output_schema` com retry e fallback determinístico em `agent_common.py`.
4. Verifique conectividade local e modelos com `scripts/check_ollama_agents.py`.
