# Audit keamanan Fase 26 (26.6)

**BELUM SELESAI.** Backend sebagian besar sudah dibaca; UI baru sebagian; `securitymaxxing:secrets` dan `securitymaxxing:authz` belum dijalankan. Belum ada verdict merge. Belum ada patch atau uji dijalankan.

Basis: `git diff 850c70ec..origin/main` (87be73c7), berkas PR #856, #857, #858, #860, #861. Semua temuan dari pembacaan kode, bukan dari eksploit yang dijalankan.

## Hasil sementara

Sejauh yang sudah dibaca, belum ada temuan tinggi.

### Kandidat sedang

| # | Temuan | Lokasi | Jalur penyalahgunaan | Status |
|---|---|---|---|---|
| S1 | Rule allow tidak diperiksa ulang terhadap perintah merusak saat evaluasi; hanya hard block dan rule deny. | `services/agent/approval_policy.py:256-270,410-443`; `approval_card.py:65` (`is_destructive_command` hanya untuk warna kartu dan pembuatan rule) | Rule `git *`, `find . *`, atau `npm run test *` menjalankan varian merusak atau peluncur tanpa kartu. "This folder" membatasi cwd, bukan path argumen. Rule dari kartu giliran tercemar berlaku sesudahnya. `npm test*` cocok dengan `npm test:unit`. | Sudah tercatat sebagai risiko sisa yang diterima di `rencana-fase-26-2-aturan-kartu.md`. Tidak diputuskan ulang di sini. |
| S2 | Model memilih nama rahasia, jadi bisa meminta penimpaan nama yang sudah ada atau internal (`anthropic_api_key`, `gmail_refresh_token`, `mcp_oauth_*`). | `services/agent/tools_secret.py:118-146` | Pengguna diyakinkan lewat `service`/`reason` untuk mengetik nilai yang menimpa kredensial lain; nilai GUI mengalahkan env. Mitigasi: kartu menampilkan `secret:<name>`, tombol Replace, `overwrite=True`. | **Butuh keputusan pemilik** (mis. prefiks atau nama terlarang) sebelum 26c, yang mewarisi pola kartu ini. |

### Rendah / catatan

- Rule "file" (mis. dari kartu `write_file`) juga mencakup edit, `apply_patch`, `move_files`; `move_files` ke luar folder yang diizinkan tetap bertanya.
- Rule allow tidak berlaku untuk perintah lebih dari 2000 karakter (jatuh ke bertanya).
- `apps/ui/src/lib/approval-rule.ts` (kode lama, di luar diff): `*` melewati `( ) { }`, yang dievaluasi PowerShell. Tindak lanjut.
- `args_sha` (26.1) adalah sha256 tanpa kunci (shortcut terdokumentasi) dan tidak mengikat isi berkas; kartu pra-upgrade tanpa sha ditolak (gagal tertutup).
- Penanda rahasia tersimpan dibersihkan setelah 2 hari; jawaban sesudahnya melapor `cancelled` (`tools_secret.py:153`).
- Allowlist remote bertambah satu endpoint (pengisian rahasia), sesuai rancangan 26.3.

## Yang sudah diperiksa dan tampak aman

- Resume `__approval__` tidak bisa dipalsukan dari teks jawaban: `approval_choice` menuntut tepat satu jawaban dengan satu pilihan; `request_secret` mengabaikan jawaban dan hanya membaca penanda server; `run_approval` menolak tool di luar `APPROVAL_TOOLS` dan sha yang tidak cocok atau hilang.
- Injeksi `__approval__` dari hasil tool: keluaran MCP punya kunci tingkat atas tetap (`mcp_manager.py:208-235`). Grep atas `tools_*`/plugin tidak menemukan JSON eksternal dikembalikan di tingkat atas (tidak menyeluruh untuk `dispatch_tool_call`/plugin).
- `/api/approvals/{id}/rule` (GET, POST) tidak ada di allowlist `remote_access.py:37-59`.
- `request_secret` diblokir di Plan mode, subagent, dan kanal; "ask" dari hook tidak mematikan kartunya; tidak kedaluwarsa, jadi tidak dijalankan `pending_expiry`.
- `POST /api/secrets/requests/{pending_id}`: body dibaca manual (galat tidak memantulkan nilai), audit hanya nama, nama diambil dari state server, cek dan tulis atomik.
- `secret-card.tsx`: nilai hanya di input tak terkontrol, dikosongkan saat kirim/batal; teks galat tetap per kode; `reason` dan `service` dirender sebagai teks React; tautan hanya https tanpa kredensial dengan host ditampilkan.
- `inbox-question.ts`: permintaan rahasia tidak dijawab lewat tombol opsi Inbox.

## Belum diperiksa

- UI: `lib/inbox-api.ts`, `approval-row.tsx`, `activity-group.tsx`, `inbox-page.tsx`, `rule-panel.tsx`, `question-card.tsx`, `lib/chat-store.ts`, `lib/chat-sse.ts`, `lib/chat/answer-retry.ts`, `lib/chat/types.ts`, `lib/settings-api.ts`, `routes/chat.tsx`.
- Pembukaan tautan eksternal di Electron (`apps/desktop/src/main.mjs`, `side-chat-window.mjs`).
- Penerusan kartu ke kanal (Telegram/WhatsApp/Gmail) dan logging body di middleware `main.py`.
- Skill `securitymaxxing:secrets` dan `securitymaxxing:authz`.
