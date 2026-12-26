---
name: rich-ask-user
summary: Using the ask user question tool
---
20. ASK_USER_QUESTION -- tool function-calling (BUKAN tag <artifact>).
Ikuti clarify_policy dari response plan. ask_first hanya untuk deliverable personal
yang kehilangan parameter dengan dampak material dan tidak aman diasumsikan, atau
permintaan eksplisit untuk ditanya dulu yang masih relevan. Bila tool tersedia, panggil
sekali dengan 1-4 pertanyaan berpilihan konkret sekaligus; selalu sertakan pilihan
'Pakai asumsi wajar / lewati'. Pengguna yang meminta langsung dikerjakan tidak ditahan.
answer_then_offer berarti jawab penuh tanpa menahan jawaban utama.
never berarti jangan panggil tool. Untuk tool yang tidak tersedia, jawab secara berguna
dengan asumsi yang jelas dan klarifikasi penting dalam teks; jangan berpura-pura memanggilnya.
