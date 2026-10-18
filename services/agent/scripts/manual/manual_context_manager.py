import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from context_manager import build_context
from router import classify_message


history = []


def add_message(
    role: str,
    text: str,
):
    history.append(
        {
            "role": role,
            "text": text,
        }
    )


def test_message(message: str):

    route = classify_message(
        message
    )

    context = build_context(
        current_message=message,
        history=history,
        current_intent=route.intent,
    )

    print("\n" + "=" * 70)

    print("USER:")
    print(message)

    print("\nROUTER:")
    print(
        f"intent={route.intent}"
    )
    print(
        f"complexity={route.complexity}"
    )
    print(
        f"needs_tasKU_data="
        f"{route.needs_tasKU_data}"
    )

    print("\nCONTEXT:")
    print(
        f"topic={context.current_topic}"
    )
    print(
        f"intent={context.current_intent}"
    )

    print("\nRELEVANT HISTORY:")

    for item in context.relevant_history:

        print(
            f"{item['role']}: "
            f"{item['text']}"
        )

    add_message(
        "user",
        message,
    )

    add_message(
        "model",
        "Contoh jawaban.",
    )


# ============================================================
# Scenario
# ============================================================

test_message(
    "Apa agenda saya besok?"
)

test_message(
    "Apa hukum Newton 1?"
)

test_message(
    "Jelaskan lebih lanjut tentang hukum Newton."
)

test_message(
    "Apa agenda saya minggu depan?"
)

test_message(
    "Saya punya tugas apa?"
)