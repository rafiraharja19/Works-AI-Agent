# Fase 26.6 bagian dokumen
- Status: ditahan
- Diperbarui: 2026-12-03 (sesi f3c429d6, Sonnet)
- Branch / worktree: claude/fase-26-6c-dokumen-e20b56 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-26-6c-dokumen-e20b56
- Langkah terakhir selesai: verifikasi kode (hampir penuh); tiga dokumen BELUM diubah, PR belum dibuka
- Langkah berikutnya: tambah celah di tiga dokumen (daftar di bawah), commit, push, PR docs-only ke main, berhenti di PR
- Menunggu: sesi induk (sesi ini berhenti karena sudah 2 kali compact)
- Rencana disetujui: docs/design/rencana-fase-25-34.md (baris 26.6)
- Bahan: docs/design/rencana-fase-26-2-aturan-kartu.md, docs/design/rencana-fase-26-3-request-secret.md, status 26.1/26.4/26.5
- Aturan khusus alur: hanya tiga dokumen + berkas ini; jangan sentuh docs/PLAN.md dan docs/design/audit-fase-26.md; tambah, jangan tulis ulang; jangan merge

## Catatan
Keputusan pemilik 2026-12-03 (dari brief): nama rahasia dipilih model di `request_secret` diterima sebagai risiko sisa; mitigasi = kartu menampilkan `secret:<nama>` dan tombol Replace merah.

### 1. services/agent/docs/tools-and-permissions.md (sebagian besar Fase 26 sudah ada; tambah celah saja)
- Baris ~76: hanya menyebut Allow once / Allow for this chat / Deny. Tambah varian 26.4: kartu yang memenuhi syarat aturan menampilkan Allow / Always allow… / Deny tanpa "Allow for this chat" (UI: apps/ui/src/components/question-card/rule-panel.tsx).
- Baris ~85 (aturan dari kartu): tambah GET pratinjau `/api/approvals/{pending_id}/rule`; cakupan This folder / Everywhere (mcp hanya everywhere; shell folder = cwd; file = folder kerja percakapan bila semua target di dalamnya, selain itu induk bersama); aturan disimpan lalu kartu disetujui, aturan dihapus bila persetujuan gagal; 409 `approval_already_answered`; audit `approvals:rule`; rute tidak ada di allowlist remote (routers/approvals.py, approval_rule_card.py).
- Baris ~191 (alur persetujuan): daftar resume_guard belum menyebut `request_secret` (resume_guard.py:13).
- Baris ~307-309 (Mode Plan): `request_secret` belum ada di daftar yang diblokir (plan_mode.py:27).
- Baris ~317-324 (kartu rahasia): tambah tidak kedaluwarsa (tanpa asked_at); `url` opsional (https, <=300, ASCII, host biasa, tanpa kredensial); opsi Save / Replace (merah, bila nama sudah ada di DB atau env) / Cancel; service <=100, reason <=300, diredaksi; nama sesuai NAME_RE; wajib ada percakapan; galat 404 secret_request_not_found, 409 secret_request_closed, 409 secret_exists, 400 invalid_secret_value, 503 secret_not_saved; penanda dibersihkan setelah 2 hari (kartu dijawab sesudahnya = cancelled); audit hanya nama; hanya model utama (capabilities.py:57,140).
- Batas 2000 karakter, hook + args_sha: sudah tertulis.

### 2. docs/security-model.md
- Baris 35 SALAH sekarang: `/api/secrets*` disebut selalu ditolak dari remote. Pengecualian: `POST /api/secrets/requests/{pending_id}` diizinkan (remote_access.py:58).
- Tambah: nilai yang diketik di kartu langsung ke endpoint itu; tidak masuk argumen tool, jawaban kartu, state jeda, pesan, audit, log, event (tools_secret.py, routers/secrets.py: body dibaca manual agar 422 tidak memantulkan input). Batasi klaim ke nilai yang diisi lewat kartu.
- Risiko sisa: (a) rule allow tidak diperiksa ulang terhadap perintah merusak (hanya hard block + deny); (b) nama rahasia dipilih model, mitigasi di atas.

### 3. docs/uji-kapabilitas.md
- Tambah C12-20 dst. di tabel `## C12 Tools` (kolom: ID, Langkah, Hasil terukur, Tipe, Asal, Status ☐).
- Kasus: Allow sekali; Always allow… simpan aturan; Deny; Save; Replace; Cancel; permintaan dari kanal ditolak (`secret_needs_desktop`); di chat dan Inbox.
- Teks UI kartu rahasia: apps/ui/src/components/secret-card/secret-card.tsx ("Works needs an API key", "Saved as secret:<name>", "Key not added.").

### Beda kode vs rencana (untuk body PR)
- 26.1: tidak ada baris "Changed by script"/audit/UI; hook tidak boleh mengubah argumen (keputusan pemilik, status 26.1).
- 26.3: kode punya `url` opsional (ditambah 26.5).

### Belum diperiksa
- Inbox: apakah kartu izin dari chat di Inbox menawarkan "Always allow…" (apps/ui/src/components/inbox-page.tsx ~46: kartu izin job terjadwal tanpa "Allow for this chat", ada "Add to job permissions"; apps/ui/src/lib/inbox-question.ts; question-card.tsx ~195).
- Perilaku composer saat kartu rahasia menunggu (apps/ui/src/routes/chat.tsx ~617).
- Ketersediaan `request_secret` di Incognito.
- Catatan sesi saudara di folder catatan bersama belum dibaca ulang.
