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
- **Run di latar (5.7c):** giliran chat yang sedang berjalan bisa dipindah ke latar tanpa dihentikan. `POST /api/background/adopt` (`routers/background.py` → `background.adopt()` di `services/agent/background.py`) hanya mendaftarkan Run yang sudah hidup sebagai baris `background_runs` kind `bg` (tanpa migrasi), dengan `source_conversation_id` = `conversation_id`. Eksekusi tidak berpindah. Giliran terpindah dikenali dari `conversation_id === source_conversation_id`. Incognito dan side chat ditolak (422 `not_adoptable`).
- **Penjaga percakapan sibuk:** `POST /api/chat/stream` menolak giliran kedua dengan 409 `conversation_busy` selagi Run hidup di percakapan tersimpan (`routers/chat_stream.py`). Incognito dan side chat tidak dijaga. Resume (`routers/chat_resume.py`) sengaja tidak dijaga.
- **Sambung ulang:** membuka ulang percakapan yang gilirannya masih di latar menyambung otomatis ke Run hidup (`findLiveChatTask` / `reattachLiveTask` di `apps/ui/src/lib/chat-store.ts`). Keputusan pemilik; tidak ada dialog.
- **Kuota:** `MAX_ACTIVE` = 3 (`services/agent/background.py`) dibagi antara `/bg`, delegasi, dan giliran yang dipindah.
- **UI:** item menu ⋯ "Run in background" (`apps/ui/src/components/conversation-menu.tsx`) memanggil `moveTurnToBackground()` (`apps/ui/src/lib/chat-store.ts`) langsung tanpa dialog, dinonaktifkan bila tidak ada giliran berjalan. Hasilnya berupa toast undo di kanan bawah (`notify.undo`, `Toaster` di `apps/ui/src/routes/__root.tsx`). Kartu "Moved turn" di inspektur tugas latar (`apps/ui/src/components/inspector/background-tasks-card.tsx`) menandai giliran terpindah.

## 5. Izin
| Kanal | Baca | Tulis file | Shell / hapus / kirim |
|---|---|---|---|
| desktop, web-remote | otomatis | konfirmasi | konfirmasi |
| telegram | otomatis | konfirmasi (tombol) | konfirmasi (tombol) atau nonaktif |

- Setiap persetujuan dicatat di `audit_log` beserta kanalnya. Skill, plugin, dan subagent tidak pernah menambah izin.
- **Jalur file (`permissions.resolve_path`, 14b 3.2, K11)**, urutan mengikat:
  1. Validasi string; `audit.normalize` (symlink/junction diselesaikan, `..` hilang, huruf besar/kecil diabaikan di Windows).
  2. Di dalam folder izin dengan akses cukup: lolos (tulis ke jalur terlindungi = `PermissionDenied`).
  3. Di dalam folder kerja percakapan (`get_work_folder`, `conversation_id` dari `run_context`): lolos, kecuali `forbidden_reason` atau tulis ke jalur terlindungi (`PermissionDenied`). Jalur terlarang tetap terlarang walau di dalam folder kerja. Switch 4d tidak memengaruhi folder kerja.
  4. Switch "akses luar folder" (4d) mati: `PermissionDenied`, tanpa kartu. Bawaannya nyala hanya bila kunci belum pernah disimpan.
  5. Jalur terlarang/terlindungi ditolak; sudah di-grant (sekali / "Allow for this chat", di memori, hilang saat restart): lolos; selain itu `OutsideFolder` dan dispatcher menampilkan kartu.
  - `inside_allowed` (dipakai mode Auto dan `touches_outside`) menghitung folder kerja sebagai "dalam", jadi di sana Auto berjalan tanpa kartu; di luar tetap kartu. Tanpa `conversation_id` atau tanpa folder kerja, hanya folder izin yang berlaku (folder kerja NULL jatuh ke folder izin readwrite pertama).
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
| Google: tool dan kanal Email | 19.6 | Google tidak mendukung DCR, jadi `mcp_oauth.py` tidak bisa masuk langsung; di mana `workspace-mcp` menyimpan refresh token (teks polos di berkas atau bisa dialihkan ke data Works); bagaimana masa berlaku refresh token 7 hari bila consent screen belum dipublikasikan. Rekomendasi awal: satu klien OAuth Desktop milik pemilik, dua grant (tool lewat `workspace-mcp`; kanal lewat grant sempit native `gmail.modify` + `gmail.send` di `secret_store`) | Disetujui 2026-10-29 (§8.1 / §8.2) |
| WhatsApp Web | 19.6 | `neonize` (whatsmeow) vs sidecar Baileys: ketersediaan wheel Windows untuk Python 3.14, ukuran bundel, riwayat rantai pasok; keduanya sebagai proses terpisah dengan protokol JSON-lines, sesi dienkripsi `secret_store`, nomor kedua | Disetujui 2026-10-29 (§8.1 / §8.2) |
| Browser profil harian | 19.10b | `@playwright/mcp --extension --browser msedge` dengan Playwright Extension di Edge harian; Edge menolak `--remote-debugging-port` pada profil bawaan; versi `@playwright/mcp` yang dipilih; token ekstensi; hasil tool `personal` dikecualikan dari memori dan pembelajaran | Belum |

