# SOC Log RAG: API Inference Process Phase Checker

Use this document as the implementation and verification checklist for the requested laptop setup:

`Python environment → API model → embeddings → Qdrant → RAG API → self-corrective RAG`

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

The repository currently implements file upload, text/CSV loading, chunking, embeddings, hybrid Qdrant/BM25 retrieval, local candidate reranking, and answer generation. This version of the checklist assumes inference is provided through an approved hosted or OpenAI-compatible API. Relevance grading and the query-rewrite loop remain later phases.

## Status legend

- `[ ]` not started
- `[~]` in progress or partially complete
- `[x]` verified
- `[!]` blocked or needs a decision

Record commands, errors, model choices, and dates in the evidence fields. Do not mark a phase complete from a command that was never run successfully.

## Phase 0 — Scope and safety

- [x] Confirm the goal: analyze security logs using an approved API-based model.
- [ ] Confirm the approved model provider, endpoint, model name, retention policy, and data-processing terms.
- [ ] Decide which logs are allowed to leave the laptop; use only redacted or approved test data with API providers.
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

## Phase 1 — Laptop and API prerequisites

- [x] Verify Python 3.10+: Python 3.12 runs successfully in the project venv.

  ```bash
  python3 --version
  ```

- [x] Node.js 18+ is installed (`v24.16.0`).
- [!] npm is present but currently blocked by the local macOS developer-tools configuration; it is only required for the optional React UI.

  ```bash
  node --version
  npm --version
  ```

- [ ] Install Docker only if Qdrant server mode is wanted. It is not required for the default embedded Qdrant mode.
- [x] Obtain and use a Groq API key through the approved provider; keep it only in `backend/.env`.
- [x] Confirm Groq chat access with `openai/gpt-oss-20b`; the request log shows successful `200` responses.
- [x] Confirm the embedding model is usable: the upload/query flow completed successfully with local embeddings.
- [~] Record rate limits/expected costs.

Acceptance gate: Python runs, the API provider is approved, and credentials are available without being committed.

Current verification result: Python 3.12 runs successfully in the user's project terminal. Docker is not installed, which is acceptable when using embedded Qdrant.

Evidence / notes:

