from __future__ import annotations

import inspect
import json
from pathlib import Path
from typing import Any, TypeVar

from pydantic import BaseModel, ValidationError
from paths import get_data_dir

T = TypeVar("T", bound=BaseModel)


def get_agno_db() -> Any | None:
    try:
        from agno.db.sqlite import SqliteDb

        return SqliteDb(db_file=str(get_data_dir() / "agno_sessions.db"))
    except Exception:
        return None


def make_ollama_model(model_id: str = "qwen2.5-coder:7b", host: str = "http://localhost:11434") -> Any:
    from agno.models.ollama import Ollama

    kwargs: dict[str, Any] = {"id": model_id}
    sig = inspect.signature(Ollama.__init__)
    if "host" in sig.parameters:
        kwargs["host"] = host
    return Ollama(**kwargs)


def build_agent_kwargs(
    *,
    name: str,
    role: str,
    model: Any,
    instructions: list[str],
    tools: list[Any],
    output_schema: type[BaseModel] | None = None,
    knowledge: Any | None = None,
    db: Any | None = None,
) -> dict[str, Any]:
    from agno.agent import Agent

    sig = inspect.signature(Agent.__init__)
    params = sig.parameters
    kwargs: dict[str, Any] = {
        "name": name,
        "role": role,
        "model": model,
        "instructions": instructions,
        "tools": tools,
        "markdown": False,
    }
    if "output_schema" in params and output_schema is not None:
        kwargs["output_schema"] = output_schema
    elif "response_model" in params and output_schema is not None:
        kwargs["response_model"] = output_schema

    if "knowledge" in params and knowledge is not None:
        kwargs["knowledge"] = knowledge
    if "search_knowledge" in params and knowledge is not None:
        kwargs["search_knowledge"] = True
    if "db" in params and db is not None:
        kwargs["db"] = db
    if "show_tool_calls" in params:
        kwargs["show_tool_calls"] = True
    if "tool_call_limit" in params:
        kwargs["tool_call_limit"] = 5
    return kwargs


def run_structured_with_retry(
    agent: Any,
    prompt: str,
    schema: type[T],
    fallback: T,
    max_retries: int = 2,
) -> T:
    """Runs an Agno agent and validates Pydantic JSON output, retrying on malformed output."""
    last_err = ""
    for attempt in range(max_retries):
        effective_prompt = (
            prompt
            if attempt == 0
            else f"{prompt}\n\nATENÇÃO: sua resposta anterior falhou na validação ({last_err}). Retorne APENAS JSON válido no formato exigido."
        )
        try:
            resp = agent.run(effective_prompt)
            content = getattr(resp, "content", resp)
            if isinstance(content, schema):
                return content
            if isinstance(content, dict):
                return schema.model_validate(content)
            if isinstance(content, str):
                cleaned = content.strip()
                if cleaned.startswith("```"):
                    lines = cleaned.splitlines()
                    cleaned = "\n".join(
                        l for l in lines if not l.strip().startswith("```")
                    ).strip()
                try:
                    return schema.model_validate_json(cleaned)
                except ValidationError:
                    start = cleaned.find("{")
                    end = cleaned.rfind("}")
                    if start != -1 and end > start:
                        return schema.model_validate(json.loads(cleaned[start : end + 1]))
        except Exception as exc:
            last_err = str(exc)
    return fallback
