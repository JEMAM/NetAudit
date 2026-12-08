#!/usr/bin/env python3
"""Verifica se o Ollama local está ativo com qwen2.5-coder:7b e nomic-embed-text."""
import json
import os
import httpx

host = os.environ.get("OLLAMA_HOST", "http://localhost:11434").rstrip("/")
try:
    r = httpx.get(f"{host}/api/tags", timeout=3.0)
    models = [m["name"] for m in r.json().get("models", [])]
    print(json.dumps({"ollama_ok": True, "host": host, "models": models}, indent=2))
except Exception as exc:
    print(json.dumps({"ollama_ok": False, "host": host, "error": str(exc)}, indent=2))
