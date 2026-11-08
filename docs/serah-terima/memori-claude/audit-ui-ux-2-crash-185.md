---
name: audit-ui-ux-2-crash-185
description: "Audit UI/UX kedua (2026-10-31) dan crash React #185 produksi: akar = ChatExplainGutter di lebar 1488-1712px; pemilik putuskan TANPA hotfix, tunggu 14b (1.10.0)"
metadata:
  node_type: memory
  type: project
  originSessionId: e213419e-0e30-4f14-b631-a29e0808f491
  modified: 2026-10-31T13:57:19.113Z
---

Audit UI/UX kedua dikerjakan 2026-10-31; hasil dan checkpoint ada di `C:\Users\user\.claude\plans\audit-ui-ux-2-2026-10-31.md` (rencana: `...\plans\pasted-content-id-bb61-lanjutkan-fase-zippy-engelbart.md`). Perbaikan mengacu ke desain 14b (kontrak desain per temuan), bukan menambal UI 1.9.x.

**Crash #185 (foto 2 pemilik) sudah tereproduksi:** akarnya `ChatExplainGutter` (`apps/ui/src/components/chat-explain-gutter.tsx`), BUKAN kartu `ask_user`. `recompute` memakai `columnRect + shift` pada kolom yang bertransisi, sehingga `shift` terhitung ganda dan loop setState di band lebar viewport 1488 sampai sekitar 1712 px (ada catatan Explain; Explain nyala bawaan). Layar penuh Full HD skala 125% (~1536 px) masuk band itu.

**Keputusan pemilik 2026-10-31:** tidak ada hotfix 1.9.x untuk crash ini; diperbaiki lewat 14b (gutter diganti popover pada teks terpilih, keputusan C8). Patch 1.9.8 audit 1 juga dibatalkan dan dilebur ke 14b; patch backend 1.9.9 (G1 asal kanal, G3 judul) tetap.

**Why:** pemilik ingin satu desain baru yang mencegah kelas masalah, bukan tambalan di UI lama.
**How to apply:** jangan mengusulkan atau membuat patch untuk gutter Explain atau kartu ask_user di 1.9.x. Bila pengguna crash di band itu, sarankan ubah lebar jendela atau lipat sidebar. P0 lain yang tercatat dan juga menunggu 14b: kartu persetujuan berisi kode membuat tombol Setujui/Tolak setinggi 0 px (`chat-ask-user-question.tsx:196-206`). Lihat [[fase-14b-chatbot-redesign]].

**DIGANTIKAN (2026-10-31):** rencana implementasi utuh yang disetujui ada di `C:\Users\user\.claude\plans\pasted-content-id-bb61-lanjutkan-fase-zippy-engelbart.md`. Patch 1.9.9 menjadi 14b.B1. I9.1 ditutup di 14b.5, I6.2 di 14b.16. Draf lama di bawah hanya riwayat.

**Rencana perbaikan (2026-10-31, draf lama):** `C:\Users\user\.claude\plans\rencana-perbaikan-audit-2026-10-31.md`.
- Isinya kontrak K1–K11 dan sub-fase baru 14b.13 (cari/filter), 14b.14 (Settings mudah), 14b.15 (identitas subagen), 14b.16 (dock bawah + QuestionCard).
- Urutan kerja diusulkan: 14b.1 → 14b.2 → 14b.6 → 14b.5 → 14b.16 → … (P0 ditutup di 14b.5 dan 14b.16).
- Payload persetujuan pindah ke `id`/`kind`, kompatibel dua arah. Gateway Telegram dan WhatsApp ikut diubah (`whatsapp_gateway.py:377` mencocokkan teks label).
