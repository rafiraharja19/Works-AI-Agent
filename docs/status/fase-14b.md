# Fase 14b: rombakan GUI Works (rilis 1.10.0)
- Status: berjalan, 14b.1 (PR 199), 14b.T (PR 200), 14b.B1 (PR 201), dan 14b.B2 (PR 202) di-merge; 14b.B3 selesai, PR dibuka, menunggu tinjauan pemilik
- Diperbarui: 2026-11-02
- Branch / worktree: `fase-14b-b3-data` di `D:/VSCode/Works-AI-Agent-Uji/wt-14b-b1`
- Langkah terakhir selesai: 14b.B3 (backend data dan endpoint baru): migrasi 0064; `GET /api/conversations/{id}/context`; side chat bertab (`/side-chats`, maks 8, pin lama = tab pertama); chapter (`PUT/DELETE /api/messages/{id}/chapter`, `chapters` di `active-path`); `/api/ui-settings` (developer_mode, auto_mode_warning_ack, tool_activity_view); `icon`/`tint` profil subagen; `source` artifact web-app (default model; plugin/skill lewat `artifacts.source_scope`, belum dikaitkan ke `use_skill`/plugin); pemakaian per pesan (`input_tokens`, `output_tokens`, `cost_usd`, `fallback_from`, `duration_ms`, `final_status`, `error_code`; `final_status`/`error_code`/parsial diisi B4e). Sebelumnya 14b.B2 (backend kontrak kartu dan teks): `approval_card.py` (kind, id/tone opsi, detail, target, reason, expires_at), `approval_choice` menerima id atau label (baru/lama), kartu Rencana ber-id, pemuatan ulang menjaga `detail`/`diff` (N14b-1), Telegram dan WhatsApp memakai id, 422 `invalid_answer` dan batas `other_text` 2.000, ringkasan Activity satu baris, pesan galat tool dan deskripsi tool Inggris satu peta, pedoman `ask_user_question`. Belum dikerjakan: label/teks kartu di UI (14b.16), pemindai bahasa untuk `gemini_client.py` (hanya dua pesan model yang diterjemahkan).
- Langkah berikutnya: setelah PR 14b.B3 disetujui, 14b.B4 (backend: frame stream) di branch baru dari `origin/main`.
- Menunggu: tinjauan dan persetujuan pemilik atas PR 14b.B3.
- Rencana disetujui: [rencana-14b.md](../design/rencana-14b.md) (sumber tunggal; menggantikan checkpoint lama). Kartu keputusan: [decision-card.md](../design/decision-card.md). Activity stream: [agentic-activity-stream.md](../design/agentic-activity-stream.md).
- Bahan: [audit-ui-ux.md](../design/audit-ui-ux.md), [audit-ui-ux-2.md](../design/audit-ui-ux-2.md), [mockup-14b.html](../design/mockup-14b.html), [apple-design.md](../design/apple-design.md), tabel fase di `docs/PLAN.md` baris 14b.
- Aturan khusus alur: Opus merencanakan dan mengaudit, Sonnet mengimplementasi. Jangan mendesain ulang keputusan yang disetujui. Satu sub-fase = satu cabang = satu PR; berhenti untuk tinjauan di tiap sub-fase. Target rilis 1.10.0.

## Catatan
- Migrasi berikutnya 0065 (0063 dipakai B1a, 0064 dipakai B3).
- Crash #185 (Explain di lebar 1488–1712 px) tidak di-hotfix; ditutup di 14b.5 (irisan 5a).
- Rilis terakhir 1.9.8 (3fb85df). Nomor migrasi diambil saat dikerjakan.
