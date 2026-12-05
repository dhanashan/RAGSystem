import json
from pathlib import Path

import chromadb
import httpx
import numpy as np
from fastapi.testclient import TestClient

from app.config import (
    GeminiEmbedder,
    LocalEmbedder,
    Settings,
    get_chroma_collection,
    get_embedder,
    get_settings,
)
from app.generate import stream_answer
from app.ingest import ingest_file
from app.main import app
from app.prompts import NOT_FOUND_MESSAGE, USER_TEMPLATE, format_numbered_chunks
from app.retrieve import retrieve_chunks


class FakeEmbedder:
    """Deterministic keyword-hash embedder for fast, offline tests."""

    def embed(self, texts: list[str]):
        vocab = [
            "vacation",
            "days",
            "paid",
            "lunch",
            "expense",
            "limit",
            "backup",
            "database",
            "retained",
            "password",
        ]
        for text in texts:
            low = text.lower()
            vec = np.array([float(low.count(w)) for w in vocab], dtype=np.float32)
            norm = np.linalg.norm(vec)
            if norm > 0:
                yield vec / norm
            else:
                yield np.ones(len(vocab), dtype=np.float32) / np.sqrt(len(vocab))


def _make_test_collection(tmp_path: Path):
    client = chromadb.PersistentClient(path=str(tmp_path / "chroma"))
    return client.get_or_create_collection(name="test_docs", metadata={"hnsw:space": "cosine"})


def test_prompt_assembly():
    chunks = [{"doc_name": "guide.pdf", "page": 3, "text": "Reset via Settings."}]
    rendered = USER_TEMPLATE.format(
        numbered_chunks=format_numbered_chunks(chunks),
        question="How do I reset?",
    )
    assert "<context>" in rendered
    assert "[1] (guide.pdf, page 3)" in rendered
    assert "Question: How do I reset?" in rendered


def test_gemini_embedder_parses_batch_response():
    def handler(request: httpx.Request) -> httpx.Response:
        assert request.url.params["key"] == "gem-test-key"
        return httpx.Response(200, json={"embeddings": [{"values": [0.1, 0.2, 0.3]}]})

    embedder = GeminiEmbedder(
        api_key="gem-test-key",
        model="gemini-embedding-001",
        transport=httpx.MockTransport(handler),
    )
    vecs = list(embedder.embed(["hello world"]))
    assert vecs == [[0.1, 0.2, 0.3]]


def test_local_embedder_and_default_selection(monkeypatch):
    fake_fn = lambda texts: [np.array([0.5, 0.5], dtype=np.float32) for _ in texts]  # noqa: E731
    local = LocalEmbedder(embedding_fn=fake_fn)
    assert list(local.embed([])) == []
    assert list(local.embed(["hello"])) == [[0.5, 0.5]]

    get_settings.cache_clear()
    get_embedder.cache_clear()
    monkeypatch.setattr(
        "app.config.get_settings",
        lambda: Settings(gemini_api_key="", groq_api_key="groq-test"),
    )
    monkeypatch.setattr(
        "chromadb.utils.embedding_functions.DefaultEmbeddingFunction",
        lambda: fake_fn,
    )
    selected = get_embedder()
    assert isinstance(selected, LocalEmbedder)
    assert Settings(gemini_api_key="", groq_api_key="groq-test").similarity_threshold == 0.0
    assert (
        Settings(gemini_api_key="gem-test", groq_api_key="groq-test").similarity_threshold
        == 0.35
    )
    assert (
        Settings(
            gemini_api_key="", groq_api_key="groq-test", similarity_threshold=0.4
        ).similarity_threshold
        == 0.4
    )
    get_embedder.cache_clear()
    get_settings.cache_clear()


def test_upload_dedupe_list_delete_integration(tmp_path: Path):
    col = _make_test_collection(tmp_path)
    embedder = FakeEmbedder()
    cfg = Settings(gemini_api_key="gem-test", grok_api_key="grok-test", similarity_threshold=0.2)

    app.dependency_overrides[get_chroma_collection] = lambda: col
    app.dependency_overrides[get_embedder] = lambda: embedder
    app.dependency_overrides[get_settings] = lambda: cfg

    try:
        client = TestClient(app)
        content = b"Full-time employees receive 20 days of paid vacation each year."
        res1 = client.post(
            "/api/documents", files={"files": ("handbook.md", content, "text/markdown")}
        )
        assert res1.status_code == 200
        doc = res1.json()[0]
        assert doc["status"] == "ready"
        assert doc["chunk_count"] == 1

        # Re-uploading identical content is idempotent
        res2 = client.post(
            "/api/documents", files={"files": ("handbook.md", content, "text/markdown")}
        )
        assert res2.status_code == 200
        assert res2.json()[0]["status"] == "duplicate"

        listed = client.get("/api/documents").json()
        assert len(listed) == 1

        deleted = client.delete(f"/api/documents/{doc['id']}")
        assert deleted.status_code == 200
        assert client.get("/api/documents").json() == []
    finally:
        app.dependency_overrides.clear()


async def test_stream_answer_with_mocked_grok_and_not_found():
    cfg = Settings(grok_api_key="grok-test-key")
    chunks = [
        {
            "id": 1,
            "doc_name": "handbook.md",
            "page": 1,
            "snippet": "20 days of paid vacation.",
            "text": "Full-time employees receive 20 days of paid vacation.",
            "score": 0.91,
        }
    ]

    sse_body = (
        b'data: {"choices":[{"delta":{"content":"You get "}}]}\n\n'
        b'data: {"choices":[{"delta":{"content":"20 days [1]."}}]}\n\n'
        b'data: {"choices":[],"usage":{"prompt_tokens":12,"completion_tokens":8}}\n\n'
        b"data: [DONE]\n\n"
    )

    transport = httpx.MockTransport(
        lambda req: httpx.Response(
            200,
            headers={"content-type": "text/event-stream"},
            content=sse_body,
        )
    )

    events = [
        ev
        async for ev in stream_answer(
            "How many vacation days?",
            [],
            chunks,
            cfg,
            transport=transport,
        )
    ]
    joined = "".join(events)
    assert "event: sources" in joined
    assert "event: token" in joined
    assert "20 days [1]." in joined
    assert "event: done" in joined

    # No chunks -> skips LLM and returns NOT_FOUND_MESSAGE
    empty_events = "".join([ev async for ev in stream_answer("Unknown?", [], [], cfg)])
    assert NOT_FOUND_MESSAGE in empty_events


def test_retrieval_eval_questions(tmp_path: Path):
    col = _make_test_collection(tmp_path)
    embedder = FakeEmbedder()
    cfg = Settings(
        gemini_api_key="gem-test",
        grok_api_key="grok-test",
        top_k=2,
        similarity_threshold=0.2,
    )

    fixtures = {
        "handbook.md": b"Full-time employees receive 20 days of paid vacation per year.",
        "expenses.txt": b"Team lunch expense limit is 50 dollars without manager approval.",
        "security.md": b"Database backups are retained for 30 days in encrypted storage.",
    }

    for name, body in fixtures.items():
        ingest_file(name, body, col, embedder, cfg)

    eval_path = Path(__file__).parent / "eval_questions.json"
    eval_cases = json.loads(eval_path.read_text(encoding="utf-8"))
    for case in eval_cases:
        hits = retrieve_chunks(case["question"], col, embedder, cfg.top_k, cfg.similarity_threshold)
        hit_docs = [h["doc_name"] for h in hits]
        assert case["expected_doc"] in hit_docs, f"Expected {case['expected_doc']} in {hit_docs}"
