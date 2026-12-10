## Local RAG setup

This backend supports local inference with Qwen through Ollama, hosted inference through Groq or OpenAI-compatible APIs, and Qdrant as the persistent vector database. FAISS is no longer required for the application path.

By default, Qdrant runs in embedded local mode and persists to `backend/.qdrant/`. This does not require Docker, a macOS upgrade, or a separately running database process. Docker Qdrant remains available as an optional server mode.

Optional server mode, from the repository root:

```bash
QDRANT_MODE=server docker compose up -d qdrant
```

Install Ollama, then download a small chat model and an embedding model:

```bash
ollama pull qwen2.5:3b
ollama pull nomic-embed-text
```

Set up and start the API (embedded Qdrant mode):

```bash
cd backend
./setup_local.sh
source .venv/bin/activate
uvicorn src.api.app:app --reload --port 8000
```

Copy `.env.example` to `.env` to configure providers. The default is fully local:

```text
MODEL_PROVIDER=ollama
EMBEDDING_PROVIDER=ollama
```

For hosted models, set `MODEL_PROVIDER=groq` with `GROQ_API_KEY`, or `MODEL_PROVIDER=openai` with `OPENAI_API_KEY`. The OpenAI-compatible option also works with providers exposing an OpenAI-style endpoint by setting `OPENAI_BASE_URL`.

Check services with `curl http://localhost:8000/health` and `curl http://localhost:6333/healthz`.