### 8.1 ADR-19.6a: Google (tool lewat workspace-mcp, kanal Email native)
**Status: DISETUJUI pemilik (2026-10-29).** Catatan pelaksanaan 19.7: pengalihan folder kredensial `workspace-mcp` ke data Works ditunda (butuh env non-rahasia per mesin); bawaan `~/.google_workspace_mcp/credentials` dipakai dan risikonya dicatat. Tanggal riset 2026-10-29; hal yang hanya bisa dibuktikan dengan klien OAuth pemilik ditandai **[uji pemilik]**.

**Konteks.** Pemilik memutuskan Gmail/Calendar/Drive lewat Google Workspace MCP (kirim email dan tulis kalender selalu kartu) dan kanal Email lewat Gmail API. Google tidak mendukung Dynamic Client Registration, jadi `mcp_oauth.py` (PKCE + DCR) tidak bisa dipakai apa adanya. Setiap pemasangan harus memakai klien OAuth milik pemilik.

**Temuan riset.**
* `workspace-mcp` 2.2.1 (PyPI, wheel `py3-none-any`, Python >= 3.10, MIT di GitHub; kolom lisensi PyPI kosong), diluncurkan `uvx workspace-mcp`. Stdio didukung; mode OAuth 2.1 mensyaratkan transport HTTP dan tidak dipakai.
* Klien OAuth milik sendiri: `GOOGLE_OAUTH_CLIENT_ID` dan `GOOGLE_OAUTH_CLIENT_SECRET` (atau `GOOGLE_CLIENT_SECRET_PATH` ke `client_secret.json`; env menang).
* Pembatasan: `--tool-tier core|extended|complete`, `--tools <layanan>`, `--read-only`, `--permissions` per layanan, `--disabled-tools`.
* Penyimpanan kredensial: berkas JSON per akun di folder yang bisa dialihkan (`WORKSPACE_MCP_CREDENTIALS_DIR`, nama lama `GOOGLE_MCP_CREDENTIALS_DIR`; bawaan `~/.google_workspace_mcp/credentials`). Nama variabel dibaca dari kode `credential_store.py` salinan komunitas, bukan dokumentasi resmi **[uji pemilik: pastikan variabel ini dihormati oleh 2.2.1]**. Bentuknya **teks polos di disk**, bukan `secret_store`. Mode stateless (tanpa tulis disk) hanya bersama OAuth 2.1/HTTP.
* Masa berlaku refresh token: klien dengan status publikasi **Testing** menerbitkan refresh token yang kedaluwarsa dalam 7 hari. Berstatus **In production**, token tidak punya batas 7 hari, tetapi kedaluwarsa bila tidak dipakai 6 bulan atau dicabut pengguna; scope Gmail (`gmail.modify`, `gmail.send`) bersifat sensitif/terbatas sehingga produksi tanpa verifikasi menampilkan layar "unverified app" dan batas 100 pengguna, yang tidak masalah untuk satu pemilik. Ada laporan komunitas yang bertentangan soal 7 hari setelah publikasi **[uji pemilik: amati token sesudah consent ulang]**.

**Opsi.**
1. *Satu grant, dipakai bersama*: kanal Email memakai token yang sama dengan workspace-mcp. Ditolak: token tool tinggal di berkas teks polos milik proses pihak ketiga dan scope-nya luas (Drive, Docs, Sheets); kanal tidak boleh bergantung padanya.
2. *Dua grant dari satu klien OAuth* (usulan): (a) **tool**: workspace-mcp dengan scope dan tier terbatas, tulis selalu kartu; (b) **kanal**: grant sempit native (`gmail.modify` + `gmail.send`) lewat PKCE loopback (`google_oauth.py`, 19.8), refresh token di `secret_store`, tanpa pustaka tambahan (httpx).
3. *Tanpa tool Google, hanya kanal*: ditolak, bertentangan dengan keputusan pemilik.

**Keputusan yang diusulkan.** Opsi 2.
* Pemilik membuat satu klien OAuth jenis **Desktop app** di Google Cloud dan **mempublikasikan** consent screen (agar token tidak mati tiap 7 hari). `GOOGLE_OAUTH_CLIENT_ID/SECRET` disimpan sebagai rahasia server dan disuntik ke workspace-mcp lewat `env_refs` (`mcp_secrets.py`), tidak pernah ke model atau log.
* Item katalog `workspace-mcp` dipin `uvx workspace-mcp==2.2.1`, tier `core`, dengan `WORKSPACE_MCP_CREDENTIALS_DIR` diarahkan ke folder di data Works (ACL profil pengguna). Risiko minimum `medium`; semua tool tulis (kirim email/draf, tulis kalender, bagikan Drive) **selalu kartu**, tidak pernah Auto, amplop, izin sesi, atau smart approval (19.7).
* Kanal Email (19.8) memakai grant native sendiri; keduanya bisa dicabut terpisah di Google.

