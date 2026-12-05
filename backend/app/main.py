import logging
from typing import Annotated

from fastapi import Depends, FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse

from app.config import Settings, get_chroma_collection, get_embedder, get_settings
from app.generate import sse_event, stream_answer
from app.ingest import IngestionError, delete_document, ingest_file, list_documents
from app.retrieve import retrieve_chunks
from app.schemas import ChatRequest, DocumentRecord

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s: %(message)s",
)

settings = get_settings()

app = FastAPI(title="Simple RAG API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=[settings.frontend_origin],
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
    allow_headers=["*"],
)


@app.get("/api/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/api/documents", response_model=list[DocumentRecord])
def get_documents(
    collection=Depends(get_chroma_collection),
) -> list[DocumentRecord]:
    return list_documents(collection)


@app.post("/api/documents", response_model=list[DocumentRecord])
async def upload_documents(
    files: Annotated[list[UploadFile], File(...)],
    collection=Depends(get_chroma_collection),
    embedder=Depends(get_embedder),
    cfg: Settings = Depends(get_settings),
) -> list[DocumentRecord]:
    if not files:
        raise HTTPException(status_code=400, detail="Select at least one file to upload.")

    records: list[DocumentRecord] = []
    for upload in files:
        data = await upload.read()
        try:
            record = ingest_file(upload.filename, data, collection, embedder, cfg)
            records.append(record)
        except IngestionError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
    return records


@app.delete("/api/documents/{doc_id}")
def remove_document(
    doc_id: str,
    collection=Depends(get_chroma_collection),
) -> dict[str, str | bool]:
    deleted_count = delete_document(doc_id, collection)
    if deleted_count == 0:
        raise HTTPException(status_code=404, detail="Document not found.")
    return {"deleted": True, "id": doc_id}


@app.post("/api/chat")
async def chat(
    body: ChatRequest,
    collection=Depends(get_chroma_collection),
    embedder=Depends(get_embedder),
    cfg: Settings = Depends(get_settings),
) -> StreamingResponse:
    try:
        chunks = retrieve_chunks(
            question=body.question,
            collection=collection,
            embedder=embedder,
            top_k=cfg.top_k,
            similarity_threshold=cfg.similarity_threshold,
        )
    except ValueError as exc:
        err_msg = str(exc)

        async def _err():
            yield sse_event("error", {"message": err_msg})

        return StreamingResponse(
            _err(),
            media_type="text/event-stream",
            headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
        )

    return StreamingResponse(
        stream_answer(body.question, body.history, chunks, cfg),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
