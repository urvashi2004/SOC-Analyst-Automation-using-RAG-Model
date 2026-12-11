"""Small explicit RAG state machine used instead of requiring LangGraph."""


def run_rag_workflow(qa_chain, query, rewrite_fn, grade_fn, max_retries=1):
    """Run retrieve -> conditional rewrite -> generate -> grade with bounded retries."""
    state = {
        "original_query": query,
        "active_query": query,
        "rewrite_count": 0,
        "response": "No result found.",
        "source_documents": [],
    }

    while True:
        result = qa_chain.invoke({"query": state["active_query"]})
        state["response"] = result.get("result", "No result found.")
        state["source_documents"] = result.get("source_documents", [])

        # Conditional edge: retry only when retrieval returned no evidence.
        if state["source_documents"] or state["rewrite_count"] >= max_retries:
            break

        rewritten_query = rewrite_fn(state["original_query"])
        if not rewritten_query or rewritten_query == state["active_query"]:
            break

        state["active_query"] = rewritten_query
        state["rewrite_count"] += 1

    state["generation_grade"] = grade_fn(
        state["original_query"],
        state["response"],
        state["source_documents"],
    )
    return state
