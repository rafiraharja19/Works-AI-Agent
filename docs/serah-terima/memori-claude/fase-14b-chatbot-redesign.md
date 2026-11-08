---
name: fase-14b-chatbot-redesign
description: "Keputusan desain Fase 14b (rombakan UI pola chatbot, 14b.1-14b.12, disetujui); target rilis 1.10.0; status kerja: lihat docs/status/fase-14b.md"
metadata:
  node_type: memory
  type: project
  originSessionId: 90bfd4f5-6687-46e5-a9ad-94d964a635d1
  modified: 2026-11-01T15:18:27.586Z
---

Pemilik menyetujui rencana Fase 14b pada 2026-10-25/26: sidebar gabungan, Settings modal, inspector berkartu (termasuk kartu **Sources** paling bawah, di bawah Background tasks), loader logo W 3D, dan 14b.9 baris aktivitas per tool dengan frame SSE `tool_activity`. Rencana awal ada di `C:\Users\user\.claude\plans\saya-memiliki-rencana-untuk-inherited-waffle.md`.

Pada 2026-10-29 pemilik meminta audit ulang. Hasilnya disetujui di `C:\Users\user\.claude\plans\tampilkan-mockup-interaktive-di-crystalline-honey.md`, yang memuat daftar A (belum ada), B (perbaiki), dan C (hapus/gabung). Keputusannya:
- UI developer disembunyikan di balik toggle Developer mode.
- Tetap tiga halaman: Inbox (satu-satunya tempat keputusan), Knowledge (Memory + Skills & tools), Tasks.
- Reasoning ("Thought for Ns") masuk 14b.10, dengan perubahan backend.
- Sub-fase baru 14b.10 (composer & pesan) dan 14b.11 (Skills & tools + Inbox).
- Target rilis **1.7.0**. Rilis 1.5.0 dan 1.6.0 sudah terpakai tanpa 14b.

HTML ketujuh mockup ada di jsonl sesi e04163c8 (input `show_widget`). Tiga yang final: `works_chatbot_redesign_mockup_v2`, `works_chat_page_with_tool_stream_mockup_v2`, `works_inspector_sources_card_mockup_v2`.

Audit desain visual 2026-10-29 (bagian D di rencana, disetujui) menambah sub-fase **14b.12 (state dan notifikasi)**. Keputusan visual:
- jawaban memakai serif (Source Serif 4 dibundel), chrome tetap Inter;
- tombol kirim/stop 32 px `rounded-md`;
- palet netral Works dengan bubble pengguna abu `rounded-2xl` tanpa ekor;
- aksi pesan muncul saat hover, kecuali pada jawaban terakhir;
- pill AI dihapus.

Referensi kode: assistant-ui `apps/docs/components/pages/examples/claude.tsx` (path lama di tautan pemilik sudah 404).

Mockup audit 2026-10-29 (disetujui) ada di jsonl sesi 90bfd4f5-6687-46e5-a9ad-94d964a635d1, juga sebagai input `show_widget`: `works_14b_chat_changes_mockup`, `works_14b_settings_modal_mockup`, `works_14b_inbox_knowledge_tasks_mockup`. Keenamnya masuk `docs/design/mockup-14b.html` di 14b.1.

Bagian E (2026-10-29, disetujui), masuk 14b.10:
- Side chat jadi panel bertab dari kanan (380 px, bisa diperbesar ke 640). Tab disimpan per percakapan; perlu migrasi dari pin tunggal ke daftar.
- Pintu masuk lewat menu ⋯ toolbar: Side chat (Ctrl+;), Background tasks, Plan, Chapters, Keep computer awake. Tombol side chat di aksi jawaban dihapus.
- Pin as chapter (bookmark di aksi jawaban): pembatas chapter, daftar Chapters melayang, endpoint `PUT/DELETE /api/messages/{id}/chapter`.
- Like/dislike dihapus total: UI, endpoint, dan data.

Mockup bagian E: widget `works_side_chat_tabs_and_chapters_mockup_v3`, menggantikan v1/v2. Isinya:
- scrollbar global tipis (8 px, tanpa panah) di tepi paling kanan viewport, tidak disembunyikan;
- inspector melayang di atas kanvas, sehingga area gulir selebar area utama;
- Chapters menciut jadi tombol bila kolom lebih sempit dari 860 px. Target rilis 14b kini **1.10.0** (setelah Fase 19 dan fase injeksi; 1.9.0 sudah terbit 2026-10-30 berisi Learning otomatis + folder manifes katalog), menggantikan 1.7.0.

Bagian F (2026-10-29, disetujui) mengatur **kartu subagen di inspector**. Mockup: widget `works_subagent_inspector_cards_mockup`.
- Satu kartu per subagen yang berjalan, berisi ikon/tint per profil, status + durasi, tombol stop, dan log stream per langkah.
- Subagen yang selesai digabung ke kartu "Subagents · N finished".
- Backend: kolom `icon`/`tint` di `subagent_profiles`, event per langkah, frame SSE `subagent_activity`, stop per run.
- Pembagian ke sub-fase: UI → 14b.5, stream → 14b.9, ikon di Settings → 14b.4.

