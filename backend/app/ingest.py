import hashlib
import logging
import re
from io import BytesIO
from pathlib import Path

import docx
from pypdf import PdfReader

from app.config import Settings
from app.schemas import DocumentRecord

logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {".pdf", ".docx", ".txt", ".md"}


class IngestionError(ValueError):
    """Raised when an uploaded file cannot be validated or parsed."""


def sanitize_filename(raw_name: str | None) -> str:
    name = Path(raw_name or "document").name
    cleaned = re.sub(r"[^\w.\- ()]", "_", name).strip()
    return cleaned or "document"


def validate_file(filename: str, data: bytes, max_upload_mb: int) -> str:
    ext = Path(filename).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise IngestionError(
            f"Unsupported file type '{ext or 'unknown'}'. Upload PDF, DOCX, TXT, or MD files."
        )
    if not data:
        raise IngestionError(f"'{filename}' is empty.")
    if len(data) > max_upload_mb * 1024 * 1024:
        raise IngestionError(f"'{filename}' exceeds the {max_upload_mb} MB size limit.")
    if ext == ".pdf" and not data.lstrip().startswith(b"%PDF-"):
        raise IngestionError(f"'{filename}' is not a valid PDF file.")
    if ext == ".docx" and not data.startswith(b"PK\x03\x04"):
        raise IngestionError(f"'{filename}' is not a valid DOCX file.")
    if ext in {".txt", ".md"} and b"\x00" in data:
        raise IngestionError(f"'{filename}' appears to be binary, not plain text.")
    return ext


def extract_pages(ext: str, data: bytes, filename: str) -> list[tuple[int, str]]:
    pages: list[tuple[int, str]] = []
    try:
        if ext == ".pdf":
            reader = PdfReader(BytesIO(data))
            for idx, page in enumerate(reader.pages, start=1):
                text = (page.extract_text() or "").strip()
                if text:
                    pages.append((idx, text))
        elif ext == ".docx":
            doc = docx.Document(BytesIO(data))
            parts = [p.text.strip() for p in doc.paragraphs if p.text.strip()]
            for table in doc.tables:
                for row in table.rows:
                    cells = [c.text.strip() for c in row.cells if c.text.strip()]
                    if cells:
                        parts.append(" | ".join(cells))
            text = "\n\n".join(parts).strip()
            if text:
                pages.append((1, text))
        else:
            text = data.decode("utf-8").strip()
            if text:
                pages.append((1, text))
    except UnicodeDecodeError as exc:
        raise IngestionError(f"'{filename}' is not valid UTF-8 text.") from exc
    except Exception as exc:
        raise IngestionError(f"Could not read '{filename}': {exc}") from exc

    if not pages:
        raise IngestionError(
            f"No readable text found in '{filename}'. Scanned PDFs without OCR are not supported."
        )
    return pages


def _split_oversized(text: str, max_len: int) -> list[str]:
    """Split text on sentence boundaries, then word boundaries, never mid-word."""
    sentences = re.split(r"(?<=[.!?])\s+", text.strip())
    units: list[str] = []
    for sent in sentences:
        if len(sent) <= max_len:
            units.append(sent)
            continue
        words = sent.split()
        cur = ""
        for w in words:
            candidate = f"{cur} {w}".strip() if cur else w
            if len(candidate) <= max_len:
                cur = candidate
            else:
                if cur:
                    units.append(cur)
                cur = w
        if cur:
            units.append(cur)
    return [u for u in units if u]


