# Audit keamanan Fase 26 (26.6)

**Selesai 2026-12-03. Verdict: lulus.** Tidak ada temuan tinggi. S1 dan S2 diterima sebagai risiko sisa; S3 (rendah) menunggu tinjauan pemilik. Tidak ada patch kode, jadi suite backend dan vitest tidak dijalankan.

Basis: `git diff 850c70ec..origin/main` (87be73c7), berkas PR #856, #857, #858, #860, #861. Semua temuan dari pembacaan kode, bukan dari eksploit yang dijalankan.

## Temuan

Tidak ada temuan tinggi.

### Sedang

| # | Temuan | Lokasi | Jalur penyalahgunaan | Status |
|---|---|---|---|---|
| S1 | Rule allow tidak diperiksa ulang terhadap perintah merusak saat evaluasi; hanya hard block dan rule deny. | `services/agent/approval_policy.py:256-270,410-443`; `approval_card.py:65` (`is_destructive_command` hanya untuk warna kartu dan pembuatan rule) | Rule `git *`, `find . *`, atau `npm run test *` menjalankan varian merusak atau peluncur tanpa kartu. "This folder" membatasi cwd, bukan path argumen. Rule dari kartu giliran tercemar berlaku sesudahnya. `npm test*` cocok dengan `npm test:unit`. | Sudah tercatat sebagai risiko sisa yang diterima di `rencana-fase-26-2-aturan-kartu.md`. Tidak diputuskan ulang di sini. |
| S2 | Model memilih nama rahasia, jadi bisa meminta penimpaan nama yang sudah ada atau internal (`anthropic_api_key`, `gmail_refresh_token`, `mcp_oauth_*`). | `services/agent/tools_secret.py:118-146` | Pengguna diyakinkan lewat `service`/`reason` untuk mengetik nilai yang menimpa kredensial lain; nilai GUI mengalahkan env. Mitigasi: kartu menampilkan `secret:<name>`, tombol Replace, `overwrite=True`. | **Diterima pemilik 2026-12-03 sebagai risiko sisa; mitigasi kartu** (nama `secret:<nama>` + tombol Replace merah). 26c mewarisi pola kartu ini. |

### Rendah / catatan

- **S3 (rendah, menunggu tinjauan pemilik).** Perangkat remote yang sudah dipasangkan dapat menulis dan menimpa rahasia, termasuk nama internal. Lokasi: `services/agent/remote_access.py:58`, `routers/secrets.py:41-55`, `tools_secret.py:27,118-176`. Jalur: `POST /api/chat/stream` meminta agent memanggil `request_secret` dengan nama pilihan, `GET /api/conversations/{id}/pending-tool-call` memberi `pending_id`, lalu `POST /api/secrets/requests/{pending_id}` dengan `{"value": "…", "overwrite": true}`. Mitigasi kartu S2 tidak berlaku di sini karena penyerang sendiri yang mengisi kartu. Dinilai rendah karena butuh token perangkat, dan token itu sudah dapat menyetujui kartu `exec` lewat `ask-user-response`. Rute ini memang rancangan 26.3, dan `rencana-fase-26-3-request-secret.md` menandainya "Perlu tinjauan pemilik". Opsi bila ingin ditutup: tolak `overwrite` dari kanal `web-remote`, atau cabut rute dari `ALLOWED`. Tidak dipatch (keputusan keamanan).
- Rule "file" (mis. dari kartu `write_file`) juga mencakup edit, `apply_patch`, `move_files`; `move_files` ke luar folder yang diizinkan tetap bertanya.
- Rule allow tidak berlaku untuk perintah lebih dari 2000 karakter (jatuh ke bertanya).
- `apps/ui/src/lib/approval-rule.ts` (kode lama, di luar diff): `*` melewati `( ) { }`, yang dievaluasi PowerShell. Tindak lanjut.
- `args_sha` (26.1) adalah sha256 tanpa kunci (shortcut terdokumentasi) dan tidak mengikat isi berkas; kartu pra-upgrade tanpa sha ditolak (gagal tertutup).
- Penanda rahasia tersimpan dibersihkan setelah 2 hari; jawaban sesudahnya melapor `cancelled` (`tools_secret.py:153`).

## Yang sudah diperiksa dan tampak aman

