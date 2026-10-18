import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from rag import (
    retrieve_for_intent,
)


test_cases = [
    (
        "GENERAL_KNOWLEDGE",
        "Apa itu hukum Newton?",
    ),
    (
        "REMINDER_QUERY",
        "Apa agenda saya besok?",
    ),
    (
        "TASK_QUERY",
        "Tugas saya yang belum selesai apa?",
    ),
    (
        "CALENDAR_QUERY",
        "Apa jadwal saya?",
    ),
    (
        "UNKNOWN",
        "Saya ingin ngobrol.",
    ),
]


for intent, query in test_cases:

    print("\n" + "=" * 70)

    print(
        f"INTENT: {intent}"
    )

    print(
        f"QUERY: {query}"
    )

    result = retrieve_for_intent(
        intent=intent,
        query=query,
    )

    print(
        f"SOURCE: {result.source}"
    )

    print(
        f"FOUND: {result.found}"
    )

    print(
        f"ITEMS: {len(result.data)}"
    )

    if result.data:

        for item in result.data[:3]:

            print(
                f"- {item.get('title', 'No title')}"
            )