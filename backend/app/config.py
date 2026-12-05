from collections.abc import Iterator
from functools import lru_cache
from pathlib import Path

import httpx
from pydantic import model_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=("../.env", ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    gemini_api_key: str = ""
    groq_api_key: str = ""
    grok_api_key: str = ""
    llm_model: str = "openai/gpt-oss-120b"
    llm_base_url: str = "https://api.groq.com/openai/v1/chat/completions"
    embed_model: str = "gemini-embedding-001"
    chunk_size: int = 800
    chunk_overlap: int = 120
    top_k: int = 5
    similarity_threshold: float = 0.35
    max_upload_mb: int = 20
    frontend_origin: str = "http://localhost:5173"
    chroma_path: str = "./data/chroma"

    @model_validator(mode="after")
    def _adjust_local_threshold(self) -> "Settings":
        # Local all-MiniLM-L6-v2 cosine scores are lower than Gemini's; keep top_k hits by default.
        if (
            "similarity_threshold" not in self.model_fields_set
            and not self.gemini_api_key.strip()
        ):
            self.similarity_threshold = 0.0
        return self

    @property
    def resolved_chroma_path(self) -> Path:
        p = Path(self.chroma_path)
        if not p.is_absolute():
            repo_root = Path(__file__).resolve().parents[2]
            p = repo_root / p
        p.mkdir(parents=True, exist_ok=True)
        return p


class GeminiEmbedder:
    """Embed texts using the Gemini REST batchEmbedContents endpoint."""

    def __init__(
        self,
        api_key: str,
        model: str,
        transport: httpx.BaseTransport | None = None,
    ) -> None:
        self.api_key = api_key
        self.model = model
        self.transport = transport

    def embed(self, texts: list[str]) -> Iterator[list[float]]:
        if not self.api_key:
            raise ValueError(
                "Gemini API key is missing. Set GEMINI_API_KEY in .env and restart the server."
            )

        url = (
            f"https://generativelanguage.googleapis.com/v1beta/models/"
            f"{self.model}:batchEmbedContents"
        )
        with httpx.Client(timeout=30.0, transport=self.transport) as client:
            for start in range(0, len(texts), 100):
                batch = texts[start : start + 100]
                payload = {
                    "requests": [
                        {
                            "model": f"models/{self.model}",
                            "content": {"parts": [{"text": t}]},
                        }
                        for t in batch
                    ]
                }
                res = client.post(url, params={"key": self.api_key.strip()}, json=payload)
                if res.status_code >= 400:
                    detail = ""
                    try:
                        detail = res.json().get("error", {}).get("message", "")
                    except Exception:
                        pass
                    raise ValueError(
                        detail or f"Gemini embedding request failed (HTTP {res.status_code})."
                    )
                for item in res.json().get("embeddings", []):
                    yield item["values"]


class LocalEmbedder:
    """Embed texts locally using ChromaDB's default ONNX embedding model."""

    def __init__(self, embedding_fn=None) -> None:
        if embedding_fn is None:
            from chromadb.utils.embedding_functions import DefaultEmbeddingFunction

            embedding_fn = DefaultEmbeddingFunction()
        self._fn = embedding_fn

    def embed(self, texts: list[str]) -> Iterator[list[float]]:
        if not texts:
            return
        for vec in self._fn(texts):
            yield vec.tolist() if hasattr(vec, "tolist") else list(vec)


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


@lru_cache(maxsize=1)
def get_chroma_collection():
    import chromadb

    settings = get_settings()
    client = chromadb.PersistentClient(path=str(settings.resolved_chroma_path))
    name = "documents_gemini" if settings.gemini_api_key.strip() else "documents_local"
    return client.get_or_create_collection(
        name=name,
        metadata={"hnsw:space": "cosine"},
    )


@lru_cache(maxsize=1)
def get_embedder() -> GeminiEmbedder | LocalEmbedder:
    settings = get_settings()
    if settings.gemini_api_key.strip():
        return GeminiEmbedder(api_key=settings.gemini_api_key, model=settings.embed_model)
    return LocalEmbedder()
