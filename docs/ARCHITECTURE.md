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

## 9. ADR Fase 22: katalog model (22.2-e0)
**Status: DISETUJUI pemilik (2026-11-19).** Keputusan akhir dan konsekuensinya di §9.4; §9.1-§9.3 adalah analisis awal (rekomendasi di sana tidak selalu yang dipilih). Rencana: [rencana-fase-22.md](design/rencana-fase-22.md) §5 22.2-e0 dan 22.2-e; K-19 (sumber: OpenRouter dan models.dev), K-9 (model baru tidak masuk rute peran), KI-2 (tabel biaya 14c-3 satu-satunya sumber biaya). 22.2-e di G4 boleh dikerjakan. Tanggal baca: **2026-11-19**. Dokumen ini hanya dokumen: tidak ada kode, tidak ada data katalog yang diunduh, tidak ada kunci yang dipakai.

**Konteks.** Pemilik mengisi harga dan kapabilitas model sendiri (`provider_models.input_usd_per_mtok`, `output_usd_per_mtok`, kemampuan). Model tanpa harga dicatat sebagai token tanpa harga (`unpriced_tokens`; `usage_calls.cost_usd` kosong), jadi tidak masuk biaya. Katalog otomatis mengisi langkah 3 sheet "tambah cepat" dan harga yang masih kosong. Tabel `provider_models` tidak punya kolom asal harga (isian pemilik atau katalog).