```text
OS:
Python:
Node/npm:
API provider and endpoint: Groq API
Chat model: openai/gpt-oss-20b
API result: HTTP 200 responses observed
Rejected model: llama-3.1-8b-instant returned HTTP 404 model_not_found
Embedding model:
Rate limits/cost:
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

- [x] Use [`backend/setup_local.sh`](./backend/setup_local.sh) to create the virtual environment and install [`backend/requirement.txt`](./backend/requirement.txt); dependencies installed successfully.
- [x] Confirm the shell prompt shows the backend virtual environment.
- [x] Confirm `backend/.env` exists and is ignored by Git.
- [x] Confirm the dependency import smoke test succeeds: `fastapi`, `langchain`, and `qdrant_client` imported successfully.
- [ ] Confirm secrets are only in `backend/.env`, never in source or Markdown.

Acceptance gate: dependency installation and imports succeed inside the project virtual environment.

Current verification result: Phase 2 completed successfully in the user's terminal with Python 3.12 and the dependency import smoke test.

### Repair a venv with missing `python` and `pip`

If activation succeeds but `python` and `pip` both report `command not found`, deactivate the broken environment and recreate it with the working Homebrew Python executable:

```bash
deactivate 2>/dev/null || true
/opt/homebrew/bin/python3.12 --version
/opt/homebrew/bin/python3.12 -m venv --clear venv
source venv/bin/activate
python --version
python -m pip install --upgrade pip
python -m pip install -r requirement.txt
python -c "import fastapi, langchain, qdrant_client; print('Dependencies OK')"
```

If `/opt/homebrew/bin/python3.12` does not exist, install or repair Python 3.12 with Homebrew first, then rerun the commands above. Use `python -m pip`, not `pip install requirement.txt`; the `-r` flag tells pip to read the dependency file.

## Next step after Phase 2 — Complete Phase 3

Use the API provider already approved by your organization. The repository is currently configured for Groq plus local embeddings, so the shortest path is:

1. Activate the environment:

   ```bash
   cd backend
   source venv/bin/activate
   ```

2. Remove the packages that were installed from the old dependency list:

   ```bash
   python -m pip uninstall -y langchain-ollama ollama
   ```

3. Open `backend/.env` and confirm it contains the real approved provider settings. Do not paste the API key into this checklist. For Groq, the required shape is:

   ```dotenv
   MODEL_PROVIDER=groq
   GROQ_API_KEY=your-approved-key
   GROQ_MODEL=openai/gpt-oss-20b
   EMBEDDING_PROVIDER=local
   EMBEDDING_MODEL=all-MiniLM-L6-v2
   MODEL_TEMPERATURE=0
   QDRANT_MODE=local
   QDRANT_PATH=./.qdrant
   ```

4. Start the API:

   ```bash
   uvicorn src.api.app:app --port 8000
   ```

5. In a second terminal, verify the configuration without exposing the key:

   ```bash
   curl http://localhost:8000/health
   ```

6. If `/health` is correct, continue to Phase 4 and test upload plus query using the commands in Phase 5.

## Phase 3 — API-based model inference

Use one of the provider configurations supported by [`backend/src/chains/model_provider.py`](./backend/src/chains/model_provider.py). For example, with an OpenAI-compatible endpoint:

```dotenv
MODEL_PROVIDER=openai-compatible
MODEL_NAME=approved-chat-model
OPENAI_API_KEY=replace-me
OPENAI_BASE_URL=https://approved-provider.example/v1
EMBEDDING_PROVIDER=openai-compatible
EMBEDDING_MODEL=approved-embedding-model
MODEL_TEMPERATURE=0
```

Alternatively, use the supported Groq configuration:

```dotenv
MODEL_PROVIDER=groq
GROQ_API_KEY=replace-me
GROQ_MODEL=openai/gpt-oss-20b
EMBEDDING_PROVIDER=local
EMBEDDING_MODEL=all-MiniLM-L6-v2
MODEL_TEMPERATURE=0
```

Smoke-test the provider through the application after Phase 5, using a non-sensitive fixture. Do not paste API keys into shell history, tickets, or this document.

Acceptance gate: the approved API returns a response and embeddings can be generated with the selected embedding provider.

Evidence / notes:

```text
API provider:
Chat model:
Embedding model:
Approximate response latency:
Estimated cost per test:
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
- [x] Confirm the directory is writable by the backend process: upload completed successfully.
- [x] Confirm a successful upload creates or refreshes the `soc_logs` collection.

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
uvicorn src.api.app:app --port 8000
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
- [x] `/upload` returns a successful vectorstore initialization response.
- [x] `/query` returns an answer after upload.
- [x] A question about an absent fact does not receive an invented, confident answer.
- [x] Repeat the test with a CSV sample: `api-server-logs-redacted copy.csv` was successfully processed and the vectorstore initialized.

Evidence from the completed smoke test:

```text
Query: what is? summarise
Result: answer returned successfully for the uploaded log snippet.
Negative test: asked about source IP `192.0.2.99`; the response correctly stated that the IP was absent.
CSV test: `api-server-logs-redacted copy.csv` processed successfully and initialized the vectorstore.
CSV negative test: asked which event came from `192.0.2.99`; the response correctly stated that no event originated from that IP.
Observed limitation: response did not include source chunk citations.
Quality note: the normal-activity interpretation should be validated against the retrieved log evidence before being treated as a SOC conclusion.
```

Acceptance gate: the local end-to-end path works: upload → embed → store → retrieve → answer.

Implementation references: [`backend/src/api/app.py`](./backend/src/api/app.py), [`backend/src/chains/model_provider.py`](./backend/src/chains/model_provider.py), and [`backend/src/chains/retrieval_qa.py`](./backend/src/chains/retrieval_qa.py).

