## Local RAG setup

This backend supports API-based inference through Groq or OpenAI-compatible APIs, local Hugging Face embeddings, and Qdrant as the persistent vector database. FAISS is no longer required for the application path.

By default, Qdrant runs in embedded local mode and persists to `backend/.qdrant/`. This does not require Docker, a macOS upgrade, or a separately running database process. Docker Qdrant remains available as an optional server mode.

Optional server mode, from the repository root:

```bash
QDRANT_MODE=server docker compose up -d qdrant
```

Set up and start the API (embedded Qdrant mode):

```bash
cd backend
./setup_local.sh
source venv/bin/activate
uvicorn src.api.app:app --reload --port 8000
```

Copy `.env.example` to `.env` to configure providers. The default uses Groq for chat and local Hugging Face embeddings:

```text
MODEL_PROVIDER=groq
EMBEDDING_PROVIDER=local
```

For API models, set `MODEL_PROVIDER=groq` with `GROQ_API_KEY`, or `MODEL_PROVIDER=openai-compatible` with `OPENAI_API_KEY` and `OPENAI_BASE_URL`.

Check services with `curl http://localhost:8000/health` and `curl http://localhost:6333/healthz`.