def chunk_text(text: str, chunk_size: int, chunk_overlap: int) -> list[str]:
    """Chunk text on paragraph/sentence boundaries without splitting mid-word."""
    cleaned = text.strip()
    if not cleaned:
        return []

    units: list[str] = []
    for para in re.split(r"\n\s*\n", cleaned):
        para = para.strip()
        if not para:
            continue
        if len(para) <= chunk_size:
            units.append(para)
        else:
            units.extend(_split_oversized(para, chunk_size))

    chunks: list[str] = []
    current: list[str] = []
    current_len = 0

    for unit in units:
        sep = 2 if current else 0
        if current and current_len + sep + len(unit) > chunk_size:
            chunks.append("\n\n".join(current))
            # Keep trailing units that fit within chunk_overlap
            overlap_units: list[str] = []
            overlap_len = 0
            for prev in reversed(current):
                extra = len(prev) + (2 if overlap_units else 0)
                if overlap_len + extra <= chunk_overlap:
                    overlap_units.insert(0, prev)
                    overlap_len += extra
                else:
                    break
            current = overlap_units
            current_len = overlap_len

        current.append(unit)
        current_len += (2 if len(current) > 1 else 0) + len(unit)

    if current:
        chunks.append("\n\n".join(current))
    return chunks


def ingest_file(
    filename: str | None,
    data: bytes,
    collection,
    embedder,
    settings: Settings,
) -> DocumentRecord:
    safe_name = sanitize_filename(filename)
    ext = validate_file(safe_name, data, settings.max_upload_mb)
    doc_id = hashlib.sha256(data).hexdigest()[:16]

    existing = collection.get(where={"doc_id": doc_id}, include=["metadatas", "documents"])
    if existing["ids"]:
        first_meta = existing["metadatas"][0]
        first_doc = existing["documents"][0] if existing["documents"] else ""
        return DocumentRecord(
            id=doc_id,
            name=str(first_meta.get("doc_name", safe_name)),
            size=int(first_meta.get("file_size", len(data))),
            chunk_count=len(existing["ids"]),
            status="duplicate",
            sample_text=first_doc[:240],
        )

    pages = extract_pages(ext, data, safe_name)
    all_chunks: list[tuple[int, str]] = []
    for page_num, page_text in pages:
        for ch in chunk_text(page_text, settings.chunk_size, settings.chunk_overlap):
            all_chunks.append((page_num, ch))

    if not all_chunks:
        raise IngestionError(f"No chunks could be created from '{safe_name}'.")

    texts = [ch for _, ch in all_chunks]
    try:
        embeddings = [
            vec.tolist() if hasattr(vec, "tolist") else list(vec)
            for vec in embedder.embed(texts)
        ]
    except Exception as exc:
        raise IngestionError(f"Could not embed '{safe_name}': {exc}") from exc
    ids = [f"{doc_id}_{i}" for i in range(len(all_chunks))]
    metadatas = [
        {
            "doc_id": doc_id,
            "doc_name": safe_name,
            "page": page_num,
            "chunk_index": i,
            "file_size": len(data),
        }
        for i, (page_num, _) in enumerate(all_chunks)
    ]

    collection.upsert(ids=ids, documents=texts, embeddings=embeddings, metadatas=metadatas)
    logger.info("Ingested %s (%d chunks, id=%s)", safe_name, len(all_chunks), doc_id)

    return DocumentRecord(
        id=doc_id,
        name=safe_name,
        size=len(data),
        chunk_count=len(all_chunks),
        status="ready",
        sample_text=texts[0][:240],
    )


def list_documents(collection) -> list[DocumentRecord]:
    rows = collection.get(include=["metadatas", "documents"])
    grouped: dict[str, dict] = {}
    for meta, doc_text in zip(rows.get("metadatas") or [], rows.get("documents") or []):
        doc_id = str(meta["doc_id"])
        entry = grouped.setdefault(
            doc_id,
            {
                "id": doc_id,
                "name": str(meta.get("doc_name", "document")),
                "size": int(meta.get("file_size", 0)),
                "chunk_count": 0,
                "sample_text": "",
            },
        )
        entry["chunk_count"] += 1
        if meta.get("chunk_index") == 0 and not entry["sample_text"]:
            entry["sample_text"] = (doc_text or "")[:240]

    return [DocumentRecord(**entry, status="ready") for entry in grouped.values()]


def delete_document(doc_id: str, collection) -> int:
    existing = collection.get(where={"doc_id": doc_id}, include=[])
    ids = existing.get("ids") or []
    if not ids:
        return 0
    collection.delete(ids=ids)
    logger.info("Deleted document id=%s (%d chunks)", doc_id, len(ids))
    return len(ids)
