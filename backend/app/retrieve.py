from app.schemas import SourceChunk


def retrieve_chunks(
    question: str,
    collection,
    embedder,
    top_k: int,
    similarity_threshold: float,
) -> list[dict]:
    """Embed question, query ChromaDB for top_k chunks, and filter by similarity."""
    total = collection.count()
    if total == 0:
        return []

    raw_vec = next(embedder.embed([question]))
    query_vec = raw_vec.tolist() if hasattr(raw_vec, "tolist") else list(raw_vec)
    results = collection.query(
        query_embeddings=[query_vec],
        n_results=min(top_k, total),
        include=["documents", "metadatas", "distances"],
    )

    docs = (results.get("documents") or [[]])[0]
    metas = (results.get("metadatas") or [[]])[0]
    dists = (results.get("distances") or [[]])[0]

    kept: list[dict] = []
    for text, meta, dist in zip(docs, metas, dists):
        score = round(1.0 - float(dist), 4)
        if score < similarity_threshold:
            continue
        idx = len(kept) + 1
        snippet = text[:280].strip() + ("..." if len(text) > 280 else "")
        source = SourceChunk(
            id=idx,
            doc_name=str(meta.get("doc_name", "document")),
            page=int(meta.get("page", 1)),
            snippet=snippet,
            score=score,
        )
        kept.append({**source.model_dump(), "text": text})

    return kept