**Why:** pemilik ingin Works terasa seperti Claude/ChatGPT. Rujukan visualnya assistant-ui Claude example, claude-api-chat, anthropic-gui, dan reflex claude clone. Library mereka tidak dipakai.

**CHECKPOINT 2026-10-30:** rencana final, daftar 12 sub-fase (14b.1–14b.12), tabel 9 mockup, skrip ekstraksi, dan prompt untuk melanjutkan ada di bagian CHECKPOINT di awal `C:\Users\user\.claude\plans\tampilkan-mockup-interaktive-di-crystalline-honey.md`. Baca itu dulu.

**RENCANA IMPLEMENTASI UTUH (disetujui 2026-10-31):** satu-satunya sumber adalah `C:\Users\user\.claude\plans\pasted-content-id-bb61-lanjutkan-fase-zippy-engelbart.md`. Rencana ini menggantikan "Daftar sub-fase final" crystalline-honey dan draf rencana-perbaikan-audit.
- **Mulai setelah Fase 21 selesai**, lewat Gerbang 0 (Opus) lalu aba-aba pemilik.
- Urutan: 14b.1 → 14b.T → 14b.B1–B4 (backend) → 14b.6 → 2 → 5 → 16 → 10a/b/c → 9 → 3 → 4 → 13 → 14 → 11 → 15 → 12 → 7 → 8 → R.
- Usulan Opus mengikuti pola Claude.ai (§6a). Keputusan pemilik tidak diubah.
- **Revisi pemilik 2026-10-31:** inspector berganti nama menjadi **Session rail**, dengan tombol toggle "Hide/Show session rail" sebagai ikon pertama di bilah kanan atas (pola Claude).
- Skrip alat dan HTML mockup ada di `C:\Users\user\.claude\plans\audit-ui-ux-alat\`.
- **Activity stream (disetujui 2026-11-01, §14 rencana):** audit Claude.ai (acuan `audit-ui-ux-alat\agentic-activity-stream.md`) + Hermes Agent + khas Works, ID AS-1…AS-48. Hasilnya dilebur ke 14b.9 "Agentic activity stream" (9a–9g), K12, B4d/B4e baru, 10b-5, 4h. Mockup: `audit-ui-ux-alat\mockup\works_agentic_activity_stream_mockup.html`. Kategori 4 (AS-38–44: progres kanal, output mengalir, Stop membunuh proses, retry per langkah, steer, biaya per tool, izin kedaluwarsa proaktif) dikerjakan **setelah 1.10.0**. Kaomoji/skin ditolak. **AS-49 (disetujui 2026-11-01):** pembelajaran otomatis tampil di stream ("Remembered: … · Undo", "Suggested a skill · Review") lewat `kind: memory_saved` (B4a) dan irisan baru B4f (`learning_proposals.message_id` + `learned` di payload); tinjauan kebiasaan (`learning_habits`) hanya di Knowledge 4d. **Kartu Keputusan (revisi pemilik 2026-11-01, §14.2b, AS-50–57):** `QuestionCard` pindah dari atas composer ke **dalam kolom chat (inline)** di pesan `botMessageId`, ciut di tempat setelah dijawab, Pin dihapus, chip "Works is waiting for your answer" di dock; konfirmasi 2 opsi = tombol mendatar + Ctrl ⏎ (pilihan "Campuran"). Acuan `audit-ui-ux-alat\decision-card.md`, mockup `audit-ui-ux-alat\mockup\works_inline_question_card_mockup.html`.

**Audit ulang vs 1.9.8 (disetujui 2026-11-01, §15 + §10 rencana):** fakta per irisan dikoreksi terhadap 3fb85df dengan probe di `audit-ui-ux-alat\probe\` (frame SSE, kartu izin, muat ulang, resume). Poin kunci: N14b-1 (muat ulang tree kehilangan `diff`, teks dipotong 4.000) di B2a; `memory_saved` batal (belajar di thread latar); B1e/B2f/B2g diperkecil; kartu izin selalu baris bernomor; baseline UI 573 tes lulus; migrasi berikutnya 0063. Gerbang 0 tinggal G0-c + aba-aba "mulai 14b.1".

**How to apply:** (diperbarui 2026-10-31: Fase 18.9, 19 dan injeksi sudah selesai; 14b ditahan sampai rencana eksekusi audit UI/UX disetujui, lihat docs/status/fase-14b.md.) 14b.1 (hanya dokumen: PLAN.md, apple-design.md, mockup-14b.html) dikerjakan Sonnet di branch `fase-14b-1-rencana` dari `main`, lalu BERHENTI untuk tinjauan pemilik. Lihat [[model-split-plan-vs-implement]] dan [[notify-on-phase-complete]].
