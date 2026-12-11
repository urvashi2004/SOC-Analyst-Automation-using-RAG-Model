from langchain.text_splitter import RecursiveCharacterTextSplitter
from langchain_core.retrievers import BaseRetriever
import os
import math
import re
from pathlib import Path

from qdrant_client import QdrantClient
from qdrant_client.http.models import Distance, VectorParams
from langchain_qdrant import QdrantVectorStore

from .model_provider import create_embeddings

_local_client = None
_local_storage_path = None


class HybridRetriever(BaseRetriever):
    """Retrieve candidates, then locally rerank them using exact-match signals."""

    vectorstore: object
    documents: list
    k: int = 4
    relevance_threshold: float = 0.05

    class Config:
        arbitrary_types_allowed = True

    @staticmethod
    def _tokens(text):
        return re.findall(r"[a-z0-9_:.\\/-]+", text.lower())

    def _rerank_candidates(self, query, candidates):
        query_lower = query.lower().strip()
        query_terms = set(self._tokens(query))
        reranked = []

        for base_score, index, document in candidates:
            content_lower = document.page_content.lower()
            content_terms = set(self._tokens(document.page_content))
            matched_terms = len(query_terms.intersection(content_terms))
            overlap_score = matched_terms / max(len(query_terms), 1)
            exact_phrase_bonus = 0.2 if query_lower and query_lower in content_lower else 0.0
            reranked.append(
                (
                    base_score + (0.1 * overlap_score) + exact_phrase_bonus,
                    index,
                    document,
                )
            )

        reranked.sort(key=lambda item: (-item[0], item[1]))
        accepted = []
        for score, index, document in reranked:
            label = "relevant" if score >= self.relevance_threshold else "irrelevant"
            document.metadata = {
                **(document.metadata or {}),
                "retrieval_relevance": label,
                "retrieval_relevance_score": round(score, 6),
            }
            if label == "relevant":
                accepted.append((score, index, document))
        return accepted

    def _get_relevant_documents(self, query, *, run_manager=None):
        query_terms = self._tokens(query)
        if not query_terms or not self.documents:
            return self.vectorstore.similarity_search(query, k=self.k)

        tokenized_documents = [self._tokens(doc.page_content) for doc in self.documents]
        document_frequency = {}
        for terms in tokenized_documents:
            for term in set(terms):
                document_frequency[term] = document_frequency.get(term, 0) + 1

        average_length = sum(len(terms) for terms in tokenized_documents) / len(self.documents)
        bm25_scores = []
        total_documents = len(self.documents)
        for terms in tokenized_documents:
            term_counts = {}
            for term in terms:
                term_counts[term] = term_counts.get(term, 0) + 1

            length = len(terms) or 1
            score = 0.0
            for term in query_terms:
                frequency = term_counts.get(term, 0)
                if not frequency:
                    continue
                idf = math.log(1 + (total_documents - document_frequency.get(term, 0) + 0.5) / (document_frequency.get(term, 0) + 0.5))
                score += idf * ((frequency * 2.0) / (frequency + 1.5 * (0.75 + 0.25 * length / max(average_length, 1))))
            bm25_scores.append(score)

        semantic_documents = self.vectorstore.similarity_search(query, k=min(self.k * 2, len(self.documents)))
        semantic_ranks = {
            (doc.page_content, str(doc.metadata)): 1 / (rank + 1)
            for rank, doc in enumerate(semantic_documents)
        }
        max_bm25 = max(bm25_scores, default=0.0) or 1.0

        ranked = []
        for index, document in enumerate(self.documents):
            key = (document.page_content, str(document.metadata))
            semantic_score = semantic_ranks.get(key, 0.0)
            keyword_score = bm25_scores[index] / max_bm25
            if semantic_score or keyword_score:
                ranked.append((0.6 * semantic_score + 0.4 * keyword_score, index, document))

        # Broad questions such as "describe all" may have little lexical
        # overlap even when semantic search found useful chunks. Preserve
        # those semantic candidates instead of returning an empty context.
        if not ranked:
            return semantic_documents[: self.k]

        reranked = self._rerank_candidates(query, ranked)
        if not reranked:
            return semantic_documents[: self.k]
        return [document for _, _, document in reranked[: self.k]]


def prepare_vectorstore(data):
    global _local_client, _local_storage_path

    text_splitter = RecursiveCharacterTextSplitter(chunk_size=700, chunk_overlap=100)
    all_splits = text_splitter.split_documents(data)

    embeddings = create_embeddings()
    collection_name = os.getenv("QDRANT_COLLECTION", "soc_logs")

    # Embedded mode is the default so the project works without Docker,
    # macOS upgrades, or a separately running Qdrant server. The Qdrant
    # collection is persisted under backend/.qdrant/.
    if os.getenv("QDRANT_MODE", "local").strip().lower() == "local":
        storage_path = Path(
            os.getenv(
                "QDRANT_PATH",
                str(Path(__file__).resolve().parents[2] / ".qdrant"),
            )
        )
        storage_path.mkdir(parents=True, exist_ok=True)
        storage_path = str(storage_path)
        if _local_client is None or _local_storage_path != storage_path:
            if _local_client is not None:
                _local_client.close()
            _local_client = QdrantClient(path=storage_path)
            _local_storage_path = storage_path

        # Reuse the process-local client when a second file is uploaded. The
        # embedded Qdrant store permits only one client per storage folder.
        client = _local_client
        if client.collection_exists(collection_name):
            client.delete_collection(collection_name)

        # Older qdrant-client/langchain-qdrant combinations do not create
        # collections when QdrantVectorStore is constructed with a client.
        # Create it explicitly using the selected embedding model's size.
        vector_size = len(embeddings.embed_query("dimension probe"))
        client.create_collection(
            collection_name=collection_name,
            vectors_config=VectorParams(size=vector_size, distance=Distance.COSINE),
        )

        vectorstore = QdrantVectorStore(
            client=client,
            collection_name=collection_name,
            embedding=embeddings,
        )
        vectorstore.add_documents(all_splits)
        return vectorstore, all_splits

    vectorstore = QdrantVectorStore.from_documents(
        all_splits,
        embeddings,
        url=os.getenv("QDRANT_URL", "http://localhost:6333"),
        collection_name=collection_name,
        force_recreate=True,
    )
    return vectorstore, all_splits
