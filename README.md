# DocChat — Simple RAG Application

Upload PDF, DOCX, TXT, or MD files and ask questions in a chat interface. Every answer is grounded in your uploaded documents and includes clickable page citations.

## Setup (4 commands)

1. Copy `.env.example` to `.env` and add your `GROQ_API_KEY`:
   ```bash
   cp .env.example .env
   ```
2. Start the backend:
   ```bash
   cd backend && python -m venv .venv && .venv/Scripts/activate && pip install -e ".[dev]" && uvicorn app.main:app --reload --port 8000
   ```
   *(On macOS/Linux use `source .venv/bin/activate`.)*
3. In a second terminal, start the frontend:
   ```bash
   cd frontend && npm install && npm run dev
   ```
4. Open `http://localhost:5173`.

## Environment variables

| Variable | Default | Description |
|---|---|---|
| `GROQ_API_KEY` | *(required)* | Groq API key for answer generation |
| `GEMINI_API_KEY` | *(optional)* | Google Gemini API key (uses local ChromaDB embeddings when unset) |
| `LLM_MODEL` | `openai/gpt-oss-120b` | Groq model name |
| `LLM_BASE_URL` | `https://api.groq.com/openai/v1/chat/completions` | OpenAI-compatible chat completions endpoint |
| `EMBED_MODEL` | `gemini-embedding-001` | Gemini embedding model |
| `CHUNK_SIZE` | `800` | Target chunk size in characters |
| `CHUNK_OVERLAP` | `120` | Overlap between adjacent chunks |
| `TOP_K` | `5` | Number of chunks retrieved per question |
| `SIMILARITY_THRESHOLD` | `0.0` (local) / `0.35` (Gemini) | Minimum cosine similarity to pass to the LLM |
| `MAX_UPLOAD_MB` | `20` | Maximum file size per upload |
| `FRONTEND_ORIGIN` | `http://localhost:5173` | Allowed CORS origin |
| `CHROMA_PATH` | `./data/chroma` | Local ChromaDB storage directory |

## How it works

1. **Ingest:** Uploaded files are validated by extension and file signature, parsed per page (`pypdf`, `python-docx`, or UTF-8 text), chunked on paragraph/sentence boundaries, deduplicated by SHA-256 hash, embedded via the Gemini API, and stored in ChromaDB.
2. **Retrieve:** Each question is embedded with the same Gemini model and matched against ChromaDB (`top_k`, filtered by `SIMILARITY_THRESHOLD`). If nothing passes the threshold, the app returns *"I couldn't find this in your documents."* without calling the LLM.
3. **Generate:** Matching chunks are numbered `[1]`, `[2]`, ... inside `<context>` tags and streamed from Grok (xAI) over Server-Sent Events (`sources` → `token` → `done`).

## Known limitations

- Scanned PDFs without embedded text are not OCR'd and will be rejected on upload.
- Single-workspace local storage (`./data/chroma`); no authentication or multi-user isolation.
- Semantic vector search only (no keyword/BM25 hybrid search or reranking).