**Konsekuensi.** Token tool tetap teks polos di folder data pengguna (risiko diterima, dicatat di panduan keamanan: siapa pun yang membaca profil Windows pemilik bisa membacanya); mitigasi tier `core` dan `--read-only` untuk profil Pemilah inbox. Pemilik harus membuat klien OAuth, mempublikasikan consent screen, dan mengizinkan scope dua kali. Tanpa klien OAuth, 19.7 dan 19.8 tidak bisa diuji live.

**Dependensi baru yang diusulkan.** Hanya `workspace-mcp==2.2.1` (dijalankan `uvx` sebagai proses terpisah, lewat katalog, bukan paket aplikasi). Kanal Email tanpa dependensi baru.

### 8.2 ADR-19.6b: WhatsApp Web
**Status: DISETUJUI pemilik (2026-10-29).**

**Konteks.** Kanal WhatsApp lewat tautan HP (QR). Protokol tidak resmi: nomor bisa diblokir, jadi nomor kedua, mati bawaan, hanya DM, rate limit. Pustaka tidak boleh berjalan di proses agent (invarian 4).

**Temuan riset.**
* `neonize` 0.5.2 (PyPI, 2026-09-21; tag GitHub terbaru 0.6.0 belum ada di PyPI): Apache-2.0, pembungkus Python atas `whatsmeow` (Go, MPL-2.0, aktif: commit terakhir 2026-10-28). Wheel Windows **`py310-none-win_amd64`** (6,9 MB, berisi `neonize-windows-amd64.dll`): tag ABI `none` berarti bisa dipasang di Python 3.14 yang dipakai Works. **Terverifikasi**: `pip download --platform win_amd64 --python-version 3.14` berhasil. Dependensi: httpx, pillow, protobuf, requests, segno (pembuat QR), phonenumbers, python-magic-bin, tqdm, linkpreview.
* `Baileys` (WhiskeySockets, MIT): TypeScript, 7.0.0 masih **rc** (rc14, 2026-07). Butuh runtime Node dan pohon dependensi npm besar, dan bundel installer bertambah.

**Opsi.**
1. *neonize di proses anak Python terpisah* (usulan). Satu paket Python, DLL Go dimuat di proses anak itu saja.
2. *Sidecar Baileys (Node)*. Ditolak untuk sekarang: versi rc, rantai pasok npm lebih panjang, Node tambahan di bundel.
3. *WhatsApp Business Cloud API resmi*. Ditolak: butuh akun bisnis dan nomor terdaftar, bukan "tautkan HP" seperti keputusan pemilik.

**Keputusan yang diusulkan.** Opsi 1.
* `neonize==0.5.2` dipin dengan hash wheel; dipasang ke folder terpisah `whatsapp_sidecar/` (venv/site-packages sendiri) bukan ke venv agent, dijalankan sebagai proses anak yang diawasi dan ikut mati saat aplikasi ditutup. Komunikasi JSON-lines lewat stdin/stdout (pesan masuk, kirim, QR, status); tanpa port jaringan.
* Sesi (berkas SQLite whatsmeow) dienkripsi di `secret_store` / folder data, dibuka hanya oleh proses anak. QR ditampilkan di Settings > Remote.
* Pemisahan jaminan: hanya nomor E.164 di allowlist, hanya DM (grup diabaikan), persetujuan lewat balasan angka (1 setuju, 2 tolak) yang terikat `pending_id` + JID dan berlaku 2 menit (21.8), tanpa Auto, exec hanya lewat kartu persetujuan per aksi, konten masuk ditandai untrusted (invarian 7 dan 8).
* Sebelum 19.9: salin teks lisensi neonize (Apache-2.0) dan whatsmeow (MPL-2.0, DLL dibundel sebagai pustaka tanpa modifikasi) ke `THIRD_PARTY_NOTICES.md`, tambahkan ke `docs/PROVENANCE.md`.

**Konsekuensi.** Bundel installer bertambah sekitar 7 MB plus dependensi Python sidecar. Risiko pemblokiran nomor tetap ada. Jika neonize berhenti dirawat atau wheel hilang, jalan keluarnya Baileys sebagai ADR baru. **[uji pemilik]**: pairing QR dengan nomor kedua pada 19.9.

**Dependensi baru yang diusulkan (baris §3.3).** `neonize==0.5.2` beserta dependensi turunannya (dipin hash) di sidecar WhatsApp.
