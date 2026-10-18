import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from router import classify_message
from context_manager import build_context
from rag import retrieve_for_intent
from prompt_builder import build_prompt
from gemini_client import generate


# ============================================================
# Pipeline
# ============================================================

def run_pipeline(
    message: str,
    history: list,
):
    """
    Simulate the new /api/chat pipeline.

    This function does NOT modify main.py.
    """

    print("\n" + "=" * 70)
    print("USER")
    print("=" * 70)
    print(message)

    # --------------------------------------------------------
    # 1. Router
    # --------------------------------------------------------

    route = classify_message(
        message
    )

    print("\n[1] ROUTER")
    print(
        f"Intent: {route.intent}"
    )
    print(
        f"Complexity: {route.complexity}"
    )
    print(
        f"Needs Works data: "
        f"{route.needs_works_data}"
    )
    print(
        f"Model: {route.model}"
    )

    # --------------------------------------------------------
    # 2. Context Manager
    # --------------------------------------------------------

    context = build_context(
        current_message=message,
        history=history,
        current_intent=route.intent,
    )

    print("\n[2] CONTEXT")
    print(
        f"Topic: {context.current_topic}"
    )
    print(
        f"Relevant messages: "
        f"{len(context.relevant_history)}"
    )

    # --------------------------------------------------------
    # 3. RAG
    # --------------------------------------------------------

    rag_result = None

    if route.needs_works_data:

        print("\n[3] RAG")
        print("RAG: RUN")

        rag_result = retrieve_for_intent(
            intent=route.intent,
            query=message,
        )

        print(
            f"Source: {rag_result.source}"
        )

        print(
            f"Found: {rag_result.found}"
        )

        print(
            f"Items: "
            f"{len(rag_result.data)}"
        )

    else:

        print("\n[3] RAG")
        print("RAG: SKIPPED")

    # --------------------------------------------------------
    # 4. Prompt Builder
    # --------------------------------------------------------

    prompt = build_prompt(
        message=message,
        route=route,
        context=context,
        rag_result=rag_result,
    )

    print("\n[4] PROMPT BUILDER")
    print(
        f"Prompt length: "
        f"{len(prompt)} characters"
    )

    # --------------------------------------------------------
    # 5. Gemini
    # --------------------------------------------------------

    print("\n[5] GEMINI")

    answer = generate(
        prompt=prompt,
        model=route.model,
    )

    print("\n[6] ANSWER")
    print("-" * 70)
    print(answer)

    # --------------------------------------------------------
    # Update history
    # --------------------------------------------------------

    history.append(
        {
            "role": "user",
            "text": message,
        }
    )

    history.append(
        {
            "role": "model",
            "text": answer,
        }
    )

    return answer


# ============================================================
# Test Conversation
# ============================================================

history = []


run_pipeline(
    "Apa hukum Newton 1?",
    history,
)


run_pipeline(
    "Jelaskan lebih lanjut.",
    history,
)


run_pipeline(
    "Apa agenda saya besok?",
    history,
)


run_pipeline(
    "Saya punya tugas apa?",
    history,
)