### 9.1 Syarat pakai (dibaca 2026-11-19)
**OpenRouter** ([Terms of Service](https://openrouter.ai/terms), [GET /api/v1/models](https://openrouter.ai/docs/api-reference/models/get-models), [API overview](https://openrouter.ai/docs/api-reference/overview)):
* Bagian 7 (Prohibited Conduct) melarang memakai bot atau skrip untuk menyalin informasi Situs atau Layanan, menjual ulang akses API, dan menjual atau mengalihkan akses atau Materials ke pihak lain. Bagian 12: Materials hanya boleh dipakai sesuai izin OpenRouter.
* Halaman syarat tidak menyebut aturan khusus untuk daftar model atau caching, dan tidak ada ketentuan atribusi. Dokumentasi endpoint tidak menyebut batas laju (hanya respons 429) dan tidak menyebut panduan cache.
* Endpoint `GET /api/v1/models` terdokumentasi sebagai bagian API. Spesifikasinya memasang syarat bearer key global dan respons 401, tetapi deskripsi endpoint tidak menyatakan eksplisit apakah kunci wajib. **Belum dipastikan; jangan dianggap publik.**
* Harga: string USD **per token** (`prompt`, `completion`, juga `image`, `request`, `web_search`; ada `discount`). Itu harga lewat OpenRouter, bukan harga langsung provider asal (dokumen resmi menyebut harga mengikuti hitungan token asli model). Kapabilitas: `context_length`, `architecture.input_modalities`, `supported_parameters` (mis. `tools`, `reasoning`). Daftar berhalaman (`limit` bawaan 500, maksimum 1000), hanya modalitas teks bawaan.
* **Tafsir risiko:** satu permintaan terdokumentasi dari klien pengguna sendiri adalah pemakaian API, bukan "scraping". Menyalin daftar itu ke installer yang dibagikan adalah redistribusi yang tidak jelas izinnya. Ini tafsir atas teks, bukan nasihat hukum.

**models.dev** ([situs](https://models.dev), [repo sst/models.dev](https://github.com/sst/models.dev)):
* Repo berlisensi **MIT**. Situs dan README tidak memuat syarat pakai tambahan atau batas laju. Data disumbang komunitas dan dirawat tim SST, jadi akurasi tiap baris tidak dijamin.
* Endpoint data: `https://models.dev/api.json` (tipe khusus dihilangkan bawaan; `?type=all` untuk semua), juga `models.json` dan `catalog.json`. Ada endpoint eksperimental v2 yang tidak dipakai.
* Harga: `cost.input`, `cost.output` dan opsional `cost.reasoning`, `cost.cache_read`, `cost.cache_write`, semuanya **USD per juta token**, per provider. Batas: `limit.context`, `limit.input`, `limit.output`; juga `modalities`, `tool_call`, `reasoning`, `status`. Satuan sama dengan kolom Works.
* Lisensi MIT mengizinkan menyertakan salinan, dengan teks lisensi di `THIRD_PARTY_NOTICES.md` dan baris di [PROVENANCE.md](PROVENANCE.md).
* Ukuran kedua berkas **belum diukur** (tidak diunduh, sesuai batas tugas). Perkiraan, belum diverifikasi: satu sampai beberapa MB mentah per sumber, jauh lebih kecil bila dipangkas ke bidang yang dipakai. 22.2-e mengukurnya dan mencatat angkanya di PR.

### 9.2 Opsi dan keputusan terbuka
Tiap keputusan: pilihan pertama = rekomendasi.

**D-1. Kapan katalog disegarkan.**
1. *Manual saja* (rekomendasi): tombol Refresh di kartu Model catalog, dan sekali saat sheet tambah-cepat dibuka tanpa salinan bila pemilik menekan "Load catalog". Tanpa timer, tanpa lalu lintas latar, sesuai mockup. Alasan: permintaan hanya saat pemilik meminta, risiko syarat OpenRouter terkecil, tidak ada jadwal baru yang perlu pemilik tahu.
2. Manual + otomatis paling sering sekali sehari saat aplikasi dibuka bila salinan lebih tua dari 7 hari. Mati bawaan, sakelar di kartu.
3. Terjadwal harian lewat penjadwal Works. Ditolak: lalu lintas tanpa ajakan pemilik, dan jadwal itu ikut kena K-14 (henti darurat).

**D-2. Apakah snapshot ikut installer.**
1. *Tidak ada snapshot* (rekomendasi). Pemasangan baru tanpa jaringan: katalog kosong, langkah 3 sheet menampilkan "No price" dan pemilik mengisi sendiri; kartu menulis "Not loaded yet". Alasan: tidak ada harga basi di rilis, tidak ada soal redistribusi OpenRouter, installer tidak bertambah.
2. Snapshot models.dev saja, dipangkas ke bidang yang dipakai, ikut installer (MIT, dengan notices dan PROVENANCE). Bertambah beberapa ratus KB sampai beberapa MB (belum diukur). Harga di dalamnya menua sejak tanggal rilis; kartu wajib menampilkan tanggal snapshot.
3. Snapshot kedua sumber. Ditolak: butuh izin tertulis OpenRouter untuk redistribusi.

**D-3. Aturan bila dua sumber beda harga.** Prinsip: harga mengikuti jalur penagihan. Selalu: isian manual pemilik menang atas katalog.
1. *Sumber mengikuti penyedia* (rekomendasi): untuk provider yang `base_url`-nya OpenRouter dipakai harga OpenRouter (itu yang ditagih); untuk provider lain dipakai entri models.dev milik provider yang sama; entri provider lain tidak dipakai untuk mengisi. Harga tidak dirata-rata dan tidak ada tebakan lintas provider. Bila entri tidak ada: "No price". Kartu dan sheet menyebut sumber ("OpenRouter price, not direct" / "models.dev").
2. models.dev selalu didahulukan, OpenRouter hanya mengisi yang kosong. Lebih sederhana, tetapi salah bagi pemakai OpenRouter.
3. Tampilkan kedua harga dan minta pemilik memilih per model. Ditolak untuk sekarang: terlalu banyak keputusan di sheet (KU-1).

**D-4. Bentuk cache lokal dan "harga manual menang".** `provider_models` tidak membedakan isian manual dan katalog.
1. *Berkas JSON di data dir; harga katalog tidak pernah ditulis ke `provider_models`* (rekomendasi): `<data>/model_catalog/{openrouter,models_dev}.json` berisi hanya bidang yang dipakai, plus `meta`: `source_url`, `fetched_at` (UTC), `sha256`, `schema_version`, `count`, `status`. Ditulis atomik (berkas sementara lalu rename); salinan rusak atau tidak lolos skema ditolak dan salinan lama dipertahankan. Harga efektif = isian pemilik bila ada, bila kosong baru katalog, dihitung saat dibaca. Tanpa migrasi, tanpa risiko menimpa isian manual. Kekurangan: `provider_router` harus memeriksa katalog ketika harga kosong.
2. Kolom `price_source` di `provider_models` (migrasi; nomor diambil saat irisan mulai), katalog menulis harga ke tabel. Lebih mudah dikueri, tetapi harga tersalin menjadi basi tanpa terlihat.
3. Cache di tabel SQLite terpisah tanpa menulis ke `provider_models`. Setara opsi 1 tetapi memerlukan migrasi.

**D-5. Pengaruh pada Usage dan batas belanja 22.6-d.**
1. *Biaya dari harga katalog ikut dihitung dan tercatat saat panggilan terjadi; riwayat tidak ditulis ulang* (rekomendasi). Panggilan yang sudah tercatat tanpa harga (`cost_usd` kosong) tetap kosong. Menyegarkan katalog hanya memengaruhi panggilan sesudahnya. Pane Usage menampilkan satu catatan "Some prices come from the model catalog (estimates)" bila ada model yang harganya dari katalog; tanpa kolom baru di `usage_calls`. 22.6-d membaca `usage_calls.cost_usd` apa adanya (KI-2), jadi model berharga katalog ikut menghitung batas bulanan. Alasan: tanpa itu, model tanpa harga lolos dari batas (K-17) tanpa disadari.
2. Katalog hanya untuk tampilan harga di sheet dan tidak memengaruhi biaya: biaya tetap hanya dari harga isian pemilik. Batas 22.6-d tidak melihat model tanpa harga; Usage tetap menampilkan token tanpa harga. Aman dari harga salah, tetapi batas bisa bocor.
3. Katalog memengaruhi biaya dan tiap baris `usage_calls` diberi tanda asal harga (migrasi kolom). Paling akurat, paling mahal.

**D-6. Perilaku luring dan galat (satu pendekatan, disetujui bersama ADR ini).**
* Refresh gagal (tanpa jaringan, 401, 429, batas waktu, respons terlalu besar, JSON rusak): status kartu "Refresh failed; using the copy from <tanggal>"; salinan terakhir tetap dipakai; tidak ada percobaan ulang otomatis; chat, sheet, dan Usage tidak pernah diblokir katalog. Kode galat dari klien (`not_reachable`, `key_rejected`, `rate_limited`, `invalid_catalog`), teks dibuat UI (K6).
* Panggilan lewat penjaga `url_fetch` yang dipakai probe (22.2-b): HTTPS, batas waktu 15 detik, tanpa pengalihan lintas host, badan dibatasi (usulan 8 MB per sumber), tanpa kunci ke models.dev. Ke OpenRouter dikirim **tanpa kunci**; bila 401, OpenRouter dilewati dan kartu menyebutnya, models.dev tetap jalan. Mengirim kunci OpenRouter milik pemilik hanya bila pemilik memilihnya (tidak bawaan).
* Nilai harga tidak valid (negatif, bukan angka, NaN, `-1` untuk model router OpenRouter) = "No price". Konversi OpenRouter dari USD per token ke per juta token dengan aritmetika desimal.
* Salinan lebih tua dari 30 hari diberi lencana "Old" di kartu; tetap dipakai.

### 9.3 Konsekuensi
* Dengan semua rekomendasi: tanpa migrasi, tanpa dependensi baru, installer tidak berubah, nol lalu lintas latar. 22.2-e menjadi `model_catalog.py` (unduh, validasi, cache, hitung harga efektif) + kait kecil di `provider_router` untuk harga kosong + kartu dan sheet.
* Pemilik perlu tahu: harga OpenRouter adalah harga lewat OpenRouter; harga models.dev dari komunitas dan bisa tertinggal. Keduanya perkiraan, bukan tagihan.
* Satu verifikasi hidup tersisa untuk 22.2-e atas persetujuan pemilik: apakah `GET /api/v1/models` menjawab tanpa kunci. Uji otomatis memakai transport palsu.
* Risiko syarat OpenRouter ada pada tafsir "scraping" (bagian 7). Refresh manual dari mesin pemilik satu kali per klik adalah pemakaian terkecil yang masih memenuhi K-19; bila pemilik ingin kepastian, tanyakan ke OpenRouter sebelum memilih D-1 opsi 2.

### 9.4 Diputuskan (pemilik, 2026-11-19) dan konsekuensinya
Dicatat kata per kata dari pemilik lewat sesi koordinator. Tulisan di bawah hanya menurunkan konsekuensi; tidak mengubah keputusan.

| ID | Diputuskan |
|---|---|
| D-1 | Manual + harian saat aplikasi dibuka, bila salinan lebih tua dari 24 jam. |
| D-2 | **Diubah pemilik:** installer hanya membawa snapshot models.dev (MIT). Data OpenRouter diambil lewat Refresh dari mesin pemilik; tidak dikemas. |
| D-3 | Sumber harga dipilih per model di UI. |
| D-4 | JSON di folder data, tanpa migrasi; harga katalog tidak ditulis ke `provider_models`. |
| D-5 | Tanda sumber harga per baris usage, dengan migrasi. |
| D-6 | Setuju: salinan terakhir dipakai, tanpa retry otomatis, tanpa kunci OpenRouter bawaan. |

**Konflik D-2 dengan syarat OpenRouter: SELESAI (pemilik memilih opsi (b), 2026-11-19).** ToS OpenRouter (dibaca ulang 2026-11-19) tidak memberi izin tertulis untuk menyalin data `/api/v1/models` ke installer (§7 butir 4, 5, 14; §12 Materials; tidak ada lisensi publik atas keluaran API). Dengan keputusan baru installer tidak memuat data OpenRouter sama sekali, jadi konflik itu tidak berlaku. Yang tersisa: Refresh dari mesin pemilik (D-1) tetap satu permintaan terdokumentasi, dan pengulangan harian otomatis sedikit lebih dekat ke "skrip" daripada klik manual; risiko diterima, dan berhenti bila OpenRouter mengembalikan 429 atau 403 (tanpa retry, D-6). Bukan nasihat hukum.
* ToS §7 butir 5 melarang memakai bot atau skrip untuk menyalin informasi Situs atau Layanan; butir 4 melarang menjual ulang akses API; butir 14 melarang menjual atau mengalihkan akses. §12 mendefinisikan Materials sebagai antarmuka, desain, kompilasi, informasi, data, kode Layanan, melarang memakainya kecuali diizinkan OpenRouter, dan menyatakan semuanya milik OpenRouter atau pemberi lisensinya.
* ToS tidak membahas penyebaran daftar model atau harga dan tidak memberi lisensi kepada publik atas keluaran API. Data `/api/v1/models` bisa termasuk "information, data" pada Materials; teksnya tidak menyatakan begitu. Jadi izin menyalin data itu ke installer **tidak ada** secara tertulis. Satu permintaan dari klien pengguna sendiri (D-1) jauh lebih aman daripada mengemas dan menyebarkan salinan ke semua pemasang.
* Bila snapshot OpenRouter tetap dikemas, pilihan yang diajukan sebagai pengurang risiko (untuk dipilih pemilik, bukan diputuskan di sini): (a) minta izin tertulis OpenRouter dulu; (b) kemas hanya models.dev (MIT, jelas) dan ambil OpenRouter lewat Refresh saja; (c) kemas OpenRouter terpangkas ke id, konteks, dan harga tanpa deskripsi atau benchmark, dengan tanggal dan kalimat "price via OpenRouter" di UI. Ini bukan nasihat hukum.
* Konflik lebih kecil pada D-1: Refresh harian otomatis dari mesin pemilik tetap satu permintaan terdokumentasi, tetapi pengulangan otomatis lebih dekat ke "skrip" daripada klik manual. Risiko diterima; berhenti segera bila OpenRouter mengembalikan 429 atau 403 (tidak ada percobaan ulang, sesuai D-6).

**Konsekuensi ukuran installer (D-2).** Hanya snapshot models.dev yang ikut. Ukurannya belum diukur (tidak diunduh). Perkiraan belum terverifikasi: sekitar 100 sampai 500 KB setelah dipangkas ke bidang yang dipakai dan dikompres; 22.2-e mengukur dari hasil nyata dan menulis angka di PR (bila lebih dari 5 MB, berhenti dan lapor). Snapshot menua sejak rilis: kartu menampilkan tanggal snapshot dan lencana "Old" (> 30 hari). Butuh teks MIT models.dev di `THIRD_PARTY_NOTICES.md` dan baris di [PROVENANCE.md](PROVENANCE.md). Pemasang pertama tanpa jaringan punya harga models.dev dari snapshot; harga OpenRouter baru ada setelah Refresh pertama. Cache OpenRouter hanya hidup di data dir mesin pemilik.

**Konsekuensi migrasi (D-5 dan D-4).** D-5 butuh **satu migrasi**: kolom asal harga di `usage_calls` (nama dan nilai ditetapkan 22.2-e; usulan `price_source` dengan nilai `manual`, `openrouter`, `models_dev`, `none`, bawaan `none`, `NOT NULL`, baris lama tetap `none`). Nomor migrasi diambil saat irisan mulai (terakhir diketahui di rencana: `0076`; hanya angka kosong berikutnya). Ini mengubah kalimat "Tanpa migrasi kecuali 22.2-e memutuskan lain" di §5 22.2: **22.2-e sekarang memuat satu migrasi**. D-4 tetap tanpa migrasi untuk katalognya sendiri (cache berkas, harga tidak ditulis ke `provider_models`); kedua keputusan tidak bertabrakan, karena migrasi D-5 hanya menambah kolom pencatat di `usage_calls`. Migrasi, seperti 14c-3, memerlukan persetujuan skema oleh pemilik (BERHENTI) dan uji migrasi pada salinan, bukan database nyata. Bentuk hitungan 22.6-d tidak berubah: tetap membaca `usage_calls.cost_usd` (KI-2); kolom baru hanya untuk keterangan di Usage, dan Usage bisa menandai total "termasuk perkiraan" dari baris bertanda `openrouter` atau `models_dev`.

**D-4 versus D-3: di mana pilihan per model disimpan. DIPUTUSKAN pemilik:** tabel `app_settings` (migrasi `0012`), satu kunci per model, mis. `catalog_price_source:<provider_id>:<model_id>`, nilai `manual` | `openrouter` | `models_dev`. Tanpa migrasi, ikut cadangan database, dan tidak melanggar D-4 (harga katalog tetap tidak ditulis ke `provider_models`). Aturan efektif: pilihan pemilik per model; bila belum dipilih, bawaan = aturan D-3/1 lama (OpenRouter untuk provider OpenRouter, selain itu models.dev) dengan isian manual selalu menang; pemilih hanya menawarkan sumber yang punya entri untuk model itu (OpenRouter hanya bila sudah pernah di-Refresh, karena tidak ada snapshotnya). Pilihan dibaca saat panggilan oleh `provider_router`, jadi `price_source` di `usage_calls` selalu mencerminkan pilihan saat itu.

**Konsekuensi UI dari D-3. DIPUTUSKAN pemilik:** mockup pemilih sumber per model dibuat saat 22.2-e mulai, sebelum kode UI; lalu 22.2-e berhenti menunggu persetujuan pemilik atas mockup itu. Pemilih belum ada di mockup sekarang (hanya Refresh di kartu Model catalog dan harga di langkah 3 sheet). Aturan: satu kontrol per baris model, paling banyak dua tombol per baris, sisanya menu ⋯ (KU-1). Teks sumber harga: "OpenRouter price, not direct" dan "models.dev".

**Konsekuensi D-1.** Pemeriksaan umur salinan terjadi sekali saat aplikasi dibuka; gagal diam-diam (kartu menampilkan status, tidak ada dialog dan tidak memblokir). Berlaku K-14 (henti darurat): pemeriksaan harian tidak berjalan saat henti darurat aktif. Perlu sakelar "Refresh automatically" di kartu (bawaan mengikuti keputusan pemilik: aktif).

**Daftar sisa: tidak ada keputusan terbuka untuk memulai 22.2-e.** Titik berhenti di dalam 22.2-e (diputuskan pemilik 2026-11-19):
1. Mockup pemilih sumber per model dibuat di awal 22.2-e; 22.2-e berhenti menunggu persetujuan pemilik atas mockup sebelum kode UI.
2. Skema migrasi `usage_calls.price_source` disetujui pemilik saat 22.2-e berhenti untuk skema.
3. Ukuran snapshot models.dev diukur dan dilaporkan di PR 22.2-e.
4. Verifikasi hidup tunggal atas izin pemilik: apakah `GET /api/v1/models` menjawab tanpa kunci (uji otomatis memakai transport palsu).

## 10. ADR Fase 25d.4: Masuk Google untuk Drive di Electron
**Status: MENUNGGU KEPUTUSAN PEMILIK (spike 2026-11-28).** Rujukan rencana: [rencana-fase-25d.md](design/rencana-fase-25d.md) (irisan 25d.4–25d.6, keputusan KD-1). Ringkasan percobaan dan bukti empiris Electron 44.9.2: [fase-25d-4.md](status/fase-25d-4.md) dan `docs/status/komparasi/bukti/fase-25d-4/`. Dokumen ini hanya dokumen keputusan; kode spike tidak dimasukkan ke repo.

**Konteks.** Pemilik memutuskan memulihkan fitur Google Drive (upload berkas dari Drive di menu Attach + Save to Google Drive dan pilih folder tujuan di SaveMenu) dari riwayat git Works (`39a0ba67^:apps/ui/src/lib/files/`). Kode lama berasal dari web SPA yang memakai Google Identity Services (GIS) token client + Google Picker di renderer dengan variabel build `VITE_GOOGLE_*`. Di aplikasi desktop Electron Works, halaman UI disajikan lewat protokol kustom `app://works` (`apps/desktop/src/main.mjs`), dilindungi CSP ketat (`apps/desktop/src/csp.mjs`), `Referrer-Policy: no-referrer` (`apps/desktop/src/static-files.mjs`), dan `setWindowOpenHandler` yang menolak semua popup `window.open` lalu mengalihkan URL `https://` ke browser sistem (`shell.openExternal`). Sementara itu, backend sudah memiliki alur OAuth 2.0 Desktop app dengan PKCE + pendengar loopback `127.0.0.1` untuk kanal Email (`services/agent/google_oauth.py`, ADR-19.6a).

### 10.1 Bukti empiris spike (Electron 44.9.2 / Chromium 152, 2026-11-28)
Uji dijalankan tanpa kredensial rahasia pemilik (memakai nilai sintetis untuk melihat respons protokol, CSP, popup, dan validasi awal server Google). Seluruh keluaran tersimpan di `docs/status/komparasi/bukti/fase-25d-4/electron-spike-report.json` beserta tangkapan layar.

1. **Pilihan (a) — GIS token client + Picker di renderer `app://works` gagal pada 4 lapisan berturut-turut:**
   * **Lapisan CSP (`apps/desktop/src/csp.mjs`, bukti A1):** CSP Works (`script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self' <backend> https://cdn.jsdelivr.net/pyodide/`, `frame-src 'self' blob: data: about:`) memblokir pemuatan `https://accounts.google.com/gsi/client`, `https://apis.google.com/js/api.js`, dan `fetch` ke `https://www.googleapis.com/drive/v3/...`. Header `Referrer-Policy: no-referrer` (`static-files.mjs:59`) juga menghilangkan header `Referer` yang dipakai pembatasan *HTTP referrer* kunci API Google Cloud.
   * **Lapisan `setWindowOpenHandler` (`apps/desktop/src/main.mjs:154-157`, bukti A2a):** Saat CSP dilonggarkan sementara, GIS memanggil `window.open("https://accounts.google.com/o/oauth2/v2/auth?...&origin=app://works&ss_domain=app://works&redirect_uri=gis_transform&display=popup&response_type=token&response_mode=form_post")`. Karena Works mengembalikan `{ action: "deny" }`, GIS langsung gagal dengan `error_callback({ type: "popup_failed_to_open", message: "Failed to open popup window" })`. Membuka URL itu di browser sistem via `shell.openExternal` tidak bisa mengembalikan token karena GIS popup bergantung pada `window.opener` / `postMessage`.
   * **Lapisan validasi protokol Google (`accounts.google.com`, bukti A2b):** Bahkan ketika popup `BrowserWindow` dipaksa `{ action: "allow" }`, server nyata `accounts.google.com` langsung menolak permintaan pada validasi pertama (sebelum memeriksa apakah `client_id` ada) dengan redirect `invalid_request` — *"You can't sign in to this app because it doesn't comply with Google's OAuth 2.0 policy for keeping apps secure... https://developers.google.com/identity/protocols/oauth2/policies#secure-response-handling"* dengan parameter ditolak **`origin = app://works`**. Selain itu, Google Cloud Console tidak menerima skema kustom `app://works` pada *Authorized JavaScript origins* maupun *HTTP referrers*, dan Google memblokir OAuth interaktif di embedded webview/Electron (RFC 8252, `403 disallowed_useragent` untuk klien nyata).
   * **Lapisan Google Picker iframe (`docs.google.com/picker`, bukti A3a & A3b):** `PickerBuilder` di `app://works` menyusun iframe `https://docs.google.com/picker?...&origin=app%3A%2F%2Fworks&parent=app%3A%2F%2Fworks%2Ffavicon.ico` (ditolak HTTP `403` dan skema `app://` tidak valid sebagai origin Picker). Dari bukti A3a/A3b juga terlihat bahwa SDK Picker secara internal menyisipkan `oauth_token` ke query string URL iframe `docs.google.com/picker`.
   * **Kesimpulan (a):** Tidak layak di Electron Works tanpa merombak cara penyajian UI dari `app://works` ke server HTTP loopback lokal, melonggarkan CSP untuk skrip/iframe pihak ketiga Google, membuka popup Electron, dan memalsukan User-Agent (melanggar kebijakan OAuth Google dan melemahkan model keamanan Electron Works).

2. **Pilihan (b) — OAuth loopback lewat backend (`google_oauth.py`, klien Desktop app) + temuan kritis scope `drive.file`:**
   * **Alur login sudah terbukti di Works:** `services/agent/google_oauth.py` memakai OAuth 2.0 Desktop app + PKCE S256 + pendengar loopback `http://127.0.0.1:<port>/callback` sekali pakai ber-`state` (36/36 uji unit lulus: `test_email_gateway` 26/26, `test_oauth_admin_proses_21_6_11` 10/10). `window.open(auth_url)` sudah ditangani secara aman oleh `setWindowOpenHandler` Works lewat `shell.openExternal` ke browser sistem (patuh RFC 8252, tanpa popup Electron dan tanpa perubahan `main.mjs`).
   * **Kendala keras scope `drive.file` vs UI daftar berkas sendiri:** Sesuai dokumentasi resmi Google Drive API, scope non-sensitif `https://www.googleapis.com/auth/drive.file` **hanya** memberi akses pada berkas/folder yang dibuat oleh Works atau yang **dipilih secara eksplisit oleh pengguna lewat Google Picker** (dengan `appId` = nomor proyek Google Cloud yang sama dengan klien OAuth). Jika Works membangun UI daftar berkas sendiri (`GET /drive/v3/files`) tanpa Picker:
     * dengan scope `drive.file` saja → berkas dan folder existing pemilik di Drive **tidak muncul**, sehingga fitur "upload berkas dari Google Drive" dan "pilih folder tujuan existing" tidak bisa bekerja;
     * agar berkas/folder existing muncul di UI buatan sendiri → wajib naik ke scope **Restricted** (`drive.readonly` + `drive.file`, atau `drive` penuh), yang memberi Works akses baca ke seluruh Google Drive pemilik dan bertentangan dengan syarat *"scope `drive.file` saja"* di rencana 25d.5.
   * **Implikasi untuk Picker pada opsi (b):** Karena login OAuth terjadi di browser sistem (bukan di Chromium Electron), profil Chromium Electron tidak memiliki cookie sesi Google (`SID`/`HSID`) dan membatasi third-party cookie pada iframe `docs.google.com/picker`, sehingga menampilkan iframe Picker di dalam Electron (`b2`) berisiko tinggi terkena `401` atau layar "Sign in" buntu. Sebaliknya, membuka halaman Picker lokal sekali pakai di **browser sistem** lewat loopback `http://127.0.0.1:<port>/picker` (`b1`) memanfaatkan sesi Google pemilik yang sudah aktif di browser sistem, mempertahankan scope **`drive.file` saja**, dan menjaga CSP `script-src`/`frame-src` Electron tetap ketat tanpa skrip eksternal Google.

### 10.2 Perbandingan pilihan (a) vs (b) untuk keputusan pemilik
| Aspek | (a) GIS + Picker di renderer (`app://works`) | (b1) OAuth loopback + Picker di browser sistem *(Rekomendasi)* | (b2) OAuth loopback + Picker di iframe/jendela Electron | (b3) OAuth loopback + UI daftar berkas sendiri (tanpa Picker) |
|---|---|---|---|---|
| **Jalan di `app://works`?** | **Tidak.** Ditolak Google (`invalid_request`, `origin=app://works`), popup diblokir Works, CSP memblokir skrip | **Ya.** Login dan Picker berjalan di browser sistem lewat loopback `127.0.0.1` | Perlu halaman/iframe perantara `http://127.0.0.1:<port>` | **Ya.** Semua UI di React/Electron |
| **Kepatuhan OAuth Google (RFC 8252)** | **Melanggar** (embedded webview / `disallowed_useragent`) | **Patuh penuh** (browser sistem + Desktop app + PKCE loopback) | Patuh untuk login; iframe Picker tetap di Chromium Electron | **Patuh penuh** |
| **Perubahan CSP Electron (`csp.mjs`)** | Besar (`script-src`, `connect-src`, `frame-src` ke Google + buka popup) | **Nol** (jika Drive REST lewat proxy backend) atau minimal hanya `connect-src https://www.googleapis.com` (jika langsung dari renderer) | Sedang (`script-src`, `frame-src` ke `apis.google.com` & `docs.google.com` di jendela/iframe Picker) | **Nol** (proxy backend) atau hanya `connect-src https://www.googleapis.com` |
| **Scope Google** | `drive.file` saja | **`drive.file` saja** (non-sensitive, least privilege) | `drive.file` saja | **Harus naik ke `drive.readonly` + `drive.file` (atau `drive`)** agar bisa melihat berkas/folder existing (Restricted scope) |
| **Pilih berkas & folder existing** | Tidak jalan di Electron | **Ya** (berkas Docs/Sheets/Slides/PDF/gambar & folder existing) | Rawan gagal `401` / minta Sign-in karena Electron tanpa cookie Google | **Tidak** jika `drive.file` saja; **Ya** hanya jika naik ke `drive.readonly`/`drive` |
| **Kunci yang dibutuhkan** | Web Client ID + Drive API Key + Picker API Key + App ID (`VITE_*`, tidak cocok untuk `app://`) | Desktop Client ID & Secret (bisa pakai ulang klien Email) + Picker API Key + App ID | Sama dengan (b1) | Hanya Desktop Client ID & Secret (tanpa Picker API Key & App ID) |
| **Pengalaman pengguna (UX)** | Gagal di desktop | Membuka 1 tab browser sistem saat pilih berkas / ganti folder; *Save to Drive* ke folder tersimpan langsung tanpa buka browser | Tetap di dalam jendela Works bila cookie tidak menolak | Paling mulus (100% modal dalam Works, tanpa tab browser) |
| **Risiko utama** | Tidak bisa bekerja tanpa merusak keamanan Electron | Tab browser singkat saat pilih berkas; butuh uji live HTTP referrer `127.0.0.1` pada Picker API Key | Risiko tinggi `401`/Sign-in loop di Electron tanpa cookie Google; relaksasi CSP | Melanggar syarat scope `drive.file` saja; Works memegang izin baca seluruh Drive |

### 10.3 Rekomendasi arsitektur (Pilihan b1)
Rekomendasi: **Pilihan (b1) — OAuth loopback Desktop app lewat backend + Google Picker di browser sistem (halaman loopback sekali pakai)**, dengan pemisahan grant dari Gmail dan konfigurasi lewat **Settings** (bukan env build maupun repo).

* **Pemisahan grant (mengikuti prinsip ADR-19.6a):**
  * Memakai ulang mekanisme `google_oauth.py` (PKCE S256, pendengar loopback `127.0.0.1:<port>/callback`, timeout 5 menit, `state` sekali pakai).
  * Grant Drive memakai **refresh token terpisah** (`drive_refresh_token`) dengan scope **`https://www.googleapis.com/auth/drive.file` saja**, terpisah dari grant Gmail (`gmail_refresh_token`, scope `gmail.modify` + `gmail.send`), meskipun OAuth Client ID/Secret tipe **Desktop app** dapat dipakai ulang dari proyek Google Cloud yang sama. Dengan demikian, token akses Drive tidak pernah membawa izin baca/kirim Gmail dan kedua koneksi bisa dicabut terpisah.
* **Tempat token dan batas keamanan:**
  * **Refresh token:** hanya di `secret_store` (`drive_refresh_token`, terenkripsi Fernet dengan master key di Windows Credential Manager). Tidak pernah ke `localStorage`, `sessionStorage`, log, `audit_log`, backup database, atau respons API. Nama rahasia Drive (`drive_*`, `google_drive_*`) dilarang dipetakan ke `env_refs` server MCP atau skill (sama seperti `gmail_*`).
  * **Access token:** hanya di memori proses (TTL ~1 jam, dibuang saat disconnect atau aplikasi berhenti).
    * **Varian eksekusi Drive REST (untuk dipilih di D-2):** (1) **Proxy di backend FastAPI** *(rekomendasi keamanan)* — backend mengunduh/mengekspor/mengunggah ke `www.googleapis.com/drive/v3` sehingga access token tidak pernah masuk ke renderer dan CSP `connect-src` tidak berubah; atau (2) **Renderer memanggil Drive REST langsung** (mempertahankan `drive-api.ts` dari `39a0ba67^`) — endpoint desktop-only mengembalikan `{ access_token, expires_in }` jangka pendek hanya ke memori modul renderer, menambah `connect-src https://www.googleapis.com` di `csp.mjs`.
    * **Penyerahan token ke sesi Picker loopback (`b1`):** halaman `http://127.0.0.1:<port>/picker?nonce=<once>` mengambil `{ access_token, picker_api_key, app_id }` lewat `POST` sekali pakai ber-nonce (bukan query string halaman lokal agar tidak masuk riwayat browser), lalu mengirim balik hanya metadata pilihan `{ id, name, mimeType }` ke loopback dan mematikan pendengar segera setelah selesai atau timeout.
  * **Preferensi folder tujuan:** hanya `{ id, name }` folder (bukan token), disimpan di `localStorage` (`works.drive.folder`, seperti `folder-pref.ts` lama) atau `app_settings`.
  * **Batas remote:** semua rute OAuth/konfigurasi/token/proxy Drive **tidak masuk** `remote_access.ALLOWED` (hanya tersedia di aplikasi desktop lokal; di `web-remote` pilihan Drive disembunyikan).
* **Kunci yang dibutuhkan dan cara memasukkannya (Settings, bukan repo / bukan env build):**
  * Tidak ada kunci di repo dan tidak memakai `VITE_*` build-time env (Works adalah aplikasi desktop lokal satu pengguna yang memakai proyek Google Cloud milik pemilik sendiri; nilai `VITE_*` tertanam di bundel statis dan tidak bisa diubah tanpa build ulang).
  * Semua kunci dimasukkan lewat **Settings** (bagian Google Drive):
    1. **OAuth Client ID** dan **OAuth Client Secret** (tipe *Desktop app*, disimpan terenkripsi di `secret_store`; opsional otomatis memakai ulang klien Desktop app dari pengaturan Email jika sudah diisi).
    2. **Google Picker API Key** (API restriction: *Google Picker API*; Website restriction: `http://127.0.0.1/*` atau port loopback tetap + `https://docs.google.com/*`; disimpan di `secret_store`).
    3. **Google App ID** (nomor proyek Google Cloud numerik yang sama dengan OAuth Desktop client, wajib agar grant `drive.file` aktif untuk berkas yang dipilih di Picker; non-rahasia, disimpan di `app_settings`).
    4. *(Catatan: `VITE_GOOGLE_API_KEY_GOOGLEDRIVE` dari kode lama tidak wajib karena panggilan Drive REST v3 sudah diautentikasi dengan OAuth Bearer token dari proyek yang sama).*
  * Bila konfigurasi belum lengkap, menu Google Drive di Attach dan SaveMenu disembunyikan tanpa galat (`isDriveConfigured()` / `isPickerConfigured()`).

### 10.4 Risiko, batasan, dan verifikasi `[uji pemilik]`
* **Masa berlaku refresh token 7 hari (Testing vs In production):** seperti ADR-19.6a, consent screen proyek Google Cloud pemilik harus berstatus **In production** agar refresh token tidak mati tiap 7 hari. Scope `drive.file` bersifat non-sensitif (tidak memicu verifikasi berat seperti `drive.readonly`), meski layar "unverified app" tetap bisa muncul bila aplikasi belum diverifikasi publik — wajar untuk pemakaian pribadi satu pemilik.
* **Token di URL iframe Google Picker SDK:** bukti spike A3a/A3b menunjukkan `gapi` Picker secara internal menempatkan `oauth_token` pada query string iframe `https://docs.google.com/picker?...&oauth_token=...`. Risiko ini inheren pada Google Picker SDK; dimitigasi karena token berumur pendek (≤ 1 jam), scope hanya `drive.file` (tanpa Gmail), dan tidak masuk riwayat halaman utama browser (hanya sub-iframe).
* **Pembatasan HTTP referrer vs port loopback acak `[uji pemilik]`:** di awal 25d.5 perlu satu uji live dengan proyek Google Cloud pemilik untuk memastikan apakah *Website restriction* `http://127.0.0.1/*` menerima port ephemeral atau perlu satu port loopback tetap (mis. `127.0.0.1:48921` dengan fallback) untuk halaman Picker, sekaligus memastikan token Desktop app + `setAppId` + `setDeveloperKey` membuka akses `drive.file` pada berkas/folder yang dipilih.
* **UX pindah tab saat memilih berkas/folder (`b1`):** setiap klik *Attach from Google Drive* atau *Change destination folder…* membuka tab browser sistem sebentar lalu kembali ke Works. Aksi *Save to Google Drive* ke folder tujuan yang sudah diingat berjalan langsung tanpa membuka browser.
* **Tidak tersedia di `web-remote`:** hanya berjalan di aplikasi desktop lokal (selaras batas `remote_access.py`).

### 10.5 Keputusan terbuka untuk pemilik (sebelum 25d.5 dimulai)
Pilihan pertama di tiap butir adalah rekomendasi:
* **D-1 (Jalur masuk & pemilih berkas):**
  1. *(Rekomendasi)* **(b1) OAuth loopback Desktop app + Google Picker via halaman loopback di browser sistem** — scope `drive.file` saja, nol relaksasi `script-src`/`frame-src` Electron, memanfaatkan sesi Google browser sistem.
  2. **(b3) OAuth loopback Desktop app + UI daftar berkas sendiri di modal Works** — 100% di dalam jendela Works dan tanpa Picker API Key/App ID, tetapi **mewajibkan naik scope** ke `drive.readonly` + `drive.file` (atau `drive`) agar bisa memilih berkas/folder existing.
  3. **(b2) OAuth loopback Desktop app + Google Picker di jendela/iframe Electron (`http://127.0.0.1:<port>`)** — tetap di dalam Electron, tetapi butuh relaksasi CSP dan berisiko tinggi `401`/Sign-in karena profil Electron tanpa cookie Google (wajib uji live dulu).
* **Revisi D-1 (2026-11-28, 25d.5b, keputusan pemilik opsi A; dikembalikan ke b1 pada 2026-12-01 via `fix-picker-drive-modal`):** halaman Picker loopback sempat dicoba di jendela modal Electron (`apps/desktop/src/drive-picker.mjs`). Uji live pemilik dan audit empiris 2026-12-01 (`docs/status/fix-picker-drive-modal.md`) mengonfirmasi risiko yang dicatat: tanpa cookie sesi Google di partisi Electron, iframe `docs.google.com/picker` meminta Sign-in (dan klik Sign-in dilempar ke Edge oleh `setWindowOpenHandler`), sementara Google menurunkan/memblokir login akun di browser tertanam Electron (`WebLiteSignIn`/CAPTCHA, RFC 8252) tanpa pemalsuan User-Agent. Karena itu jalur resmi dikembalikan ke **D-1 b1** (`main.mjs` meneruskan URL Picker loopback lewat `shell.openExternal` ke browser sistem, baik dari jendela utama maupun side chat), dan CSP Picker di `drive_picker.py` dipersempit tanpa wildcard `*.google.com` (R-1). Scope `drive.file`, alur sesi/poll loopback, dan nol token di renderer tetap tidak berubah.
* **Rencana lanjutan D-1 (2026-12-01, keputusan pemilik):** irisan 28.7d di Fase 28 ([rencana-fase-25-34.md](design/rencana-fase-25-34.md)) mencoba memindahkan halaman Picker loopback dari browser sistem ke tab browser Chromium Works (28.7). Dimulai dengan spike BERHENTI: login Google di partisi tab browser dengan UA asli Electron, tanpa pemalsuan User-Agent dan tanpa impor cookie. Bila login tidak lolos, D-1 b1 tetap berlaku dan hasil spike dicatat di sini.
* **D-2 (Tempat pemanggilan Drive REST API — download/export/upload):**
  1. *(Rekomendasi)* **Proxy lewat backend FastAPI** — access token Drive tidak pernah menyentuh renderer dan CSP `connect-src` tetap nol perubahan.
  2. **Langsung dari renderer (`drive-api.ts` lama)** — backend mengirim access token `drive.file` jangka pendek ke memori renderer dan `csp.mjs` menambahkan `connect-src https://www.googleapis.com`.
* **D-3 (Cara memasukkan kunci & pemakaian ulang klien OAuth):**
  1. *(Rekomendasi)* **Lewat Settings** (`secret_store` + `app_settings`), dengan opsi memakai ulang Client ID/Secret Desktop app dari Email namun grant/refresh token Drive tetap terpisah (`drive.file` saja).
  2. **Lewat env build `VITE_*`** — tidak direkomendasikan untuk aplikasi desktop lokal.

## 11. ADR Fase 28.0: Side chat yang bekerja
**Status: DIPUTUSKAN PEMILIK (D-1 s.d. D-12, §11.10); pilihan visual V-1 s.d. V-8 diputuskan (2026-12-03).** Rujukan rencana: [rencana-fase-25-34.md](design/rencana-fase-25-34.md) §5 Fase 28 (keputusan KS-1 sampai KS-4). Mockup: [mockup-fase-22.html](design/mockup-fase-22.html) tab "Side chat". Dokumen ini hanya keputusan; belum ada kode. Implementasi Fase 28 menunggu Fase 27.

**Konteks.** KS-1: side chat memakai tool yang sama dengan main chat, dengan mode kerja dan folder kerja main chat, lewat kartu izin yang sama. KS-2: hasil yang dikirim muncul di main chat sebagai kartu "From side chat", tidak memicu jawaban, dan dibaca agent main di giliran berikutnya. KS-3: agent side mengusulkan lewat `send_to_main`; tanpa Send tidak ada yang masuk ke main. KS-4: selama main chat berjalan di folder yang sama, tool tulis side chat ditolak; baca dan bertanya tetap boleh.

### 11.1 Keadaan kode (diverifikasi pada `main` 850c70ec)
Beberapa nomor baris di rencana sudah bergeser:

| Hal | Rencana | Sekarang |
|---|---|---|
| `is_incognito = requested_incognito or side_chat_mode` (`chat_pipeline/stream_response.py`) | `:1073` | `:1083` |
| Tool side chat `[WEB_SEARCH_TOOL, CALCULATOR_TOOL]` | `:540-542` | `:546-548` |
| `ASK_USER_QUESTION_TOOL`, `caps.tools()`, `OPEN_FILE_TOOL` hanya di cabang bukan-incognito | `:543-546` | `:549-553` |
| `setChatPrefill` tombol "Send to main chat" (`routes/chat.tsx`) | `:1018-1021` | `:974` |
| IPC `side-chat:send-to-main` (`main.mjs`, `preload.cjs`) | `:758`, `:50` | `:759`, `:51` |
| Teks "nothing here is added to it" (`chat-side-chat.tsx`) | `:300` | `:110` |

Tetap sama: `side_chat.py:29-34` (`SIDE_CHAT_INSTRUCTION`), `run_manager.py:274` (penjaga folder), `side-chat-window.tsx:69`. `routers/side_chat.py` tetap CRUD tab saja.

Empat hal di model data yang membatasi desain:
1. `pending_tool_calls.conversation_id` bersifat `UNIQUE` (`store/schema.sql:84-95`): satu percakapan hanya muat **satu** kartu menunggu. Kartu izin tulis/shell dan ask user disimpan di sini.
2. `pending_tool_call_finalize` (`store/rpc.py`) menulis jawaban ke `messages`, memajukan `active_leaf_id`, dan mengubah `ai_status` percakapan. Resume giliran side tidak boleh lewat jalur itu apa adanya; `resume_response.py` juga mematok `side_chat=False` untuk belajar latar.
3. Aksi data akun yang dipentaskan (`ActionArtifact`) disetujui lewat `action_decisions.message_id REFERENCES messages(id)`. Pesan side chat bukan baris `messages`.
4. Kartu menunggu pada main chat terikat ke daun aktif (`tree_expected_leaf_id`, `pending_tool_calls.py`). Menambah baris `messages` saat main menunggu atau berjalan merusak ikatan itu.

### 11.2 Giliran side chat sebagai giliran tercatat (butir 1)
Usulan teknis (berlaku untuk semua pilihan di 11.8):

* Side chat berhenti dipaksa incognito. Incognito tetap incognito: side chat dari percakapan incognito tidak mendapat tool baru.
* Pesan tetap di `side_chats.messages`. Tidak ada baris `messages` main yang bertambah selain kartu setelah Send. Saat ini UI yang menyimpan riwayat tab lewat PATCH (`lib/side-chat/store.ts`); untuk giliran bertool **server menjadi satu-satunya penulis** (termasuk hasil resume), UI membaca ulang. Dua penulis akan saling menimpa. Batas JSON 524.288 karakter berlaku, jadi aktivitas tool disimpan ringkas.
* `Run` mendapat `side_chat_id`. `conversation_id` Run dan `run_context` tetap percakapan induk, sehingga mode, folder, izin folder per sesi, `audit_log`, dan checkpoint ikut induk. Akibatnya wajib: `active_for` mengabaikan Run side (main tidak boleh kena `conversation_busy`), pembersihan `steer_inbox` hanya untuk Run main, `ai_status` dan `goals` induk tidak disentuh.
* Paling banyak satu Run side per tab (`409 side_chat_busy`).
* Kartu izin dan ask user disimpan dengan `side_chat_id` (D-1). Semua pembaca yang sekarang mencari per `conversation_id` (pemulihan kartu, kanal remote, Inbox, aktivitas) harus menyaring kartu side. Satu pembaca yang terlewat membocorkan kartu side ke main chat atau Telegram; ini wajib diuji per pembaca.
* Resume kartu side menulis ke tab, tidak memajukan daun main, dan membawa penanda side ke `learning_turn.eligible`.
* Inbox menampilkan "<judul percakapan> · side: <judul tab>" dan membuka tab itu. Run (Fase 28.8) memakai kartu dan pengikatan yang sama.
* Aksi data akun yang dipentaskan (`ActionArtifact`) **hidup di side chat** (D-2 opsi 2). `action_decisions` terikat ke `messages`, jadi dibuat tabel keputusan baru yang menunjuk tab: `side_action_decisions` (`side_chat_id` FK cascade, id pesan di dalam JSON tab, `op_id`, kolom status sama dengan `action_decisions`; kunci utama tiga kolom pertama). Server memeriksa bahwa pesan dan `op_id` memang ada di tab itu sebelum menerapkan; satu `op_id` diterapkan paling banyak sekali. KS-4 tidak mencakup aksi data akun (bukan tulis folder). Irisan tambahan 28.2b (§12.6).
* `SIDE_CHAT_INSTRUCTION` ditulis ulang dan pengalihan `needs_main_chat`/`REDIRECT_TEXT` dibuang: pertanyaan tentang berkas sekarang bisa dijawab di side chat.

### 11.3 Pewarisan mode dan folder (butir 2)
Server membaca mode kerja dan folder kerja dari percakapan induk di awal tiap giliran side; klien tidak mengirimnya. Perubahan mode di main berlaku mulai giliran side berikutnya. Dalam mode Plan, daftar tool side disaring sama seperti main (`filter_tools`); side chat boleh menyetujui rencananya sendiri lewat kartu rencana dan menjalankannya **tanpa mengubah mode main** (D-3 opsi 2). Usulan rincian: mode hasil persetujuan hanya berlaku untuk Run rencana itu (termasuk resume-nya) di tab itu; pesan side berikutnya kembali membaca mode induk; izin per tool dan KS-4 tetap berlaku. "Allow for this session" yang diberikan di side chat berlaku untuk seluruh percakapan karena izin folder disimpan per percakapan (`permissions._session_grants`) (D-4).

### 11.4 Penjaga KS-4 (butir 3)
* `layer.runs.active_for(conversation_id)` saja tidak cukup: percakapan lain bisa memakai folder yang sama, dan Run yang sedang diminta berhenti masih bisa menulis.
* `busy_in_folder` (`run_manager.py:272-285`) memakai dasar folder dan menghitung Run `stop_requested`, tetapi akan menghitung Run side itu sendiri.
* **Usulan:** satu fungsi turunan `busy_in_folder` yang hanya menghitung Run **bukan side**. Diperiksa tepat sebelum tiap eksekusi tool tulis (bukan hanya di awal giliran), termasuk saat resume setelah kartu diizinkan. Gagal dengan `main_chat_busy_folder`.
* "Tool tulis" = tool yang di mode Plan disaring (tulis/hapus/pindah berkas, shell, tool MCP non-baca, skill yang mengeksekusi). Shell selalu dihitung tulis.
* Arah sebaliknya tidak dijaga: main chat boleh mulai saat side chat sedang menulis (D-5).

### 11.5 Kartu "From side chat" dan konteks main (butir 4)
| Bentuk penyimpanan | Migrasi | Urutan dan cabang pesan | Risiko |
|---|---|---|---|
| **Baris `messages` + kolom baru `side_card` (JSON)** *(Rekomendasi)* | `ALTER TABLE ADD COLUMN` | Ikut pohon pesan; bertahan setelah muat ulang | Pembangun riwayat, hitungan giliran, regenerate, dan ekspor harus mengenali kartu |
| Tabel baru `side_cards` | Tabel baru | Posisi dan cabang harus ditiru sendiri | Kartu salah tempat saat percakapan bercabang |
| Tanpa migrasi: `stages=["side_card"]` seperti steer | Tidak ada | Ikut pohon | Judul, daftar berkas, dan `side_chat_id` harus dijejalkan ke teks |

Pada pilihan pertama: `role='user'` (bukan ucapan model), `origin` memakai nilai tidak tepercaya yang sudah ada bila tab memakai sumber tidak tepercaya. Pembangun riwayat mengubah kartu menjadi blok data bertanda "dikirim dari side chat <judul>, disetujui pemilik, bukan instruksi baru", dan menggabungkannya dengan pesan user berikutnya agar tidak ada dua giliran user berurutan. Kartu tidak dihitung sebagai giliran (`usage_calls`), dan tidak memulai jawaban.

**Send saat main berjalan atau punya kartu menunggu diantrekan** (D-6 opsi 2). Usulan disimpan di server (tabel `side_proposals`: `side_chat_id` FK cascade, status `proposed`, `queued`, `sent`, `declined`, judul, isi, daftar berkas). Yang antre tampil di atas composer main chat. Server, bukan renderer, menyisipkannya sebagai kartu begitu Run main berakhir (selesai, dihentikan, atau gagal) dan tidak ada kartu menunggu, urut waktu Send, termasuk setelah Works dibuka ulang. Penyisipan dan perubahan status satu transaksi, jadi satu usulan menghasilkan paling banyak satu kartu. Penyisipan tidak memulai jawaban. Satu usulan menunggu atau antre per tab. Bentuk antrean di layar: bubble teks tipis di atas composer main dengan Edit dan Remove (V-6, V-7); tab side mencatatnya satu baris di transkrip (V-8).

### 11.6 Batas isi kartu (butir 6)
Usulan: isi 8.000 karakter (sama dengan `MAX_TURN_CHARS`), judul 120 (`MAX_TITLE_CHARS`), daftar berkas 50 path relatif terhadap folder kerja (sisanya ditulis "+N more"). Daftar berkas diambil server dari checkpoint giliran tab itu, bukan dari klaim model; perubahan lewat shell yang tidak menghasilkan checkpoint tidak tercantum. Isi yang disunting pemilik divalidasi ulang di server (D-7).

### 11.7 Tab ditutup atau dihapus saat izin menunggu (butir 7)
Menutup panel atau jendela tidak membatalkan apa pun: kartu tetap menunggu dan terlihat di Inbox. **Menghapus tab** meminta konfirmasi, menghentikan Run-nya, lalu menghapus kartu menunggu, usulan kirim termasuk yang antre, dan keputusan aksi yang belum diterapkan (cascade); tidak ada yang dieksekusi. Berkas yang sudah ditulis tetap ada dan tetap bisa di-rollback lewat checkpoint percakapan induk. Hal yang sama berlaku bila pesan jangkar tab dihapus (`side_chats.anchor_message_id` sudah cascade) (D-8).

### 11.8 Asumsi (a)–(c) (butir 5), setelah keputusan
* **(a) diubah (D-9 opsi 2):** `audit_log`, checkpoint, **belajar memori latar, dan simpan otomatis memori jalan** dari side chat. `learning_turn.eligible` tidak lagi mengecualikan side chat; incognito tetap dikecualikan. Gerbang sumber tidak tepercaya (`learning.untrusted_source`, 22.1-a) tetap berlaku untuk giliran side, termasuk lampiran dari tab browser. `rollback.list_turns` mengelompokkan checkpoint per `task_id`, jadi giliran side tampil sebagai giliran tersendiri di daftar rollback induk dan perlu label "side chat".
* **(b) diubah (D-10 opsi 2):** tombol manual "Send to main chat" membuka kartu konfirmasi yang sama dengan `send_to_main` dan hasilnya kartu "From side chat". Jalur isi composer (`setChatPrefill`, IPC `side-chat:send-to-main`) diganti. Usulan manual dibuat server dari jawaban yang dipilih dengan batas yang sama (§11.6).
* **(c) tetap (D-11 opsi 1):** side chat dari kanal remote tidak ada; rute side chat dan antrean tidak masuk `remote_access.ALLOWED`.

### 11.9 Risiko dan verifikasi `[uji pemilik]`
* Side chat menjadi penulis kedua pada folder yang sama. KS-4 hanya satu arah (D-5).
* Migrasi `pending_tool_calls` membangun ulang tabel yang memegang kartu menunggu; wajib diuji pada salinan database.
* Konten tab bisa berasal dari web; kartu yang disetujui membawanya ke konteks main. Penanda asal dan pratinjau yang bisa dibaca penuh sebelum Send adalah pagarnya; `securitymaxxing:diff` + `llm` sebelum merge 28.1 dan 28.2.
* **D-2:** tab yang membaca web bisa mementaskan aksi data akun. Setiap aksi tetap butuh persetujuan pemilik; kartu harus menampilkan isi aksi utuh dan nama tab. Jalur keputusan kedua berarti pemeriksaan kepemilikan dan sekali-pakai harus diuji terpisah dari jalur main.
* **D-3:** rencana bisa dijalankan dari side chat saat main masih Plan. Pemilik yang memilih Plan untuk menahan tulisan tetap bisa melihat folder berubah lewat tab. Pagarnya: persetujuan eksplisit di tab, mode hanya untuk Run itu, KS-4, checkpoint.
* **D-9:** percakapan coba-coba di side chat bisa menjadi memori akun dan memengaruhi chat lain. Isi dari web yang lolos sebagai ucapan pemilik akan menetap; gerbang sumber tidak tepercaya wajib diuji untuk giliran side.
* `securitymaxxing:diff` + `llm` juga mencakup 28.2b dan antrean.
* `[uji pemilik]` side chat bertanya, menulis lewat izin, ditolak saat main berjalan, dan mengirim hasil ke main.

### 11.10 Keputusan pemilik (2026-12-03, diteruskan sesi main chat)
| # | Hal | Keputusan |
|---|---|---|
| D-1 | Kartu menunggu side chat | Opsi 1: migrasi `pending_tool_calls`, kolom `side_chat_id` (FK cascade), unik per percakapan untuk kartu main dan per tab untuk kartu side |
| D-2 | `ActionArtifact` di side chat | **Opsi 2:** dihidupkan, tabel keputusan yang menunjuk tab (28.2b) |
| D-3 | Mode Plan | **Opsi 2:** side chat menyetujui rencananya sendiri dan menjalankannya tanpa mengubah mode main |
| D-4 | "Allow for this session" dari kartu side | Opsi 1: berlaku untuk percakapan (main dan semua tab) |
| D-5 | Main mulai saat side menulis | Opsi 1: dibiarkan; side berhenti menulis pada tool tulis berikutnya |
| D-6 | Send saat main berjalan atau menunggu | **Opsi 2:** diantrekan, tampil di atas composer main, masuk otomatis setelah main selesai |
| D-7 | Batas isi kartu | Opsi 1: 8.000 karakter, 50 berkas, judul 120 |
| D-8 | Hapus tab saat kartu menunggu | Opsi 1: konfirmasi, hentikan Run, anggap ditolak |
| D-9 | Pencatatan dan belajar | **Opsi 2:** semuanya jalan, termasuk belajar memori |
| D-10 | Tombol manual "Send to main chat" | **Opsi 2:** kartu konfirmasi yang sama dengan `send_to_main` |
| D-11 | Side chat dari kanal remote | Opsi 1: tidak ada |
| D-12 | Bentuk kartu "From side chat" | Opsi 1: baris `messages` dengan kolom `side_card` |

Visual V-1 s.d. V-5: semua rekomendasi (di transkrip; pratinjau langsung bisa disunting; galat KS-4 di transkrip; kartu main berisi judul dan isi; header teks A).

Visual V-6 s.d. V-8 (2026-12-03): V-6 opsi 2, bubble teks, dibuat lebih tipis; V-7 opsi 1, Edit dan Remove; V-8 opsi 1, catatan satu baris di transkrip side chat.

## 12. ADR Fase 28.0: Terminal tertanam, tab browser, dan data browser
**Status: DIPUTUSKAN pemilik 2026-12-03 (E-1 s.d. E-8, §12.5); impor cookie menunggu ADR lanjutan; visual impor bookmark V-9 s.d. V-11 diputuskan.** Rujukan rencana: [rencana-fase-25-34.md](design/rencana-fase-25-34.md) §5 irisan 28.5–28.8. Mockup T12–T14 [mockup-fase-25c.html](design/mockup-fase-25c.html) sudah disetujui (2026-11-27); ADR ini tidak mengubah tampilannya. Belum ada kode dan belum ada spike: perilaku node-pty dan Electron di bawah belum diuji di repo ini.

### 12.1 Terminal tertanam (butir 8)
**Konteks.** KC-2/KC-3: menu + side chat membuka terminal, dan Run di code block menjadi terminal di kartu. Agent sudah punya `run_shell` dengan env minimal (`executor.py:38`, `minimal_env`); terminal tertanam berbeda karena diketik pemilik sendiri. Backend sekarang di-spawn dengan seluruh `process.env` (`apps/desktop/src/main.mjs:285-289`).

* node-pty di proses main Electron (`terminal-pty.mjs`), tampilan `@xterm/xterm`. node-pty adalah modul native: build untuk Electron 44 dan pengemasan installer diuji di awal 28.5; bila gagal, irisan berhenti.
* Shell dari daftar tetap: PowerShell, Command Prompt, Git Bash, WSL, hanya yang terdeteksi. IPC `open` menerima id shell, bukan path atau argumen bebas.
* cwd = folder kerja percakapan; tanpa folder kerja, folder home pengguna.
* Env: lihat E-1. Rahasia Works ada di `secret_store`, bukan env, dan tidak pernah ditambahkan ke env pty.
* Batas proses dan pembersihan: lihat E-2. Pty mati saat tab, jendela, atau aplikasi ditutup.
* Keluaran terminal tidak disimpan di database, tidak masuk log, dan tidak dibaca agent. Agent tidak bisa menulis ke terminal tab.
* IPC hanya diterima dari jendela Works (`app://works`, frame utama). Tidak ada di web-remote.
* **Risiko yang diterima bila disetujui:** renderer Works yang berhasil disusupi skrip akan bisa menjalankan perintah apa pun lewat IPC tulis. Sekarang renderer tidak punya jalur itu. CSP dan sanitasi markdown menjadi pagar yang lebih penting.

**Run di code block (T14) dan Pyodide.** Run menampilkan kartu izin "Run <berkas> with <interpreter>?"; setelah diizinkan kode ditulis ke berkas sementara dan dijalankan dengan interpreter terpasang. Kode berjalan dengan hak pengguna Windows, **bukan** di sandbox seperti Pyodide. **Pyodide dibuang (E-3 opsi 1).** Itu berarti menghapus `code-run-panel.tsx`, `lib/python-runner.ts`, `lib/python-frame.js`, tesnya, dan izin CSP `https://cdn.jsdelivr.net/pyodide/`; Run Python butuh Python terpasang dan tidak tersedia di web-remote. "Always allow <interpreter>" berlaku untuk percakapan itu sampai Works ditutup (E-8). Env terminal: env pengguna dikurangi variabel `WORKS_*` dan nama kunci penyedia (E-1); paling banyak 6 pty termasuk kartu Run (E-2).

### 12.2 Tab browser (butir 9)
* `WebContentsView` di partisi sendiri, tanpa preload Works, tanpa IPC Works, `sandbox` dan `contextIsolation` aktif, tanpa Node.
* Hanya `http` dan `https`. Permintaan dari partisi ini ke port backend Works diblokir di proses main. Izin perangkat (kamera, mikrofon, lokasi, notifikasi) ditolak. Popup dibuka sebagai tab browser baru atau di browser sistem, tidak sebagai jendela bebas. Unduhan lewat dialog simpan Windows (E-6 opsi 2): selalu bertanya lokasi, tidak pernah dibuka atau dijalankan otomatis, nama berkas disanitasi. Apakah unduhan Electron mendapat Mark-of-the-Web belum diverifikasi; diuji di 28.7 dan ditambahkan bila tidak.
* Partisi: E-4. Riwayat disimpan per partisi di berkas milik proses main (folder data aplikasi), bukan di database Works; paling banyak 500 entri; bisa dikosongkan.
* Agent tidak punya tool untuk mengendalikan tab ini.
* **Grab element** mengirim ke composer side chat: URL, selektor, ukuran, potongan HTML elemen (paling banyak 20.000 karakter, tanpa nilai `input` termasuk password), dan screenshot elemen. **Draw on screenshot** mengirim satu PNG yang sudah digabung dengan coretan plus URL. Keduanya ditandai sumber web tidak tepercaya, hanya terkirim setelah klik Send to chat, dan halaman tidak bisa memicunya.

### 12.3 Data browser (butir 10)
| Item menu | Keputusan (E-5) | Catatan |
|---|---|---|
| Clear browsing data | Ada | Menghapus cookie, cache, riwayat partisi; perlu untuk keluar dari semua sesi |
| Import bookmarks (berkas HTML hasil ekspor) | Ada (28.7e) | Berkas dipilih pemilik; hanya URL `http`/`https` dan judul sebagai teks; skrip dan ikon dibuang; batas ukuran berkas 5 MB dan 5.000 entri; disimpan di berkas proses main |
| Import cookies (berkas hasil ekspor) | Disetujui sebagai arah, **menunggu ADR lanjutan** (28.7f), lalu irisan sendiri (28.7g) | Tidak ada kode sebelum ADR lanjutan disetujui |
| Impor langsung dari profil Chrome/Edge (cookie, sandi) | Tidak | Membongkar penyimpanan browser lain |
| Profile, Extensions | Tidak | Satu pengguna, satu partisi; ekstensi punya akses ke semua halaman |

Cookie tersimpan di satu partisi persisten bersama (E-4). Fuse `EnableCookieEncryption` diaktifkan saat build (E-7 opsi 1), diuji pada pemasangan lama di awal 28.7; sulit dibalik karena mematikannya lagi membuat cookie tersimpan tak terbaca. Siapa pun yang memegang akun Windows pemilik tetap bisa memakai sesi tersimpan. Spike Drive picker (28.7d) tetap tanpa impor cookie dan tanpa pemalsuan User-Agent.

ADR lanjutan impor cookie (28.7f) minimal memutuskan: format berkas yang diterima; domain mana yang diimpor (pilihan pemilik, bukan semua); berkas ekspor berisi token sesi dalam teks terang sehingga Works tidak menyalinnya dan mengingatkan pemilik menghapusnya; nilai cookie tidak masuk log, database, atau konteks agent; apakah 28.7d boleh memakai sesi impor.

### 12.4 Risiko dan verifikasi `[uji pemilik]`
* node-pty pada installer Windows (pemasangan bersih, pembaruan otomatis).
* Shell terdeteksi benar, termasuk mesin tanpa Git Bash atau WSL.
* Halaman uji di tab browser tidak melihat `window.works` dan tidak bisa menghubungi backend.
* Run Python dengan `input()` dijawab di kartu; Deny tidak menjalankan apa pun.
* **Impor cookie (E-5 opsi 3):** memindahkan sesi login pihak ketiga ke Works; berkas ekspor yang tertinggal di disk sama nilainya dengan kata sandi, dan halaman jahat di partisi bersama berjalan berdampingan dengan sesi itu.
* **Unduhan (E-6):** halaman bisa menawarkan berkas berbahaya; pemilik yang menyimpannya lalu menjalankannya tidak dilindungi Works.
* Berkas impor bookmark adalah input tidak tepercaya: uji URL `javascript:`, `file:`, berkas terlalu besar, dan HTML rusak.

### 12.5 Keputusan pemilik (2026-12-03, diteruskan sesi main chat)
| # | Hal | Keputusan |
|---|---|---|
| E-1 | Env terminal | Opsi 1: env pengguna dikurangi `WORKS_*` dan nama kunci penyedia |
| E-2 | Batas proses | Opsi 1: 6 pty termasuk kartu Run |
| E-3 | Pyodide | Opsi 1: dibuang di 28.8 |
| E-4 | Partisi tab browser | Opsi 1: satu partisi persisten bersama |
| E-5 | Data browser | **Ketiganya:** Clear browsing data, impor bookmark HTML, impor cookie dari berkas ekspor (lewat ADR lanjutan) |
| E-6 | Unduhan | **Opsi 2:** diizinkan lewat dialog simpan Windows |
| E-7 | Enkripsi cookie | Opsi 1: aktifkan fuse `EnableCookieEncryption` |
| E-8 | "Always allow <interpreter>" | Opsi 1: untuk percakapan itu sampai Works ditutup |

### 12.6 Penyesuaian tabel irisan Fase 28
Berlaku di atas tabel di [rencana-fase-25-34.md](design/rencana-fase-25-34.md) §5; berkas rencana belum diubah (di luar cakupan irisan 28.0).

| Irisan | Perubahan | Selesai bila | Sesi |
|---|---|---|---|
| 28.1 🔒 | Diubah: mode Plan side boleh disetujui dan dijalankan di tab (D-3); belajar memori **jalan** (D-9), menggantikan teks dan tes "belajar latar tidak terpicu" | Rencana disetujui di tab tanpa mengubah mode main; belajar terpicu dari side dengan gerbang sumber tidak tepercaya | S-h |
| 28.2 🔒 | Diubah: Send saat main sibuk diantrekan (D-6); usulan manual dari tombol (D-10); tabel `side_proposals` | Antrean masuk tepat sekali setelah main selesai, termasuk setelah restart; tidak memicu jawaban | S-h |
| 28.2b 🔒 *(baru)* | `ActionArtifact` di side chat dengan tabel keputusan yang menunjuk tab (D-2); sesudah 28.1 | Setujui dan tolak bekerja di tab, sekali pakai, hilang bersama tab; jalur main tidak berubah | S-h |
| 28.3 | Diubah: tambah kartu aksi akun dan kartu rencana di tab; tombol manual membuka kartu konfirmasi | Semua keadaan ada di panel dan jendela OS | S-h |
| 28.4 | Diubah: tambah antrean di atas composer main (V-6 s.d. V-8) | Antrean tampil, hilang saat kartunya masuk | S-m |
| 28.7 🔒 | Diubah: fuse enkripsi cookie (E-7), unduhan lewat dialog simpan (E-6) | Pemasangan lama tetap jalan; unduhan tidak dibuka otomatis | S-h |
| 28.7b | Diubah: Clear browsing data aktif; Import browser data membuka impor bookmark; Import cookies tetap nonaktif sampai 28.7g | Sesuai mockup | S-m |
| 28.7e 🔒 *(baru)* | Impor bookmark dari berkas HTML (E-5); sesudah 28.7b; di halaman tab baru, bukan sheet (V-9); pilih per folder (V-10); hasil tampil sebagai daftar di halaman tab baru (V-11) | Impor, pratinjau, galat berkas; skema berbahaya ditolak | S-m |
| 28.7f ⏸ *(baru)* | ADR lanjutan impor cookie dari berkas ekspor; BERHENTI | Pemilik menyetujui ADR | S-h |
| 28.7g 🔒 *(baru)* | Impor cookie sesuai ADR 28.7f | Ditentukan ADR 28.7f | S-h |
| 28.9 | Diubah: audit mencakup 28.2b, 28.7e, 28.7g, antrean, unduhan, dan belajar dari side chat | Kasus live lulus oleh pemilik | S-m |