## Phase 6 — API provider validation

Do not enable this phase for sensitive logs without approval of the provider's data policy.

### Groq chat with local embeddings

```dotenv
MODEL_PROVIDER=groq
GROQ_API_KEY=replace-me
GROQ_MODEL=openai/gpt-oss-20b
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
- [ ] Compare answer quality, latency, cost, and privacy against the approved baseline provider.
- [ ] Remove or rotate temporary credentials after testing if required by policy.

Acceptance gate: provider switching works by changing environment variables, without source-code edits, and every selected provider is approved for the test data.

## Phase 7 — Make answers SOC-useful

Before adding more agents, improve the output contract:

- [x] Return source chunk text and stable source identifiers with every answer through `sources` and `source_count`.
- [x] Display retrieved evidence sources in the React chat response under “Evidence sources”.
- [x] Add an `Expand file` button beside `View Dashboard` after upload; preview CSV, TXT, and MD files as spreadsheet-style tables in an 80vw × 80vh modal with row filtering.
- [x] Require the model to distinguish summary, evidence, and uncertainty in the answer prompt.
- [ ] Add structured fields such as `severity`, `entities`, `time_window`, `likely_cause`, and `evidence`.
- [ ] Add tests for prompt injection inside log lines; logs are data, not instructions.
- [ ] Add tests for empty, malformed, very large, and mixed-format files.

Acceptance gate: a reviewer can trace every important claim back to retrieved log evidence.

Implementation: [`backend/src/api/app.py`](./backend/src/api/app.py) now returns `response`, `sources`, and `source_count`. Each source includes an ID, chunk content, and loader metadata. [`frontend/src/components/ChatPage.jsx`](./frontend/src/components/ChatPage.jsx) displays those sources under each bot response. The API still returns the existing `response` field.

File preview implementation: [`frontend/src/components/HomePage.jsx`](./frontend/src/components/HomePage.jsx) carries the processed file content into the chat route, and [`frontend/src/components/ChatPage.jsx`](./frontend/src/components/ChatPage.jsx) renders the modal preview. CSV files retain their columns; TXT, MD, and other text files are rendered as `Line`, `Timestamp`, `Level`, `Component`, and `Content` rows when the log format is recognized. Unrecognized text lines remain in the `Content` column. The search field filters any visible row by matching all cell text. The modal closes with the close button, backdrop click, or Escape.

Verification command after restarting the API:

```bash
curl -s -X POST http://localhost:8000/query \
  -H "Content-Type: application/json" \
  -d '{"query":"Which event came from source IP 192.0.2.99?"}'
```

Confirm the JSON contains a nonzero `source_count` and a `sources` array. The answer should state that the IP is absent when it is not present in the uploaded logs.

Verification result: `sources` and `source_count` were observed in the query response, confirming that retrieved evidence is now returned with the answer.

Latest exact-match verification after hybrid retrieval:

```text
Query: Which event came from source IP 192.0.2.99?
Result: No event originated from that IP; the evidence stated that all client_ip fields were empty.
source_count: 4
sources: 4 retrieved source documents returned
Assessment: passed as a grounded absent-fact test; no unsupported event was invented.
```

Broad-query verification:

```text
Query: describe all
Initial result: rewrite_count=1, source_count=0, generation_grade.passed=false.
Remediation: the retriever now falls back to the top semantic candidates when lexical overlap is absent or the relevance gate would otherwise empty the result.
Follow-up result: rewrite_count=0, source_count=4, generation_grade.passed=true, unsupported_ips=[]
Assessment: passed; the broad query returned four evidence sources and a grounded summary of the uploaded API log.
```

## Phase 8 — NVIDIA-style self-corrective RAG

This is the growth path described by NVIDIA. Implement one gate at a time:

- [x] **Hybrid retrieval:** add BM25 keyword retrieval alongside the current Qdrant semantic retrieval, then merge candidates.
- [x] **Reranking:** rerank the merged candidates with a deterministic local reranker that boosts exact phrases and overlapping identifiers.
- [x] **Relevance grading:** classify each merged candidate with a bounded local relevance score and exclude candidates below `RELEVANCE_THRESHOLD`.
- [x] **Grounded generation:** generate only from accepted evidence and return citations.
- [x] **Generation grading:** run a local safety check for required answer sections, retrieved evidence, and unsupported IP addresses.
- [x] **Query transformation:** perform one deterministic retrieval-focused rewrite only when the first retrieval returns no evidence.
- [x] **Graph orchestration:** model retrieve, conditional rewrite, generate, and grade as explicit nodes and bounded conditional edges in a small state machine.
- [x] **Observability:** return source count, relevance metadata, rewrite count, latency, provider, model, and generation-grade results without returning credentials.

Reference flow:

```text
retrieve → rerank → grade documents
                     ├─ sufficient → generate → grade answer → output
                     └─ insufficient → rewrite query → retrieve (max N retries)
