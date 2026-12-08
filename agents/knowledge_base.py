from __future__ import annotations

import os
from pathlib import Path
from typing import Any


from paths import get_app_home, get_data_dir


def _knowledge_dir() -> Path:
    return get_app_home() / "knowledge"


def _lancedb_dir() -> Path:
    d = get_data_dir() / "lancedb"
    d.mkdir(parents=True, exist_ok=True)
    return d


class LocalKnowledgeService:
    """Local RAG over `knowledge/*.md` using Agno + LanceDB + Ollama nomic-embed-text, with deterministic lexical fallback."""

    def __init__(
        self,
        ollama_host: str | None = None,
        embed_model: str = "nomic-embed-text",
    ) -> None:
        self.ollama_host = ollama_host or os.environ.get("OLLAMA_HOST", "http://localhost:11434")
        self.embed_model = embed_model
        self._knowledge: Any = None
        self._chunks: list[tuple[str, str]] = []
        self._load_lexical_chunks()

    def _load_lexical_chunks(self) -> None:
        kdir = _knowledge_dir()
        if not kdir.exists():
            return
        for md_file in sorted(kdir.glob("*.md")):
            text = md_file.read_text(encoding="utf-8")
            sections = [s.strip() for s in text.split("\n## ") if s.strip()]
            for sec in sections:
                self._chunks.append((md_file.name, sec))

    def get_agno_knowledge(self) -> Any | None:
        if self._knowledge is not None:
            return self._knowledge
        try:
            from agno.knowledge.embedder.ollama import OllamaEmbedder
            from agno.knowledge.knowledge import Knowledge
            from agno.vectordb.lancedb import LanceDb, SearchType

            embedder = OllamaEmbedder(
                id=self.embed_model,
                host=self.ollama_host,
                dimensions=768,
            )
            vector_db = LanceDb(
                table_name="netaudit_knowledge",
                uri=str(_lancedb_dir()),
                search_type=SearchType.hybrid,
                embedder=embedder,
            )
            kb = Knowledge(vector_db=vector_db)
            kdir = _knowledge_dir()
            if kdir.exists():
                for md in sorted(kdir.glob("*.md")):
                    try:
                        kb.add_content(path=str(md))
                    except Exception:
                        pass
            self._knowledge = kb
            return kb
        except Exception:
            return None

    def search(self, query: str, limit: int = 3) -> list[dict[str, str]]:
        # Lexical fallback is ultra-fast and never fails offline or in tests
        terms = [t.lower() for t in query.split() if len(t) > 2]
        scored: list[tuple[int, str, str]] = []
        for fname, sec in self._chunks:
            lower = sec.lower()
            score = sum(lower.count(t) for t in terms)
            if score > 0:
                scored.append((score, fname, sec[:600]))
        scored.sort(key=lambda x: x[0], reverse=True)
        if not scored and self._chunks:
            return [
                {"source": fname, "excerpt": sec[:450]}
                for fname, sec in self._chunks[:limit]
            ]
        return [
            {"source": fname, "excerpt": excerpt}
            for _, fname, excerpt in scored[:limit]
        ]
