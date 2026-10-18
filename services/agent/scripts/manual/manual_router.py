import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[2]))

from router import classify_message


test_messages = [
    "apa bunyi hukum Newton 1?",
    "apa agenda saya besok?",
    "apa itu tugas akhir?",
    "tugas saya yang belum selesai apa?",
    "jelaskan hukum Newton dengan contoh",
    "analisis jurnal ini dan cari research gap",
    "halo, apa kabar?",
]


for message in test_messages:

    result = classify_message(message)

    print("\n" + "=" * 60)
    print(f"USER: {message}")
    print(f"INTENT: {result.intent}")
    print(f"COMPLEXITY: {result.complexity}")
    print(
        f"NEEDS TAS-KU DATA: "
        f"{result.needs_tasKU_data}"
    )
    print(f"MODEL: {result.model}")