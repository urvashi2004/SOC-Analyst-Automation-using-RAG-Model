"""LLM and embedding provider selection for local and hosted inference."""

import os

from langchain_core.embeddings import Embeddings
from langchain_core.language_models.chat_models import BaseChatModel
from langchain_groq import ChatGroq
from langchain_huggingface import HuggingFaceEmbeddings
from langchain_ollama import ChatOllama, OllamaEmbeddings
from langchain_openai import ChatOpenAI, OpenAIEmbeddings


def _provider() -> str:
    return os.getenv("MODEL_PROVIDER", "ollama").strip().lower()


def create_llm() -> BaseChatModel:
    provider = _provider()
    model = os.getenv("MODEL_NAME", "qwen2.5:3b")

    if provider == "ollama":
        return ChatOllama(
            model=model,
            base_url=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"),
            temperature=float(os.getenv("MODEL_TEMPERATURE", "0")),
        )
    if provider == "groq":
        return ChatGroq(
            model=os.getenv("GROQ_MODEL", model),
            groq_api_key=os.getenv("GROQ_API_KEY"),
            temperature=float(os.getenv("MODEL_TEMPERATURE", "0")),
        )
    if provider in {"openai", "openai-compatible"}:
        return ChatOpenAI(
            model=model,
            api_key=os.getenv("OPENAI_API_KEY"),
            base_url=os.getenv("OPENAI_BASE_URL") or None,
            temperature=float(os.getenv("MODEL_TEMPERATURE", "0")),
        )
    raise ValueError(f"Unsupported MODEL_PROVIDER: {provider}")


def create_embeddings() -> Embeddings:
    provider = os.getenv("EMBEDDING_PROVIDER", "ollama").strip().lower()
    if provider == "local":
        return HuggingFaceEmbeddings(
            model_name=os.getenv("EMBEDDING_MODEL", "all-MiniLM-L6-v2")
        )
    if provider == "ollama":
        return OllamaEmbeddings(
            model=os.getenv("EMBEDDING_MODEL", "nomic-embed-text"),
            base_url=os.getenv("OLLAMA_BASE_URL", "http://localhost:11434"),
        )
    if provider in {"openai", "openai-compatible"}:
        return OpenAIEmbeddings(
            model=os.getenv("EMBEDDING_MODEL", "text-embedding-3-small"),
            api_key=os.getenv("OPENAI_API_KEY"),
            base_url=os.getenv("OPENAI_BASE_URL") or None,
        )
    raise ValueError(f"Unsupported EMBEDDING_PROVIDER: {provider}")