- Resume `__approval__` tidak bisa dipalsukan dari teks jawaban: `approval_choice` menuntut tepat satu jawaban dengan satu pilihan; `request_secret` mengabaikan jawaban dan hanya membaca penanda server; `run_approval` menolak tool di luar `APPROVAL_TOOLS` dan sha yang tidak cocok atau hilang.
- Injeksi `__approval__` dari hasil tool: keluaran MCP punya kunci tingkat atas tetap (`mcp_manager.py:208-235`). Grep atas `tools_*`/plugin tidak menemukan JSON eksternal dikembalikan di tingkat atas (tidak menyeluruh untuk `dispatch_tool_call`/plugin).
- `/api/approvals/{id}/rule` (GET, POST) tidak ada di allowlist `remote_access.py:37-59`.
- `request_secret` diblokir di Plan mode, subagent, dan kanal; "ask" dari hook tidak mematikan kartunya; tidak kedaluwarsa, jadi tidak dijalankan `pending_expiry`.
- `POST /api/secrets/requests/{pending_id}`: body dibaca manual (galat tidak memantulkan nilai), audit hanya nama, nama diambil dari state server, cek dan tulis atomik.
- `secret-card.tsx`: nilai hanya di input tak terkontrol, dikosongkan saat kirim/batal; teks galat tetap per kode; `reason` dan `service` dirender sebagai teks React; tautan hanya https tanpa kredensial dengan host ditampilkan.
- `inbox-question.ts`: permintaan rahasia tidak dijawab lewat tombol opsi Inbox; `inbox-page.tsx` merender `SecretCard` dan menyembunyikan `item.detail` saat kartu termuat (cadangannya teks pertanyaan tersensor sebagai teks biasa, tanpa nilai).
- `routes/chat.tsx`: composer tidak menjawab `request_secret`; `onResolve` hanya mengirim label opsi.
- `chat-store.ts`: bila aturan gagal disimpan, percobaan ulang tidak pernah mengirim Allow tanpa aturan. `chat-sse.ts`: `url` disanitasi; POST aturan memakai `encodeURIComponent`.
- `question-card.tsx`, `rule-panel.tsx`, `approval-row.tsx`, `activity-group.tsx`: teks model dan server dirender sebagai teks React; rahasia hanya tampil sebagai `secret:<nama>`; kelayakan aturan diputuskan server. `answer-retry.ts`, `chat/types.ts`, `settings-api.ts`, `inbox-api.ts` dan `api.ts` (`apiJson`) tidak menambah temuan atau log body.
- Electron: `apps/desktop/src/main.mjs:155-174,246-255` selalu menolak jendela baru; yang dibuka di luar hanya `^https://` atau loopback Drive picker (`drive-picker.mjs:12`). Jendela PDF memblokir selain `file:`/`data:`.
- Middleware (`main.py` ~517-577, `local_access.py`, `upload_limits.py`, `remote_access.py`): tidak ada logging body.
- Kanal: kartu rahasia desktop tidak diteruskan. Percakapan Telegram hanya dibuat oleh Telegram; WhatsApp hanya meneruskan kartu persetujuan; kanal selain desktop/web-remote dan jadwal ditolak di dispatch. Tidak ditemukan penerusan kartu tertunda di `notifier.py`/`gmail_client.py`. `ask_user_args.py` membuang `url` dari pertanyaan buatan model.

## `securitymaxxing:secrets`

Baris tambahan pada `850c70ec..87be73c7` dan nama berkas di riwayat rentang itu. Pencarian pola kunci (AWS, Google, Anthropic, OpenAI, GitHub, private key) tidak menemukan kunci. Kecocokan pola umum hanya fixture uji dan contoh dokumen. Tidak ada berkas `.env`, `.pem`, `.p12`, `.pfx`, `id_rsa`, `.key`, `.tfstate`, atau `credentials` yang ditambahkan. Log/print baru hanya di uji. Tidak ada yang perlu dirotasi. Riwayat di luar rentang tidak dipindai.

## `securitymaxxing:authz`

Aplikasi satu pengguna: tidak ada peran atau tenant. Batasnya token sesi lokal (middleware global) dan daftar putih remote.

| Rute baru | Lokal | Remote | ID dari klien | Pemeriksaan |
|---|---|---|---|---|
| `GET /api/approvals/{id}/rule` | token sesi | ditolak (di luar `ALLOWED`) | `pending_id` | `approval_rule_card.preview`; hanya membaca |
| `POST /api/approvals/{id}/rule` | token sesi | ditolak | `pending_id` | `extra="forbid"`; kelayakan dari kartu tersimpan; aturan dihapus bila persetujuan gagal |
| `POST /api/secrets/requests/{id}` | token sesi | diizinkan (S3) | `pending_id` | hanya kartu `request_secret` berstatus pending; nama dari state server; hanya `value` dan `overwrite is True` dibaca; atomik |

Ketiga rute diperiksa satu per satu. Tidak ada IDOR lintas pengguna atau mass assignment.

## Batas audit

- Semua dari pembacaan kode; tidak ada eksploit atau uji yang dijalankan.
- Injeksi `__approval__` lewat `dispatch_tool_call`/plugin diperiksa dengan grep, tidak menyeluruh.
- Tindak lanjut di luar diff: `*` di `apps/ui/src/lib/approval-rule.ts` melewati `( ) { }`.
