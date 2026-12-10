# SOC Log RAG: Local Inference Process Phase Checker

Use this document as the implementation and verification checklist for the requested laptop setup:

`Python environment → Ollama/Qwen → embeddings → Qdrant → RAG API → optional hosted model → self-corrective RAG`

This checklist is based on:

- [The checked-out SOC Analyst Automation repository](https://github.com/Sai-Chakradhar-Mahendrakar/SOC-Analyst-Automation-using-RAG-Model)
- [NVIDIA's multi-agent self-corrective RAG article](https://developer.nvidia.com/blog/build-a-log-analysis-multi-agent-self-corrective-rag-system-with-nvidia-nemotron/)
- [NVIDIA's reference implementation README](https://github.com/NVIDIA/GenerativeAIExamples/tree/main/community/log_analysis_multi_agent_rag)

## Target architecture

```text
log file
  ↓
loader and chunker
  ↓
embedding model ──→ Qdrant vector collection
  ↓                         ↓
user question → retrieval → grounded answer from chat model
                              ↓
             later: grade → rewrite → retrieve again → answer
```

The repository currently implements file upload, text/CSV loading, chunking, embeddings, Qdrant retrieval, and answer generation. The NVIDIA-style hybrid BM25 retrieval, reranking, relevance grading, and query-rewrite loop are later phases in this checklist.

## Status legend

- `[ ]` not started
- `[~]` in progress or partially complete
- `[x]` verified
- `[!]` blocked or needs a decision

Record commands, errors, model choices, and dates in the evidence fields. Do not mark a phase complete from a command that was never run successfully.

## Phase 0 — Scope and safety

- [x] Confirm the goal: analyze local security logs with a small local model.
- [x] Keep hosted APIs optional; local Ollama is the default path.
- [ ] Decide whether logs may leave the laptop. If not, use Ollama for both chat and embeddings.
- [ ] Remove or redact passwords, tokens, API keys, personal data, and production secrets from test logs.
- [ ] Define a small evaluation set of 5–10 questions with expected evidence from the sample logs.

Acceptance gate: there is a safe, non-sensitive test corpus and a short question set.

Evidence / notes:

```text
Date:
Test corpus:
Data-handling decision:
Questions:
```

## Phase 1 — Laptop prerequisites

- [ ] Verify Python 3.10+:

  ```bash
  python3 --version
  ```

- [ ] Verify Node.js 18+ and npm if the React UI is required:

  ```bash
  node --version
  npm --version
  ```

- [ ] Install [Ollama](https://ollama.com/download) and verify:

  ```bash
  ollama --version
  ollama list
  ```

- [ ] Install Docker only if Qdrant server mode is wanted. It is not required for the default embedded Qdrant mode.

Acceptance gate: Python runs, and Ollama is installed and reachable.

Evidence / notes:

```text
OS:
Python:
Node/npm:
Ollama:
Docker (optional):
```

## Phase 2 — Python environment and dependencies

Run from the repository root:

```bash
cd backend
./setup_local.sh
source venv/bin/activate
python --version
python -c "import fastapi, langchain, qdrant_client; print('Python dependencies import successfully')"
```

- [x] Use [`backend/setup_local.sh`](./backend/setup_local.sh) to create the virtual environment and install [`backend/requirement.txt`](./backend/requirement.txt).
- [ ] Confirm the shell prompt shows the backend virtual environment.
- [ ] Confirm `backend/.env` exists and is not committed.
- [ ] Confirm secrets are only in `backend/.env`, never in source or Markdown.

Acceptance gate: dependency installation and imports succeed inside the project virtual environment.

## Phase 3 — Local Ollama inference

Start Ollama if it is not already running:

```bash
ollama serve
```

In another terminal, pull the small chat and embedding models:

```bash
ollama pull qwen2.5:3b
ollama pull nomic-embed-text
ollama list
```

Smoke-test chat inference:

```bash
ollama run qwen2.5:3b "Reply with exactly: local inference works"
```

Verify [`backend/.env.example`](./backend/.env.example) or `backend/.env` contains:

```dotenv
MODEL_PROVIDER=ollama
MODEL_NAME=qwen2.5:3b
EMBEDDING_PROVIDER=ollama
EMBEDDING_MODEL=nomic-embed-text
OLLAMA_BASE_URL=http://localhost:11434
MODEL_TEMPERATURE=0
```

Acceptance gate: Qwen returns a response and the embedding model is listed locally.

Evidence / notes:

```text
Chat model:
Embedding model:
Approximate response latency:
Approximate memory usage:
```

## Phase 4 — Qdrant vector database

### Recommended first path: embedded local Qdrant

Use this configuration:

```dotenv
QDRANT_MODE=local
QDRANT_PATH=./.qdrant
QDRANT_COLLECTION=soc_logs
```

- [x] The current implementation persists embedded Qdrant data under `backend/.qdrant/`.
- [ ] Confirm the directory is writable by the backend process.
- [ ] Confirm a successful upload creates or refreshes the `soc_logs` collection.

### Optional path: Qdrant server with Docker

Use this when Qdrant should run as a separate service:

```bash
docker run -d --name soc-qdrant \
  -p 6333:6333 \
  -v "$PWD/.qdrant-server:/qdrant/storage" \
  qdrant/qdrant

curl http://localhost:6333/healthz
```

Then set:

```dotenv
QDRANT_MODE=server
QDRANT_URL=http://localhost:6333
```

Acceptance gate: Qdrant storage is available, and the chosen mode is recorded in `.env`.

Important limitation: the current app recreates the configured collection for every upload, so one active uploaded dataset is supported per backend process.

## Phase 5 — Start and verify the current RAG application

Start the API from `backend/`:

```bash
source venv/bin/activate
uvicorn src.api.app:app --reload --port 8000
```

In another terminal:

```bash
curl http://localhost:8000/health

curl -X POST http://localhost:8000/upload \
  -F "file=@logs/log4.log"

curl -X POST http://localhost:8000/query \
  -H "Content-Type: application/json" \
  -d '{"query":"What errors or suspicious events appear in these logs?"}'
```

- [x] `/health` reports the configured model and embedding providers.
- [ ] `/upload` returns a successful vectorstore initialization response.
- [ ] `/query` returns a grounded answer after upload.
- [ ] A question about an absent fact does not receive an invented, confident answer.
- [ ] Repeat the test with a CSV sample such as [`backend/data/Windows_2k.log_structured.csv`](./backend/data/Windows_2k.log_structured.csv).

Acceptance gate: the local end-to-end path works: upload → embed → store → retrieve → answer.

Implementation references: [`backend/src/api/app.py`](./backend/src/api/app.py), [`backend/src/chains/model_provider.py`](./backend/src/chains/model_provider.py), and [`backend/src/chains/retrieval_qa.py`](./backend/src/chains/retrieval_qa.py).

## Phase 6 — Optional API-model fallback

Do not enable this phase for sensitive logs without approval of the provider's data policy.

### Groq chat with local embeddings

```dotenv
MODEL_PROVIDER=groq
GROQ_API_KEY=replace-me
GROQ_MODEL=llama-3.1-8b-instant
EMBEDDING_PROVIDER=local
EMBEDDING_MODEL=all-MiniLM-L6-v2
```

### OpenAI or an OpenAI-compatible endpoint

```dotenv
MODEL_PROVIDER=openai-compatible
MODEL_NAME=your-model-name
OPENAI_API_KEY=replace-me
OPENAI_BASE_URL=https://your-provider.example/v1
EMBEDDING_PROVIDER=openai-compatible
EMBEDDING_MODEL=text-embedding-3-small
```

- [ ] Test one hosted configuration with a non-sensitive fixture.
- [ ] Confirm the API key is loaded from `.env` and never printed.
- [ ] Compare answer quality, latency, cost, and privacy against Ollama.
- [ ] Restore the local configuration after testing if local-only operation is preferred.

Acceptance gate: provider switching works by changing environment variables, without source-code edits.

## Phase 7 — Make answers SOC-useful

Before adding more agents, improve the output contract:

- [ ] Return source chunk text or stable source identifiers with every answer.
- [ ] Require the model to distinguish evidence, inference, uncertainty, and recommended next checks.
- [ ] Add structured fields such as `severity`, `entities`, `time_window`, `likely_cause`, and `evidence`.
- [ ] Add tests for prompt injection inside log lines; logs are data, not instructions.
- [ ] Add tests for empty, malformed, very large, and mixed-format files.

Acceptance gate: a reviewer can trace every important claim back to retrieved log evidence.

## Phase 8 — NVIDIA-style self-corrective RAG

This is the growth path described by NVIDIA. Implement one gate at a time:

- [ ] **Hybrid retrieval:** add BM25 keyword retrieval alongside the current Qdrant semantic retrieval, then merge candidates.
- [ ] **Reranking:** rerank the merged candidates with a cross-encoder or an API/local reranker.
- [ ] **Relevance grading:** classify each candidate as relevant or irrelevant to the question.
- [ ] **Grounded generation:** generate only from accepted evidence and return citations.
- [ ] **Generation grading:** check whether the answer is supported by the evidence and answers the question.
- [ ] **Query transformation:** rewrite weak questions and retry retrieval, with a strict maximum retry count.
- [ ] **Graph orchestration:** model the flow as explicit nodes and conditional edges using LangGraph or an equivalent small state machine.
- [ ] **Observability:** record query, retrieved IDs, scores, rewrite count, latency, provider, and final evidence—never secrets or raw sensitive logs by default.

Reference flow:

```text
retrieve → rerank → grade documents
                     ├─ sufficient → generate → grade answer → output
                     └─ insufficient → rewrite query → retrieve (max N retries)
```

Acceptance gate: weak retrieval causes a bounded, observable retry instead of an unsupported answer or an infinite loop.

## Phase 9 — React UI (optional)

```bash
cd frontend
npm install
npm run dev
```

- [ ] Keep the API running on port 8000.
- [ ] Open the Vite URL, normally `http://localhost:5173`.
- [ ] Upload a log from the UI.
- [ ] Ask a question and confirm the answer matches the API response.
- [ ] Confirm upload and query errors are visible to the user.

Acceptance gate: the UI can complete the same upload/query workflow as the API.

## Troubleshooting checklist

| Symptom | Check |
| --- | --- |
| `connection refused` on port 11434 | Start Ollama or verify `OLLAMA_BASE_URL`. |
| Model not found | Run `ollama pull qwen2.5:3b` and `ollama pull nomic-embed-text`. |
| `/query` says no file was uploaded | Upload successfully before querying; the current app builds the chain on upload. |
| Qdrant errors in local mode | Check `QDRANT_MODE=local`, `QDRANT_PATH`, and write permissions. |
| Qdrant server health fails | Check Docker container status and `curl http://localhost:6333/healthz`. |
| Hosted provider errors | Check provider name, API key, model name, base URL, and network access. |
| Slow CPU inference | Use `qwen2.5:1.5b`, reduce test-log size, or use a permitted hosted model. |
| Answers are plausible but unsupported | Inspect retrieved chunks, lower temperature, add citations, and do not proceed to self-correction until grounding tests pass. |

## Final sign-off

- [ ] Local Qwen chat smoke test passes.
- [ ] Local embeddings smoke test passes.
- [ ] Qdrant persistence test passes.
- [ ] API upload/query test passes for `.log` and `.csv`.
- [ ] At least one absent-fact hallucination test passes.
- [ ] Sensitive-data handling decision is documented.
- [ ] Optional provider fallback is either tested safely or explicitly deferred.
- [ ] NVIDIA-style phases are marked by their actual implementation status, not by the existence of this checklist.

Final status: `[ ] Not ready`  `[ ] Local MVP ready`  `[ ] API fallback ready`  `[ ] Self-corrective RAG ready`

Last verified:

```text
Date:
Python/model versions:
Qdrant mode:
Passing checks:
Known limitations:
Owner:
```
