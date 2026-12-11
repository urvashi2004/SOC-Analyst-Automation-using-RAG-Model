from langchain.text_splitter import RecursiveCharacterTextSplitter
import os
from pathlib import Path

from qdrant_client import QdrantClient
from qdrant_client.http.models import Distance, VectorParams
from langchain_qdrant import QdrantVectorStore

from .model_provider import create_embeddings

_local_client = None
_local_storage_path = None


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
        return vectorstore

    return QdrantVectorStore.from_documents(
        all_splits,
        embeddings,
        url=os.getenv("QDRANT_URL", "http://localhost:6333"),
        collection_name=collection_name,
        force_recreate=True,
    )
