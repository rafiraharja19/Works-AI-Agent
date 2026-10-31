"""Deklarasi native function-calling untuk pertanyaan klarifikasi ke user."""

from providers.tools import FunctionDeclaration, Tool


ASK_USER_QUESTION = FunctionDeclaration(
    name="ask_user_question",
    description=(
        "Tanyakan 1-4 pertanyaan ke user bila ada tafsir yang berbeda secara nyata "
        "atau data wajib hilang dan menebak berisiko; jangan bertanya untuk hal "
        "yang jelas dari permintaan, konteks percakapan, atau asumsi wajar. "
        "Panggil tool ini SENDIRIAN (jangan pernah "
        "digabung dengan tool call lain dalam giliran yang sama) -- "
        "generation akan berhenti di sini sampai user menjawab."
    ),
    parameters={
        "type": "OBJECT",
        "properties": {
            "questions": {
                "type": "ARRAY",
                "minItems": 1,
                "maxItems": 4,
                "items": {
                    "type": "OBJECT",
                    "properties": {
                        "question": {
                            "type": "STRING",
                            "description": "Pertanyaan lengkap yang ditampilkan ke user.",
                        },
                        "header": {
                            "type": "STRING",
                            "description": "Label chip singkat, MAKS 12 karakter.",
                        },
                        "multiSelect": {
                            "type": "BOOLEAN",
                            "description": (
                                "true = user boleh pilih lebih dari satu opsi "
                                "(checklist); false = pilih tepat satu (radio)."
                            ),
                        },
                        "rank": {
                            "type": "BOOLEAN",
                            "description": (
                                "true = user mengurutkan SEMUA opsi berdasarkan "
                                "prioritas (bukan memilih sebagian) -- kalau "
                                "true, abaikan multiSelect dan JANGAN tambahkan "
                                "opsi 'Lainnya'. Pakai HANYA kalau urutan "
                                "preferensi antar opsi penting untuk "
                                "personalisasi jawaban."
                            ),
                        },
                        "options": {
                            "type": "ARRAY",
                            "maxItems": 4,
                            "description": (
                                "2-4 opsi utk pertanyaan choice-based. KOSONGKAN "
                                "sama sekali (jangan diisi) kalau 'input_type' diisi."
                            ),
                            "items": {
                                "type": "OBJECT",
                                "properties": {
                                    "label": {"type": "STRING"},
                                    "description": {
                                        "type": "STRING",
                                        "description": "Opsional: penjelasan trade-off singkat.",
                                    },
                                    "preview": {
                                        "type": "STRING",
                                        "description": (
                                            "Opsional: konten preview (mockup/kode/"
                                            "perbandingan) ditampilkan saat opsi ini difokus."
                                        ),
                                    },
                                },
                                "required": ["label"],
                            },
                        },
                        "input_type": {
                            "type": "STRING",
                            "enum": ["text", "number", "date"],
                            "description": (
                                "Isi HANYA kalau pertanyaan ini jawaban bebas ketik "
                                "(nama, angka spesifik, tanggal spesifik) yang TIDAK "
                                "bisa direduksi jadi beberapa opsi tetap. Kalau diisi, "
                                "'options' HARUS kosong/tidak diisi, dan "
                                "'multiSelect'/'rank' HARUS false."
                            ),
                        },
                    },
                    "required": ["question", "header", "multiSelect"],
                },
            },
        },
        "required": ["questions"],
    },
)

ASK_USER_QUESTION_TOOL = Tool(function_declarations=[ASK_USER_QUESTION])