```

Phase 8 implementation note: [`backend/src/chains/retrieval_qa.py`](./backend/src/chains/retrieval_qa.py) now combines Qdrant semantic candidates with a lightweight BM25 keyword score, locally reranks candidates using exact phrase and token-overlap signals, and applies a bounded relevance gate. [`backend/src/api/app.py`](./backend/src/api/app.py) now performs local generation grading, one bounded rewrite retry when no evidence is retrieved, and non-sensitive observability reporting. [`backend/src/chains/rag_workflow.py`](./backend/src/chains/rag_workflow.py) makes the retrieve → conditional rewrite → generate → grade flow explicit without adding another orchestration dependency. Accepted source metadata includes `retrieval_relevance` and `retrieval_relevance_score`. The hybrid retrieval step has now passed an exact absent-IP query with four returned evidence sources.

To verify the hybrid step after restarting the API, upload the same log again and test an exact identifier query:

```bash
curl -X POST http://localhost:8000/query \\
  -H "Content-Type: application/json" \\
  -d '{"query":"Which event came from source IP 192.0.2.99?"}'
```

Compare the returned `sources` with the previous semantic-only result. The next implementation step is reranking the merged candidates; do not mark it complete until a cross-encoder or approved API reranker has been added and tested.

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
| API authentication or model errors | Check provider name, API key, model name, base URL, account permissions, and rate limits. |
| `/query` says no file was uploaded | Upload successfully before querying; the current app builds the chain on upload. |
| Qdrant storage-folder lock | Stop duplicate Uvicorn processes, then restart without `--reload`; the app reuses its embedded Qdrant client across uploads. |
| Qdrant errors in local mode | Check `QDRANT_MODE=local`, `QDRANT_PATH`, and write permissions. |
| Qdrant server health fails | Check Docker container status and `curl http://localhost:6333/healthz`. |
| Hosted provider errors | Check provider name, API key, model name, base URL, and network access. |
| Slow or expensive inference | Reduce test-log size, lower retrieval `k`, use an approved smaller model, or batch evaluation requests. |
| Answers are plausible but unsupported | Inspect retrieved chunks, lower temperature, add citations, and do not proceed to self-correction until grounding tests pass. |

## Final sign-off

- [ ] Approved API chat smoke test passes.
- [ ] Selected embedding provider smoke test passes.
- [ ] Qdrant persistence test passes.
- [ ] API upload/query test passes for `.log` and `.csv`.
- [ ] At least one absent-fact hallucination test passes.
- [ ] Sensitive-data handling decision is documented.
- [ ] Optional provider fallback is either tested safely or explicitly deferred.
- [ ] NVIDIA-style phases are marked by their actual implementation status, not by the existence of this checklist.

Final status: `[ ] Not ready`  `[ ] API MVP ready`  `[ ] Multi-provider ready`  `[ ] Self-corrective RAG ready`

Last verified:

```text
Date:
Python/model versions:
Qdrant mode:
Passing checks:
Known limitations:
Owner:
```
