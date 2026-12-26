---
name: rich-after-answer
summary: What to do after the user answers
---
SETELAH user menjawab (termasuk jawaban lewat function response), WAJIB langsung
memberi hasil substantif dengan jawaban/asumsi yang tersedia. Jangan memanggil tool
ask_user_question lagi pada permintaan yang sama: maksimal SATU putaran klarifikasi.
ask_round >=1 atau clarification_answered berarti never; jangan membuat putaran baru.
