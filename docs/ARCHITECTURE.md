# Arsitektur dan keputusan Works

Dokumen rujukan, bukan daftar tugas. Tugas dan status ada di [PLAN.md](PLAN.md). Setiap bagian di sini dirujuk oleh fase yang memerlukannya.

## 1. Keputusan tetap
| # | Keputusan | Alasan singkat |
|---|---|---|
| K1 | Nama "Works"; salinan dari TasKU Buddy, tanpa nama TasKU (kecuali `PROVENANCE.md`, `docs/reference/`, `docs/history/`) | Produk terpisah |
| K2 | Monorepo `rafiraharja19/Works-AI-Agent` (private) di `D:\VSCode\Works-AI-Agent`; web TasKU dan repo-nya tidak disentuh | UI, Electron, backend, migrasi berubah bersama |
| K3 | Satu pengguna, tanpa login, berjalan lokal | Pemakaian pribadi |
| K4 | Data full local (SQLite + folder `files/`), tanpa Supabase | Privasi, offline, tanpa batas tier gratis |
| K5 | Electron (desktop) + React/Vite (UI) + FastAPI (backend, Python 3.14) | Kode sumber sudah ada |
| K6 | Provider LLM sebagai data, 3 adapter (bagian 5) | Satu kode untuk hampir semua provider |
| K7 | Skill format [agentskills.io](https://agentskills.io/specification) | Bisa dipakai bersama Hermes dan Claude Code |
| K8 | Kontrol dari HP: Telegram (long polling) + GUI lewat Tailscale Serve; Funnel tidak dipakai | Tanpa port terbuka ke internet |
| K9 | Pengembangan mandiri (tool dan skill oleh agent) lewat supervisor dan Docker WSL2. Pembaruan kode inti oleh agent (9.8) dilewati atas keputusan pemilik 2026-10-21: kode inti hanya berubah lewat commit manusia | Lihat [design/self-improvement.md](design/self-improvement.md) |
| K10 | Docker (backend WSL2) tersedia dan dipakai untuk eksekusi terisolasi | Dikonfirmasi pemilik 2026-10-20 |

## 2. Struktur repo (nyata)
```
apps/ui/            SPA React + Vite + TanStack Router (hash history), semua data lewat REST backend lokal
apps/desktop/       Electron (backend + UI statis `app://works`, tray, notifikasi OS, installer NSIS)
services/agent/     FastAPI; dependensi di requirements.lock (uv pip)
  store/            SQLite: schema.sql, migrate.py, db.py, rpc.py, migrations/NNNN_*.sql
  docs/             dokumen backend per modul (database.md, code-map.md, ...)
docs/               PLAN.md, ARCHITECTURE.md, design/, PROVENANCE.md, reference/ (migrasi Supabase lama, referensi saja), history/ (arsip)
```

## 3. Data lokal
- Folder data: `%APPDATA%\Works` (env `WORKS_DATA_DIR`): `works.db` (WAL) dan `files/`. Detail skema dan konvensi: `services/agent/docs/database.md`.
- Satu koneksi bersama, penulis serial (`BEGIN IMMEDIATE`). Perubahan skema hanya lewat file migrasi bernomor baru; `schema.sql` (versi 1) tidak diedit.
- Vektor (memori, skill): `sqlite-vec`. Pencarian teks: FTS5.
- Rahasia (API key, token bot, kunci Tailscale): dikelola **backend** (`secret_store.py`: Fernet, master key di Windows Credential Manager; lihat `services/agent/docs/secrets.md`); tidak pernah di renderer, repo, atau backup. Electron tidak menyimpan rahasia (`safeStorage` tidak dipakai; token sesi backend hanya ada di memori).
- Cloud hanya untuk: LLM, Tavily (web/image search), MCP jarak jauh yang ditambahkan pemilik, Telegram.

## 4. Runtime
```
Electron ── menyalakan ──► FastAPI (services/agent)
 HP ─Telegram─► api.telegram.org ◄─long polling─ Telegram Gateway ─┐
 HP ─Tailscale─► tailscale serve ─► listener remote 127.0.0.1:tetap ┤
 Electron renderer ─► listener desktop 127.0.0.1:acak + token sesi ─┤
                                                                    ▼
                        Channel layer: identitas · izin · event bus
                                                                    ▼
                        Run Manager: agent_tasks · loop agent · tool · persetujuan · checkpoint
                                                                    ▼
                        SQLite works.db + files/
```
- **Pengaman backend:** bind `127.0.0.1` saja; listener desktop memakai port acak dan token acak per sesi; origin diperiksa. Tanpa ini situs web yang dibuka bisa memerintah agent.
- **Run Manager:** tugas berjalan sebagai baris `agent_tasks` yang tahan restart (pola lease/checkpoint/cancel dari `services/agent/research/`), menulis `agent_events`. Klien hanya berlangganan event (SSE dengan `Last-Event-ID`); klien putus tidak menghentikan tugas.
- **Channel layer:** `receive_message(principal, text, files)`, `send_event(event)`, `request_approval(action)`. Kanal: `desktop`, `web-remote`, `telegram`. Persetujuan memakai ulang `pending_tool_calls` dan `ActionArtifact`.
- **Remote:** pairing perangkat lewat QR sekali pakai → token perangkat (disimpan hash, kedaluwarsa, bisa dicabut). Header identitas Tailscale hanya lapisan kedua. Telegram: allowlist ID pemilik, perintah `/stop` `/status` `/tasks` `/new`, persetujuan lewat tombol inline, isi file sensitif tidak dikirim. Laptop perlu autostart, tray, keep-awake.

## 5. Izin
| Kanal | Baca | Tulis file | Shell / hapus / kirim |
|---|---|---|---|
| desktop, web-remote | otomatis | konfirmasi | konfirmasi |
| telegram | otomatis | konfirmasi (tombol) | konfirmasi (tombol) atau nonaktif |

- Setiap persetujuan dicatat di `audit_log` beserta kanalnya. Skill, plugin, dan subagent tidak pernah menambah izin.
- Semua keluaran tool, hasil web search, dan teks file disisipkan ke prompt sebagai data tidak tepercaya.
- **`Executor`**: satu antarmuka, dua implementasi:
  - host (dengan izin);
  - Docker: tanpa jaringan secara default, root filesystem read-only kecuali workspace, non-root, tanpa privileged, tanpa Docker socket, batas CPU/memori.
- Server MCP stdio = eksekusi kode lokal: pasang hanya dengan persetujuan, environment minimal, nama tool `server__tool`.

## 6. Model
| Adapter | Melayani |
|---|---|
| `OpenAICompatAdapter` (Chat Completions) | Groq, OpenRouter, Ollama, LM Studio, vLLM, provider berbayar lain |
| `AnthropicAdapter` (Messages) | Claude |
| `GeminiAdapter` (dari `gemini_client.py`) | Gemini; gambar dan TTS tetap kapabilitas khusus Gemini |

- Provider = data (`base_url`, referensi kunci, model, kemampuan per model: tool calling, vision, PDF, konteks, harga); menggantikan `model_registry.py`.
- Adapter menormalkan tool call, delta streaming, usage, galat (429 → fallback).
- Router per peran: langkah agent → Groq; gambar/PDF/file → Gemini Flash; tugas ringan → Flash-Lite atau gpt-oss-20b. Penghitung kuota per provider.
- Kuota gratis (cek ulang di console): Groq ±1.000 req/hari model besar; Gemini Flash-Lite ±500 req/hari; OpenRouter `:free` 50/hari (1.000 setelah kredit $10). Satu tugas ≈ 10–30 panggilan. Batas token per menit paket gratis Groq (±7–8 ribu TPM, uji T16-11) lebih kecil daripada satu permintaan langkah agent Works (±17–30 ribu token), jadi `agent_step` di Groq gratis gagal 413; paket itu hanya cocok untuk peran `light`. Bila `agent_step` punya model cadangan, 413/404 dari model utama kini memicu pindah ke cadangan (T16-12).
- Tier gratis bisa memakai data untuk pelatihan; waspadai saat agent membaca file pribadi.
- Pustaka seperti LiteLLM hanya dipakai bila lisensi dan dukungan Python 3.14 sudah dicek; default adapter sendiri.

## 7. Referensi Hermes Agent dan OpenClaw (MIT, diperiksa 2026-10-19)
| Kemampuan | Diambil untuk Works |
|---|---|
| Skill otomatis (Hermes, agentskills.io) | Ya: format `SKILL.md`, usulan wajib disetujui (Fase 7), aktivasi otomatis lewat supervisor (Fase 9) |
| Memori episodik + cari sesi lama (Hermes: MEMORY.md, FTS5) | Ya: FTS5 + `sqlite-vec` (Fase 6); Honcho ditunda |
| Backend eksekusi (Hermes: 7 backend) | Sebagian: host + Docker (Fase 4); SSH bila perlu |
| Subagent, cron (keduanya) | Ya (Fase 5) |
| Banyak kanal chat | Telegram (Fase 10); Email lewat Gmail API dan WhatsApp Web ditambah di Fase 19 (19.8, 19.9; keputusan pemilik 2026-10-29) |
| Model keamanan OpenClaw (pairing, input tidak tepercaya) | Ya (Fase 4, 10) |
| Plugin SDK / ClawHub, aplikasi companion, pelatihan RL | Tidak; plugin hanya sebagai paket (Fase 11) |

- Salinan kode wajib membawa copyright + teks MIT di `THIRD_PARTY_NOTICES.md` dan dicatat di [PROVENANCE.md](PROVENANCE.md). Nama/merek tidak ikut berlisensi. Lisensi dependensi mereka dicek terpisah.
- Detail memori OpenClaw hanya dari sumber komunitas; baca dokumentasi resminya sebelum meniru.

## 8. ADR Fase 19 (kerangka; diisi di sub-fase masing-masing, BERHENTI untuk persetujuan pemilik)
Konteks dan urutan kerja: [PLAN.md](PLAN.md) §7.5. Setiap ADR memuat konteks, opsi, keputusan, dan konsekuensi, dan baru dianggap final setelah pemilik menyetujuinya.

| ADR | Sub-fase | Pertanyaan yang harus dijawab spike | Status |
|---|---|---|---|
| Google: tool dan kanal Email | 19.6 | Google tidak mendukung DCR, jadi `mcp_oauth.py` tidak bisa masuk langsung; di mana `workspace-mcp` menyimpan refresh token (teks polos di berkas atau bisa dialihkan ke data Works); bagaimana masa berlaku refresh token 7 hari bila consent screen belum dipublikasikan. Rekomendasi awal: satu klien OAuth Desktop milik pemilik, dua grant (tool lewat `workspace-mcp`; kanal lewat grant sempit native `gmail.modify` + `gmail.send` di `secret_store`) | Belum |
| WhatsApp Web | 19.6 | `neonize` (whatsmeow) vs sidecar Baileys: ketersediaan wheel Windows untuk Python 3.14, ukuran bundel, riwayat rantai pasok; keduanya sebagai proses terpisah dengan protokol JSON-lines, sesi dienkripsi `secret_store`, nomor kedua | Belum |
| Browser profil harian | 19.10b | `@playwright/mcp --extension --browser msedge` dengan Playwright Extension di Edge harian; Edge menolak `--remote-debugging-port` pada profil bawaan; versi `@playwright/mcp` yang dipilih; token ekstensi; hasil tool `personal` dikecualikan dari memori dan pembelajaran | Belum |
