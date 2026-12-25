# 37.4: tool Works untuk mesin CLI lewat MCP sesi 🔒

Branch `fase-37-4-mcp-sesi`. Mesin CLI tetap mati dan tidak didaftarkan. Status: **rancangan, menunggu jawaban koordinator** (dua pertanyaan di bawah).

## Berkas

- `cli_engine/works_mcp.py` (baru): listener loopback dengan port acak, token, daftar tool, satu panggilan tool.
- `mcp_serve.py`: `Gate` menerima pemeriksa token dan menolak peer non-loopback; `Gate` dan `_QuietServer` dipakai ulang.
- `cli_engine/session_manager.py`: terbit dan cabut token, ikat konteks giliran, waktu menunggu kartu tidak memakan `turn_seconds`.
- `cli_engine/base.py`, `claude.py`: token di env anak, argv hanya memuat `${WORKS_MCP_TOKEN}`.
- `cli_engine/permissions.py`: `mcp__works__*` tidak diberi kartu kedua dan tidak menodai giliran.
- `cli_engine/live_cards.py`, `main.py`: perbaikan pencarian run; listener berhenti saat aplikasi keluar.

Server read-only 15.8-a tidak dipakai sebagai listener: mati bawaan, port tetap, token persisten. Hanya kodenya yang dipakai ulang.

## Siklus hidup token

Token acak per peluncuran proses CLI, hanya di memori, terikat ke satu percakapan, tidak pernah dicatat. Dicabut saat sesi ditutup (diam, penggantian, galat), Stop, Hard Stop (semua sesi bertoken, mode apa pun), dan aplikasi keluar. Di luar giliran yang sedang berjalan, token sah pun ditolak.

`${VAR}` di `--mcp-config` mengembang di `claude` 2.1.358: diuji dengan server palsu dan endpoint model di port mati, tanpa panggilan model.

## Satu panggilan tool

1. `Gate`: peer, `Host`, `Origin`, token. Token menentukan percakapan; argumen tool tidak pernah menentukan konteks.
2. Jalankan di salinan konteks giliran (kanal, mode, Bot, Team, taint).
3. Tool harus ada di daftar terbuka, lalu `_make_agentic_dispatcher` yang sama dengan chat (kebijakan Bot, Plan, hook, berkas rahasia, `untrusted`, audit).
4. `__approval__`: `live_cards.ask` (desktop, Telegram, WhatsApp), lalu `tools_local.run_approval`. Tidak ada jalur izin kedua.
5. Hasil disamarkan, `__images__` dan `__artifact__` dibuang, dikirim sebagai teks.

Temuan 37.3: untuk percakapan Bot, `live_cards.ask` mencari `run.context is context`, padahal konteks giliran sudah diganti dengan kebijakan Bot, sehingga kartu gagal tertutup. Diperbaiki dengan mencocokkan `outcome` run, dengan tes.

## Tidak dibuka

Tool `LOCKED` (termasuk `delegate`, `send_message`, `schedule_manage`, `execute_code`, `vault_*`, `browser_manage`), `UNLISTED`, `mcp`/`mcp_call` (sesi 2), serta `request_secret`, `request_connection`, `propose_plan`. Dibuka hanya `SELECTABLE` di `tool_registry.py`.

## Pembagian sesi

- Sesi 1 (ini): server, token, tool bawaan, kartu, tes.
- Sesi 2: relay MCP pihak ketiga lewat `mcp_call`, aturan nama kembar.
- Belum diuji dengan CLI nyata: batas waktu panggilan MCP saat kartu menunggu lama (uji hidup 37.7).

## Pertanyaan terbuka

1. **Mode tanpa kartu.** ADR keputusan 13: tool Works yang dipanggil CLI tetap berkartu di Full access. Brief: jalur sama dengan chat biasa (Full access, aturan allow, izin sesi jalan tanpa kartu). Pilih A (selalu kartu untuk tool tulis, lewat `tool_hooks.forcing_approval`) atau B (persis chat).
2. **`UNLISTED`.** K-20 menyebut semua tool Works; usul sesi 1 hanya `SELECTABLE`, sisanya ditambah kemudian.
