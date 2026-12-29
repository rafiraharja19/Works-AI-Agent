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
   * **Lapisan CSP (`apps/desktop/src/csp.mjs`, bukti A1):** CSP Works (`script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self' <backend>` (jsdelivr/Pyodide dibuang di 34.11), `frame-src 'self' blob: data: about:`) memblokir pemuatan `https://accounts.google.com/gsi/client`, `https://apis.google.com/js/api.js`, dan `fetch` ke `https://www.googleapis.com/drive/v3/...`. Header `Referrer-Policy: no-referrer` (`static-files.mjs:59`) juga menghilangkan header `Referer` yang dipakai pembatasan *HTTP referrer* kunci API Google Cloud.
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
* **Rencana lanjutan D-1 (2026-12-01, keputusan pemilik):** irisan 34.12 di Fase 34 (dulu 28.7d; [rencana-fase-25-34.md](design/rencana-fase-25-34.md)) mencoba memindahkan halaman Picker loopback dari browser sistem ke tab browser Chromium Works (34.6). Dimulai dengan spike BERHENTI: login Google di partisi tab browser dengan UA asli Electron, tanpa pemalsuan User-Agent dan tanpa impor cookie. Bila login tidak lolos, D-1 b1 tetap berlaku dan hasil spike dicatat di sini.
* **D-2 (Tempat pemanggilan Drive REST API — download/export/upload):**
  1. *(Rekomendasi)* **Proxy lewat backend FastAPI** — access token Drive tidak pernah menyentuh renderer dan CSP `connect-src` tetap nol perubahan.
  2. **Langsung dari renderer (`drive-api.ts` lama)** — backend mengirim access token `drive.file` jangka pendek ke memori renderer dan `csp.mjs` menambahkan `connect-src https://www.googleapis.com`.
* **D-3 (Cara memasukkan kunci & pemakaian ulang klien OAuth):**
  1. *(Rekomendasi)* **Lewat Settings** (`secret_store` + `app_settings`), dengan opsi memakai ulang Client ID/Secret Desktop app dari Email namun grant/refresh token Drive tetap terpisah (`drive.file` saja).
  2. **Lewat env build `VITE_*`** — tidak direkomendasikan untuk aplikasi desktop lokal.

## 11. ADR Fase 32.0: Web Push ke HP (asal 22.4-0; dulu 27.0)

**Status: KEPUTUSAN DITERIMA PEMILIK (2026-12-03, §11.9); MENUNGGU SPIKE DI HP.** Belum ada kode produksi dan belum ada dependensi baru. 32.2 dan 32.3 baru boleh dimulai setelah spike lulus di HP pemilik dan Fase 26–31 merge (penomoran ulang 2026-12-08: dulu 27.x).

### 11.1 Konteks
Akses jarak jauh (K8, [remote.md](../services/agent/docs/remote.md)) hanya bisa dipakai saat halaman dibuka. Pekerjaan latar yang menunggu persetujuan tidak terlihat di HP kecuali lewat Telegram. Web Push memberi tahu HP walau halaman ditutup.

Temuan kode yang memengaruhi desain:
- `notifier.py` hanya melayani job terjadwal dan anggaran. Pemberitahuan lain ditulis banyak modul langsung lewat `store/jobs.add_notification` (latar, kedaluwarsa pending, proaktif, proses, coding agent, kirim, webhook, workflow). Giliran chat interaktif yang menunggu persetujuan atau jawaban tidak memanggilnya. Jadi "menempel pada `notifier`" saja tidak cukup.
- `revoke_device` dan `revoke_all` hanya mengisi `revoked_at`; `ON DELETE CASCADE` tidak akan terpicu. Token perangkat berakhir 30 hari setelah pairing (tidak diperpanjang oleh pemakaian).
- CSP gateway (`remote_access.csp()`) memakai `default-src 'none'` tanpa `manifest-src`, sehingga manifest PWA akan diblokir.
- `ALLOWED` di `remote_access.py` (diperiksa ulang 2026-12-11, sesudah K7a 31.10) tidak memuat rute `/api/secrets`; mengisi kartu `request_secret` hanya dari desktop. Rute push tidak boleh membuka jalan ke `secret_store`: kunci privat VAPID tidak pernah dikirim ke HP, hanya kunci publik.
- Token perangkat disimpan di `localStorage` (`apps/ui/src/lib/api.ts`), dan halaman `/pair` tidak punya kolom isian; pairing hanya lewat tautan atau QR.

### 11.2 Rancangan yang diusulkan
```
peristiwa (menunggu / selesai latar) -> pengirim push di backend -> layanan push vendor (Apple, Google, Mozilla) -> HP
                                                                    (isi terenkripsi, RFC 8291)
HP mengetuk notifikasi -> halaman remote lewat Tailscale
```
- **VAPID** (RFC 8292, ES256): satu pasang kunci per instalasi, dibuat saat langganan pertama. Kunci privat di `secret_store` dengan nama `webpush_vapid_private`, dan tidak boleh bisa dipetakan ke `env_refs` skill atau MCP (diperiksa di 32.2). Ganti kunci mematikan semua langganan (RFC 8292 §4), jadi bila kunci hilang (kunci induk hilang) langganan dihapus dan HP mendaftar ulang.
- **Tabel `push_subscriptions`:** `id`, `device_id` (unik, FK `remote_devices.id`), `endpoint` (unik), `p256dh`, `auth`, `created_at`, `last_success_at`. Satu langganan per perangkat. `device_id` diambil server dari `scope["works_device"]`, tidak pernah dari body.
- **Rute (USULAN; ADR ini sendiri tidak mengubah `ALLOWED`, dan allowlist baru bertambah di 32.2 setelah tinjauan keamanan):** tepat tiga entri, `POST /api/remote/push-subscription`, `DELETE /api/remote/push-subscription`, dan `GET /api/remote/push-public-key`, dengan pola penuh `^...\Z` seperti entri lain. Bukan rute `/api/secrets`. Ketiganya hanya menyentuh langganan milik perangkat pemanggil. Irisan 32.1 (`can_approve`) tidak boleh memblokirnya: perangkat view-only tetap boleh menerima notifikasi.
- **Siklus hidup:** cabut perangkat (satu atau semua) menghapus langganannya secara eksplisit. Pengirim juga menyaring perangkat yang dicabut atau kedaluwarsa. Balasan 404 atau 410 menghapus langganan.
- **Titik kait:** satu fungsi pengirim dipanggil setelah `add_notification` berhasil menulis baris baru (`dedupe_key` yang ada mencegah kirim ulang sesudah restart), ditambah satu panggilan di titik chat interaktif berhenti menunggu pengguna. Kegagalan push tidak boleh menggagalkan pekerjaan asalnya; pengiriman berjalan di luar event loop dengan timeout. Baris 32.2 di [rencana-fase-25-34.md](design/rencana-fase-25-34.md) menyebut "menempel pada `notifier`"; temuan kode di §11.1 menggantikannya (`notifier.py` hanya melayani job terjadwal), jadi 32.2 memakai titik kait ini.
- **Header kirim:** `TTL` wajib; `Topic` tetap supaya notifikasi tertunda saling menggantikan; `Urgency: high`; `exp` JWT 12 jam (batas RFC dan Apple 24 jam). 429 dan 5xx dilewati sampai peristiwa berikutnya, tanpa antrean ulang.

### 11.3 Isi notifikasi
Judul tetap "Works". Badan hanya jumlah, misalnya "2 items waiting for you". Tidak ada isi pesan, judul percakapan, nama tool, path, atau nama orang. Payload berbentuk [Declarative Web Push](https://webkit.org/blog/16535/meet-declarative-web-push/) (`"web_push": 8030`, `notification.title`, `notification.body`, `notification.navigate`): iOS 18.4+ menampilkannya tanpa bergantung pada service worker, sedangkan service worker di platform lain membaca JSON yang sama. `navigate` berisi URL halaman remote (lihat D-3). Setiap push wajib menampilkan notifikasi; Safari mencabut izin bila tidak ([dokumen Apple](https://developer.apple.com/documentation/usernotifications/sending-web-push-notifications-in-web-apps-and-browsers)). Batas payload 4 KB; teks polos maksimum 3993 byte ([RFC 8291](https://www.rfc-editor.org/rfc/rfc8291.html)).

### 11.4 Pustaka (data PyPI dan GitHub, diperiksa ulang 2026-12-11)
`cryptography` 50.0.2, `aiohttp` 3.14.4, `requests` 2.34.2, `httpx` dan `pyjwt` sudah ada di `requirements.lock`; `pywebpush` 2.5.0 menuntut `cryptography>=47.0.0`, `py-vapid` `>=46`, `http-ece` `>=46.0.1`, semuanya terpenuhi tanpa menaikkan versi.

| Pilihan | Lisensi | Pemeliharaan | Tambahan ke bundel | Catatan |
|---|---|---|---|---|
| [`pywebpush` 2.5.0](https://pypi.org/pypi/pywebpush/json) | MPL-2.0 | Pustaka acuan [web-push-libs](https://github.com/web-push-libs/pywebpush) (MPL-2.0, tidak diarsipkan, push terakhir 2026-12-03, 16 isu terbuka); 5 rilis sepanjang 2026, terbaru 2.5.0 pada 2026-08-30 | 3 paket, sekitar 52 KB wheel: `pywebpush` 22,5 KB, [`py-vapid` 1.9.6](https://pypi.org/pypi/py-vapid/json) 19,4 KB (MPL-2.0, 2026-10-14), [`http-ece` 1.2.2](https://pypi.org/pypi/http-ece/json) 9,7 KB (MIT, rilis 2026-12-11) | `http-ece` 1.2.1 hanya sdist; 1.2.2 sudah punya wheel, jadi 32.2 mengunci 1.2.2 dan tidak membangun dari sumber. Versi 1.2.2 baru berumur beberapa hari saat ADR ini ditulis: 32.2 memeriksa ulang hash dan changelog sebelum mengunci |
| [`webpush` 1.0.6](https://pypi.org/pypi/webpush/json) | MIT | Rilis terakhir 2025-10-29 | `webpush` (wheel 7,5 KB) ditambah `email-validator` dan turunannya | Basis pengguna jauh lebih kecil |
| Tulis sendiri di atas `cryptography` + `pyjwt` + `httpx` | milik proyek | kita | 0 paket | Kode kripto buatan sendiri; harus diuji dengan vektor RFC 8291 §5 |

**Rekomendasi: `pywebpush`**, dikunci dengan hash di `requirements.lock`. Alasan: enkripsi pesan tidak ditulis sendiri, dan pustaka ini yang dirujuk proyek web-push-libs. MPL-2.0 adalah copyleft per berkas; dipakai tanpa diubah, cukup menyertakan lisensinya di bundel. Redirect HTTP wajib dimatikan saat mengirim.

### 11.5 PWA minimal tanpa cache data
- Manifest (`display: standalone`, `start_url` halaman remote, ikon 192 dan 512 px) dan satu service worker yang **hanya** menangani `push` dan `notificationclick`. Tidak ada handler `fetch`, tidak ada Cache API, tidak ada IndexedDB, tidak ada mode offline.
- CSP: tambah `manifest-src 'self'`. `worker-src 'self'` sudah ada. Tipe MIME manifest dipastikan benar saat disajikan `_static`.
- Service worker hanya didaftarkan di halaman remote, tidak di jendela desktop.
- Izin diminta hanya lewat ketukan tombol di kartu notifikasi, tidak otomatis.

### 11.6 Perilaku platform
| | iOS / iPadOS | Android (Chrome) |
|---|---|---|
| Syarat | 16.4+, **wajib "Tambahkan ke Layar Utama"** dengan manifest `standalone` atau `fullscreen` ([WebKit](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)) | Tidak perlu dipasang |
| Izin | Hanya dari aksi langsung pengguna | `userVisibleOnly: true` wajib ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/PushManager/subscribe)) |
| Layanan push | `*.push.apple.com`; tidak perlu keanggotaan Apple Developer | FCM ([web.dev](https://web.dev/articles/push-notifications-faq)) |
| Aplikasi tertutup | Tiba lewat sistem `[uji pemilik]` | OS membangunkan browser `[uji pemilik]` |
| Penyimpanan | Aplikasi terpasang **tidak** mewarisi `localStorage` Safari; hanya cookie yang disalin saat pemasangan ([WebKit 17.2](https://webkit.org/blog/14787/webkit-features-in-safari-17-2/)) | Sama dengan Chrome |

**Akibat di iPhone:** token perangkat tidak ikut ke aplikasi terpasang. Pengguna harus pairing lagi dari dalam aplikasi itu, padahal di sana tidak ada bilah alamat dan memindai QR dengan kamera membuka Safari. 32.3 butuh jalan masuk untuk ini (D-4).

Mengetuk notifikasi membuka halaman di alamat tailnet. Bila Tailscale di HP mati, notifikasi tetap tiba tetapi halamannya tidak terbuka `[uji pemilik]`.

### 11.7 Risiko dan mitigasi
- **SSRF lewat endpoint.** Endpoint dikirim klien, lalu backend melakukan `POST` ke sana. Hanya `https` ke `fcm.googleapis.com`, `*.push.apple.com`, `*.push.services.mozilla.com`, dan `*.notify.windows.com`; tolak `@`, backslash, spasi, dan port lain; jangan ikuti redirect. Browser dengan layanan push lain tidak didukung.
- **Endpoint adalah rahasia** (siapa pun yang memegangnya beserta kunci VAPID bisa mengirim). Jangan masuk log, jejak, atau respons daftar perangkat.
- **Perangkat dicabut masih menerima push:** hapus eksplisit ditambah saringan di pengirim.
- **Langganan ikut mati tiap 30 hari** bersama token perangkat. Sesudah pairing ulang, kartu notifikasi harus menunjukkan "belum nyala".
- **Layar kunci** menampilkan jumlah; tidak ada isi.
- **Vendor mengubah perilaku** (terutama iOS). Pengiriman bersifat tambahan; kegagalannya tidak memengaruhi notifikasi desktop atau Telegram.
- Sebelum 32.2 di-merge: tinjauan keamanan pemilik. Sebelum rilis: uji di perangkat asli.

### 11.8 Dampak ke K4 (local-first) dan alternatif yang ditolak
Data tetap di laptop, tetapi **Apple, Google, atau Mozilla menjadi pihak cloud baru** (tambahan pada daftar di §3, ditulis saat 32.2 dikerjakan, hanya bila pengguna menyalakan notifikasi). Mereka tidak bisa membaca isi (terenkripsi ujung ke ujung), tetapi melihat endpoint perangkat, waktu dan frekuensi kirim, ukuran pesan, alamat IP laptop, kunci publik VAPID, dan nilai `sub`. Karena itu `sub` tidak boleh otomatis berisi email pribadi atau nama host tailnet (D-5). Fitur mati secara bawaan.

| Alternatif | Alasan ditolak |
|---|---|
| Telegram saja (sudah ada) | Butuh aplikasi dan akun pihak ketiga, dan isi pesan bot tidak terenkripsi ujung ke ujung. Tetap tersedia. |
| ntfy, Pushover, atau relay sejenis | Menambah pihak ketiga atau server yang harus dirawat; di iOS tetap lewat APNs. |
| Aplikasi native dengan FCM/APNs langsung | Butuh akun pengembang, build, dan distribusi aplikasi untuk satu pengguna. |
| Polling atau SSE di halaman terbuka | Tidak bekerja saat halaman ditutup. |
| Service worker dengan cache offline | Menyimpan data percakapan di HP; bertentangan dengan K4 dan tidak diperlukan untuk push. |
| Tailscale Funnel atau server publik | Dilarang K8; Web Push tidak membutuhkannya karena hanya koneksi keluar. |

### 11.9 Keputusan pemilik
**2026-12-03: semua rekomendasi diterima** (pilihan pertama di tiap butir; disampaikan lewat sesi induk). D-1 tetap bersyarat spike lulus di HP. D-2 sekaligus menyetujui dependensi `pywebpush` 2.5.0. D-5 berlaku bila Apple menerima alamat generik. Pilihan lain disimpan sebagai catatan.
* **D-1 (Lanjut atau tidak):**
  1. *(Rekomendasi)* Lanjut ke 32.2 dan 32.3 bila spike lulus di HP pemilik (§11.10).
  2. Batalkan 32.2 dan 32.3 (asal 32.2/-c); andalkan Telegram.
* **D-2 (Pustaka):**
  1. *(Rekomendasi)* `pywebpush` 2.5.0 (3 paket baru).
  2. Tulis sendiri di atas dependensi yang ada, dengan uji vektor RFC 8291.
  3. `webpush` 1.0.6.
* **D-3 (Tujuan ketukan):**
  1. *(Rekomendasi)* Bila tepat satu item, buka percakapannya (payload memuat rute dalam aplikasi berisi ID acak, terenkripsi); selain itu buka `/#/inbox`.
  2. Selalu buka `/#/inbox`; payload tanpa ID apa pun.
* **D-4 (Pairing di aplikasi terpasang iPhone):**
  1. *(Rekomendasi)* Settings › Remote menampilkan kode pendek 8 karakter sekali pakai (5 menit, pembatas laju yang ada) dan halaman `/pair` mendapat kolom isian. Masuk tinjauan keamanan 32.2.
  2. Kolom untuk menempel tautan pairing panjang; tanpa jenis kode baru, tetapi tautannya harus dipindahkan manual ke HP.
  3. Pindahkan token perangkat ke cookie `HttpOnly` agar ikut tersalin saat pemasangan; mengubah model autentikasi dan butuh perlindungan CSRF.
* **D-5 (Nilai `sub` VAPID):**
  1. *(Rekomendasi)* Alamat generik `mailto:` pada domain contoh, bila spike menunjukkan Apple menerimanya.
  2. Alamat yang diisi pemilik di Settings.
* **D-6 (Peristiwa pemicu):**
  1. *(Rekomendasi)* Menunggu persetujuan atau jawaban (latar maupun chat), dan pekerjaan latar selesai atau gagal.
  2. Hanya yang menunggu persetujuan atau jawaban.
  3. Hanya peristiwa latar, sesuai teks 32.2 sekarang, tanpa titik kait di chat.

### 11.10 Spike
[`scripts/manual/spike_web_push.py`](../scripts/manual/spike_web_push.py) (tidak ikut dikirim). Cara jalan dan daftar yang harus dicatat ada di kepala berkas. Berdiri sendiri, memakai port Tailscale 8443, kunci VAPID hanya di memori.

**Lulus bila:** notifikasi tiba saat HP terkunci dan halaman ditutup; ketukan membuka halaman; layanan push menjawab 201 dengan `sub` bawaan; langganan yang dihapus berakhir 404 atau 410 (di iOS waktunya bisa tertunda).

**Sudah dibuktikan (2026-12-11, di laptop):** `--selftest` lulus termasuk enkripsi (`uv run --no-project --with pywebpush==2.5.0 --with http-ece==1.2.2`; `http-ece` 1.2.2 terpasang dari wheel).

**Belum dibuktikan:** semua butir `[uji pemilik]`, dan pengiriman nyata ke layanan push. Yang dilaporkan balik oleh pemilik tercantum di kepala skrip (tujuh butir, termasuk apakah Apple menerima `sub` generik untuk D-5).

## 13. ADR Fase 26c: kartu Connect connector/MCP
**Status: DISETUJUI PEMILIK 2026-12-03 (irisan 26c.0), dengan koreksi ukuran di 13.7.** Rencana: [rencana-fase-26c.md](design/rencana-fase-26c.md). Mockup: [mockup-fase-26c.html](design/mockup-fase-26c.html), screenshot di `docs/design/screenshots/fase-26c-0/`. Belum ada kode; irisan 26c.1–26c.6 mengikuti dokumen ini.

**Konteks.** Pola kartu "Works needs an API key" (26.3/26.5) diperluas ke connector MCP: saat agent butuh connector yang belum terhubung, kartu muncul di chat dan Inbox, dan pemilik menghubungkannya dengan tombol. Bahan yang sudah ada: OAuth (`routers/admin.py:243-295`, `mcp_oauth.py`), kunci env per server (`admin.py:186-200`, `mcp_secrets.py`), approve dengan cek OSV (`admin.py:149-174`), katalog (`curated_catalog.py:78-100`), dan jeda kartu `request_secret`.

### 13.1 Kontrak `request_connection(server, reason)`
- `server`: id connector terpasang atau id katalog (id MCP sama dengan id server, `curated_catalog.py:95-100`). `reason`: teks pendek dari model, tidak tepercaya.
- Hanya untuk main agent. Subagen yang butuh connector mengembalikan `needs_connection` ke main agent, berpola `needs_approval` (`store/subagents.py:8`).
- Keadaan ditentukan backend dari data server, bukan dari argumen model:

| Keadaan | Arti | Aksi pemilik di kartu |
|---|---|---|
| `sign_in` | terpasang, butuh OAuth | `oauth/start`, buka tautan, tunggu |
| `missing_env` | terpasang, variabel env kosong (nama saja) | isi satu field rahasia per variabel, `PUT env`, reconnect |
| `approve` | terpasang, `pending` | lihat ringkasan OSV, lalu Approve dan connect |
| `install` | ada di katalog, belum terpasang | Install, lalu keadaan `approve`, lalu connect |
| `connected` | sudah terhubung | tanpa kartu; tool langsung mengembalikan hasil |

- Selain `connected`, tool mengembalikan `__approval__` dengan `question.kind = "connect"`, dan namanya masuk daftar jeda (`chat_pipeline/helpers.py:84`) serta `resume_guard.py:13`.
- Hasil saat resume: `{"connected": true, "tools": [...]}`, `cancelled`, atau `failed:<kode>`. Hasil diputuskan dari status `mcp_manager` saat resume, bukan dari teks jawaban (pola `saved_name` 26.3).
- `mcp_manager.status()` mendapat `missing_env: [nama]` (nama saja, tanpa nilai), dipakai juga oleh `capabilities_overview` dan kartu Connectors di inspector.

### 13.2 Skill `requires.mcp`
`skill_requirements.py` mendapat jenis syarat `mcp`. Skill yang **hanya** kurang `mcp` tetap terlihat oleh model dengan tanda `[needs connect: X]`; saat `use_skill` dipanggil untuk skill itu, agent diarahkan memanggil `request_connection`. Skill yang kurang syarat lain tetap tersembunyi.

### 13.3 Kebijakan kanal (Telegram, WhatsApp, Gmail)
- Hanya `sign_in` yang bisa diteruskan: tautan OAuth sekali pakai, kedaluwarsa sekitar 10 menit. Tautan dikirim, tidak dibuka di mesin backend. Teks: "Sign in to {Name} (one-time, 10 min, open on your PC): <link>".
- Keadaan lain menghasilkan `connect_needs_desktop` dengan teks "Open Works on your PC to connect {Name}.". Approve, Install, dan pengisian kunci tidak pernah lewat kanal.
- Tautan tidak pernah dicatat utuh di log atau audit.
- Keputusan pemilik 2026-12-04: kartu Connect hanya untuk kanal `desktop`; `web-remote` mendapat `connect_needs_desktop` karena remote tidak bisa mengelola MCP (`services/agent/docs/remote.md`).

### 13.4 Prinsip keamanan
- Agent tidak pernah approve atau install sendiri; klik pemilik di kartu adalah persetujuannya, dan cek OSV tetap berjalan.
- Nilai kunci tidak pernah sampai ke model, jawaban kartu, state React, atau log.
- `reason` ditampilkan sebagai teks biasa, bukan tautan.
- Server, perintah, dan URL katalog diambil dari data katalog, bukan dari argumen model.
- Pesan mentah server tidak pernah ditampilkan; kartu memakai kalimat tetap per kode galat.

### 13.5 Hasil cek kode (`services/agent`, 2026-12-03)
**Tool MCP yang baru terhubung bisa dipakai di giliran yang sama sesudah resume: ya.**
- `chat_pipeline/resume_response.py:208-214` membangun ulang daftar tool setiap resume (`capabilities.gather("", True).tools()`) dan meneruskannya ke `resume_agentic_stream` (`:241-249`).
- `capabilities.py:126-153` (`:135` `mcp_manager.manager.tool()`, ditambahkan di `:97-98`); `mcp_manager.py:437-439` `tool()`, `:472-484` full tool dari `_registry`, `:405-424` `_rebuild_registry` dipanggil connect (`:370-371`) dan disconnect (`:377`). `connect` (`:342-372`) mengembalikan False bila belum approved; OAuth tanpa token dan tanpa alur menjadi `needs_sign_in`.
- `gemini_client.py:1153` `resume_agentic_stream`, tools baru dipakai di `:1253`, loop di `:1273-1289`.
- Tanpa jeda tidak tersedia: daftar tool tetap per loop (`gemini_client.py:874-880`; `:1008-1023` mengembalikan `tool_unavailable`). Dispatcher memeriksa nama secara dinamis (`chat_pipeline/helpers.py:62, 90-91, 145-146`).

**Catatan untuk implementasi.**
- Mode lazy (`mcp_manager.py:426-439`) hanya memberi META_TOOL.
- `system_instruction` giliran asal dipakai ulang (`gemini_client.py:1043, 1254`), jadi petunjuk skill bisa basi (26c.4); hasil resume memuat nama tool.
- Jeda approval tidak menaikkan `ask_round` (`:1044`, hanya `:921`); filter `MAX_ASK_ROUNDS` (`:1256-1264`) hanya membuang `ask_user_question` (`:662`); panggilan lain di batch yang sama mendapat `deferred` (`:1036-1037`).
- Titik sentuh 26c.1: cabang `request_connection` di `gemini_client.py:1195-1227` (tiru `request_secret`, `:1199-1203`); `resume_response.py:198-206` (`waiting_item`) dan `:235` (`_local_approval_result`).

**OAuth `state` sekali pakai dengan TTL: ada, tetapi 5 menit.** `mcp_oauth.py:31` `FLOW_TIMEOUT_SECONDS = 300.0`; `:141-149` satu alur menunggu per server; `:162-174` `deliver` hanya menerima bila state cocok, belum kedaluwarsa, dan belum selesai (di memori). `redirect_handler` (`:177-184`) membuka browser di mesin backend. 26c.5 harus mengirim tautan dan memakai TTL sekitar 10 menit.

**Lainnya.**
- `routers/admin.py`: `:149-162` advisory (`clean|advisories|malware|unchecked|skipped`); `:165-174` approve (malware menjadi 409 `package_malware`, audit, connect); `:186-200` PUT env lalu reconnect bila approved; `:243-269` `oauth/start` (400 `mcp_not_oauth`, 409 `mcp_not_approved`, 409 `mcp_oauth_waiting`); `:287-295` callback tanpa token, `state` wajib cocok.
- `mcp_manager.py:490-495` `status()` berisi id, connected, tools, error, warnings, needs_sign_in; belum ada `missing_env`. `tools_capabilities.py:87-96` hanya meneruskan id, status, transport, trusted_read_only, connected, tools, jadi `needs_sign_in` dan `error` belum terbaca agent (konteks di rencana keliru di butir ini).
- UI yang dipakai ulang: `apps/ui/src/lib/settings-api.ts:428-432, 512-522` (teks advisory dan approve), `access-section.tsx:397-404`, `describe-error.ts:94`, `lib/card-utils.ts:5` `cardKind()`.
- Isi kartu install berasal dari `curated_catalog.py:78-92` (command, args, url, auth, `requires.env`, api_hosts, read_tools).

### 13.6 Keputusan pemilik (teks dan visual, 2026-12-03)
1. Judul: `sign_in` "Sign in to {Name}"; `missing_env` "{Name} needs a key"; `approve` "Approve {Name}"; `install` "Install {Name}".
2. `missing_env`: satu field rahasia per variabel (label = nama variabel, tombol Show); "Save and connect" aktif bila semua terisi; petunjuk "Works stores them encrypted on this computer. The model never sees the values."; Cancel.
3. `approve`: ringkasan OSV selalu terlihat (command/URL dalam blok mono dan baris advisory yang sama dengan dialog Approve di Settings); malware: tanpa tombol Approve; tombol Cancel dan "Approve and connect".
4. `install`: dua klik. "Install" mengubah kartu ke keadaan `approve` dengan OSV, lalu "Approve and connect". Isi: "From the Works catalog", command/URL mono, "Needs: …", "Connects to: …", "Sign-in: …".
5. `sign_in`: tombol awal "Sign in"; saat menunggu "Waiting for you to finish signing in…" dengan spinner, tautan "Open the sign-in page again", dan Cancel.
6. Berhasil: kartu melipat menjadi satu baris aktivitas "✓ {Name} · Connected: N tools".
7. Gagal: judul "Couldn't connect to {Name}.", satu kalimat tetap per kode, lipatan "Details ▾" berisi kode galat teknis, tanpa pesan mentah server; Cancel dan Retry.
8. Dibatalkan: satu baris aktivitas redup "– {Name} · Connection cancelled"; agent lanjut tanpa connector.
9. Subjudul: "{host atau penerbit} · {reason}".
10. Tombol utama berwarna netral gelap, sama dengan Save pada kartu rahasia.
11. Inbox: kartu penuh yang sama dengan di chat, di bawah nama percakapan.
12. Teks kanal versi pendek (13.3); hanya menyebut PC.
13. Teks berjalan: "Opening sign-in page…", "Saving key…", "Checking advisories…", "Installing…", "Connecting…".
14. Kalimat galat:

| Kode | Kalimat |
|---|---|
| `sign_in_timeout` | The sign-in timed out. Try again. |
| `sign_in_denied` | The server denied the sign-in. Try again. |
| `key_not_saved` | The key couldn't be saved. Check it and try again. |
| `install_failed` | The connector couldn't be installed. Try again. |
| `connect_failed` | The server didn't respond. Check your connection or key, then try again. |
| `package_malware` | This version is reported as malware, so Works did not install it. (tanpa Retry) |

### 13.7 Persetujuan pemilik atas ADR dan mockup (2026-12-03)
Pemilik menyetujui ADR ini dan enam pilihan mockup di luar 13.6:
1. Cancel terkunci saat menyimpan, memasang, atau menyambung; aktif saat menunggu sign-in.
2. Tombol utama disembunyikan saat `sign_in` berjalan.
3. Tombol Show per field rahasia.
4. Baris Inbox: tombol "Open chat" dan lencana "Done".
5. Teks jawaban contoh sesudah berhasil atau dibatalkan.
6. Catatan peringatan di tab Kanal.

Koreksi pemilik: "buat kartu lebih ramping. menurut saya terlalu besar. kurangi sedikit". Ukuran baru kartu Connect (struktur, teks, dan keadaan tetap):

| Bagian | Lama | Baru |
|---|---|---|
| Padding kartu | 14px 16px | 12px |
| Jarak antar elemen | 10px | 8px |
| Tinggi tombol dan field di kartu | sekitar 30–31px | 28px |
| Lebar maksimum kartu | selebar kolom | 560px |
| Padding blok perintah | 8px 10px | 8px |

## 14. ADR Fase 26b: Gemini Decision 1 + Embedding 2
**Status: keputusan visual dan keputusan terbuka dijawab pemilik 2026-12-03; menunggu persetujuan ADR dan mockup (PR 26b.0).** Rencana: [rencana-fase-26b.md](design/rencana-fase-26b.md). Mockup: [mockup-fase-26b.html](design/mockup-fase-26b.html); tangkapan layar: `docs/design/screenshots/fase-26b-0/`. Fakta model dan harga berasal dari §1 rencana (dokumen resmi Google); irisan 26b.0 tidak memanggil API Google.

**Konteks.** Works sudah mengirim teks memori dan skill ke Google (`gemini-embedding-001`, 768 dim, sqlite-vec). Decision 1 (`gemini-decision-1`, `POST v1beta/decisions`, $0,10 per 1 juta token input, output $0) dipakai di dua titik: penilai smart approval dan penyaring pesan masuk Gmail, Telegram, dan WhatsApp. Pemilihan skill dan Embedding 2 ditunda ke Cadangan; routing giliran dibuang.

### 14.1 Amandemen K4: isi berkas ke Google
- Isi berkas (teks, PDF, gambar, audio, video) boleh dikirim ke Google **hanya** untuk folder yang dinyalakan pemilik di daftar folder terindeks.
- Daftar itu terpisah dari izin baca/tulis, kosong secara bawaan, hanya menerima folder yang sudah diizinkan di Access, dan setiap penambahan dikonfirmasi. Mencabut folder dari Access mencabutnya juga dari daftar. Jalur terlarang dan terlindungi (§5) tidak pernah diindeks.
- **Belum berlaku.** Fitur indeks berkas (26b.6–26b.8) ditunda; selama belum dibangun, tidak ada isi berkas yang dikirim lewat jalur ini. Berkas yang dilampirkan pemilik ke chat Gemini tidak berubah.
- Di luar isi berkas, fase ini menambah dua aliran data ke Google, masing-masing mati secara bawaan: deskripsi tindakan (smart approval dengan Judge Gemini Decision) dan teks pesan masuk (penyaring kanal).

### 14.2 Free tier dan privasi
- Pada kunci Gemini gratis, Google boleh memakai data kiriman untuk melatih model. Tier kunci **tidak bisa dideteksi lewat API**, dan pool kunci Works bisa berisi kunci gratis. Works tidak mengklaim bisa memeriksanya.
- UI: callout peringatan tetap di setiap kartu fitur Gemini, ditambah dialog konfirmasi sekali saat fitur Gemini pertama kali dinyalakan.
- Teks yang dikirim ke Decision diredaksi dulu lewat `secret_redaction`. Pola yang tidak dikenali tetap bisa lolos.
- Penyaring kanal mengirim hanya pengirim, subjek, dan teks isi sampai batas karakter. Lampiran, nama lampiran, dan media tidak dikirim.
- Isi tidak tepercaya dikirim sebagai `input`, tidak pernah sebagai `instructions`.

### 14.3 Jalur API: naik SDK `google-genai` 3.x
| Pilihan | Untung | Rugi |
|---|---|---|
| REST `httpx` (usulan rencana) | SDK `generate`/embed tidak disentuh | adapter, tipe, dan pemetaan galat ditulis sendiri |
| **Naik ke `google-genai` ≥ 3.2 (dipilih pemilik)** | tipe dan klien resmi, satu jalur klien | lompat versi mayor dari 2.28.0 bisa merusak `generate`, streaming, tool calling, embedding, gambar, dan TTS |

Syarat 26b.1: kenaikan SDK dikunci di `requirements.lock`, dukungan Python 3.14 dan keberadaan API Decision di versi itu diperiksa lebih dulu (belum diverifikasi di 26b.0), suite backend penuh 0 gagal, dan pemilik menjalankan uji live `generate`, embed, dan satu `decide`. Bila SDK 3.x tidak lolos, sesi berhenti dan bertanya; tidak diam-diam pindah ke REST.

### 14.4 Decision hanya menambah sinyal
- Decision **tidak pernah** menggantikan `permissions.py` atau `approval_policy.py`. Urutan hard block → deny → allow → session tetap di depan; penilai hanya dipanggil sesudahnya, dan saringan perintah berisiko di `smart_approval.py` tetap berlaku.
- Smart approval: `choice` low/medium/high. Hanya `low` dengan `confidence` ≥ ambang yang lolos tanpa kartu. Galat apa pun (jaringan, HTTP 400 safety, kuota, tanpa kunci) = `high`.
- Judge dipilih pemilik di Settings: **Fast model** (bawaan, jalur `light` lama) atau **Gemini Decision**. Role `decide` terisi bukan berarti fiturnya nyala. Bila Judge = Gemini Decision tetapi role `decide` kosong, jalur `light` dipakai.
- Ambang berupa preset: **Strict** 0,95 · **Normal** 0,85 (bawaan) · **Relaxed** 0,75. Relaxed meloloskan lebih banyak tindakan tanpa kartu daripada angka rencana semula.
- Penyaring kanal: sakelar per kanal, mati bawaan. Di atas ambang injeksi: `mark_tainted` + label di Inbox; HTTP 400 safety = "dicurigai"; galat lain = "tidak dinilai" dan regex `injection_scan` tetap jalan. Pesan tidak pernah dibuang otomatis. Hasil bersih tidak pernah menghapus tanda untrusted yang sudah ada.
- Biaya dicatat di `usage_calls` dan hanya ditampilkan di Usage; Settings tidak menampilkan angka biaya.

### 14.5 Embedding 2: vector lock-in dan re-embed (ditunda)
- Ruang vektor `gemini-embedding-001` dan Embedding 2 tidak kompatibel. Mengganti model berarti semua vektor (memori, skill) di-embed ulang; vektor dua model tidak boleh bercampur dalam satu pencarian.
- Prasyarat sebelum diaktifkan: jalur re-index yang benar-benar dipanggil (`backfill_embeddings` saat ini tidak), kalibrasi ulang `DEFAULT_MAX_DISTANCE`, pencatatan token embed, splitter media/PDF (input > 8.192 token dipotong diam-diam), dan harga media yang tercatat.
- Sampai saat itu `gemini-embedding-001` tetap dipakai. Mode luring tetap FTS5.

### 14.6 Keputusan pemilik (2026-12-03)
| # | Pertanyaan | Jawaban |
|---|---|---|
| P1 | Letak sakelar di Settings | Di pane terkait: smart approval dan penyaring di Approvals & safety, folder terindeks di Access |
| P2 | Folder terindeks padahal Embedding 2 ditunda | Digambar, ditandai ditunda |
| P3 | Peringatan free tier | Callout + konfirmasi sekali |
| P4 | Estimasi biaya | Hanya di Usage |
| P5 | Memilih penilai | Baris "Judge": Fast model / Gemini Decision |
| P6 | Ambang confidence | Preset Strict / Normal / Relaxed |
| P7 | Sakelar penyaring | Per kanal |
| P8 | Memilih folder terindeks | Daftar sendiri |
| P9 | Jalur API | Naik SDK 3.x (rekomendasi semula REST) |
| P10 | Rahasia dalam teks kiriman | Redaksi dulu |
| P11 | Isi yang dikirim penyaring | Teks saja, dipotong |

Keputusan lanjutan 26b.3 (pemilik, 2026-12-08): batas teks penyaring 2.000 karakter (sesudah redaksi), ambang injeksi `noul` 0,70, kontrak data Inbox memakai item `kind: "screening"` (`actionable: false`) untuk pesan ditandai plus field `screening` (`status`, `label`, `urgency`) pada item kartu izin percakapan terkait, disimpan di `app_settings` tanpa tabel baru. Tampilan visual label di UI (`apps/ui`) tetap ditahan sampai irisan UI disetujui.

## 15. ADR Fase 33.0: Workspace Shell (Tab Workspace), Side Chat, Terminal & Browser

**Status: DISETUJUI PEMILIK 2026-12-13 (irisan 33.0; seluruh rekomendasi O-1..O-6 diterima di item 140, PR #961).**
Dokumen ini merevisi ADR lama PR #855 (`fase-28-0-adr-side-chat`, dahulu §11–§12) sesuai renumber 2026-12-08 (KP-1) dan keputusan **Full Replacement Tab Workspace** (KP-3, KP-4, KP-8).
Rujukan rencana: [rencana-fase-27-36.md](design/rencana-fase-27-36.md) (§2 KP-3, KP-4, KP-8; §5 Fase 33 dan Fase 34) dan [rencana-fase-25-34.md](design/rencana-fase-25-34.md) (§5 Fase 34).
Acuan visual utama: mockup vault Obsidian `D:\Obsidian-Vaults\mockup-works-unified.html` dan simulator fokus `D:\Obsidian-Vaults\mockup-workspace-tabs-orca-works.html` (lihat [mockup-acuan.md](design/mockup-acuan.md); `mockup-bot-works-v5.html` basi untuk tata letak drawer 290 px). Mockup T12–T14 [mockup-fase-25c.html](design/mockup-fase-25c.html) dan mockup antrean/bookmark PR #855 tetap menjadi acuan isi tab terminal, browser, dan side chat.

### 15.1 Keputusan tetap dari PR #855 dan peta irisan Fase 33–34

Seluruh keputusan pemilik yang sudah final di PR #855 (`KS-1..KS-4`, `D-1..D-12`, `E-1..E-8`, `V-1..V-11`) **dipertahankan tanpa diubah** (KP-3); hanya lapisan tata letak UI yang diganti dari drawer `SidePanel` menjadi tab workspace di Fase 33–34.

#### A. Keputusan Side Chat (`KS-1..KS-4`, `D-1..D-12`, `V-1..V-8`, diputuskan 2026-11-20 & 2026-12-03)
| ID | Hal | Keputusan final (tetap) | Irisan Fase 34 |
|---|---|---|---|
| KS-1 | Tool & pewarisan | Side chat memakai tool penuh sama dengan main chat (`ask_user_question`, baca/tulis berkas, shell, memori, MCP, skill); mode kerja & folder mengikuti induk; tool tulis lewat kartu izin yang sama | 34.1 🔒 |
| KS-2 | Kartu "From side chat" | Hasil terkirim muncul di main chat sebagai kartu "From side chat" (judul tab, isi, daftar berkas diubah, tautan buka tab); tidak memicu jawaban main; dibaca agent main di giliran berikutnya | 34.2 🔒, 34.3 |
| KS-3 | Konfirmasi `send_to_main` | Agent side mengusulkan lewat `send_to_main`; konfirmasi pratinjau dapat disunting muncul di side chat (Send / Don't send); tanpa Send tidak ada yang masuk ke main | 34.2 🔒, 34.3 |
| KS-4 | Penjaga folder sibuk | Selama main chat berjalan di folder kerja yang sama, tool tulis side chat ditolak (`main_chat_busy_folder`); baca dan bertanya tetap boleh | 34.1 🔒 |
| D-1 | Kartu menunggu side chat | Migrasi `pending_tool_calls`: tambah kolom `side_chat_id` (FK cascade); unik per `conversation_id` untuk kartu main dan per `side_chat_id` untuk kartu side | 34.1 🔒 |
| D-2 | `ActionArtifact` di side chat | Dihidupkan lewat tabel keputusan baru `side_action_decisions` (`side_chat_id` FK cascade, id pesan JSON tab, `op_id`, status); verifikasi kepemilikan & sekali-pakai | 34.2 🔒, 34.3 |
| D-3 | Mode Plan di side chat | Side chat menyetujui rencananya sendiri lewat kartu rencana dan menjalankannya **tanpa mengubah mode main** (cakupan per-Run, keputusan final O-1 di §15.6) | 34.1 🔒, 34.3 |
| D-4 | "Allow for this session" | Berlaku untuk seluruh percakapan induk (main dan semua tab) lewat `permissions._session_grants` | 34.1 🔒 |
| D-5 | Main mulai saat side menulis | Dibiarkan (KS-4 satu arah); side berhenti menulis pada panggilan tool tulis berikutnya | 34.1 🔒 |
| D-6 | Send saat main sibuk/menunggu | Diantrekan di server (tabel `side_proposals`: `proposed`, `queued`, `sent`, `declined`), tampil di atas composer main, disisipkan otomatis oleh server dalam satu transaksi setelah Run main selesai (termasuk setelah restart) | 34.2 🔒, 34.3 |
| D-7 | Batas isi kartu | Isi 8.000 karakter (`MAX_TURN_CHARS`), judul 120 (`MAX_TITLE_CHARS`), daftar berkas 50 path relatif dari checkpoint tab (sisanya `+N more`); validasi ulang di server | 34.2 🔒 |
| D-8 | Hapus tab saat izin menunggu | Langsung terhapus tanpa kartu/dialog konfirmasi (keputusan pemilik 2026-12-16, mengubah "Minta konfirmasi"); hentikan Run tab, hapus kartu menunggu/usulan/keputusan belum diterapkan (cascade), anggap ditolak; berkas yang sudah ditulis tetap bisa di-rollback dari checkpoint induk | 34.1 🔒, 34.3 |
| D-9 | Pencatatan & belajar memori | `audit_log`, checkpoint (diberi label "side chat" di daftar rollback), belajar memori latar, dan simpan otomatis memori **semuanya jalan**; gerbang sumber tidak tepercaya (`learning.untrusted_source`) tetap berlaku; incognito tetap dikecualikan | 34.1 🔒 |
| D-10 | Tombol manual "Send to main chat" | Membuka kartu konfirmasi yang sama dengan `send_to_main` dan menghasilkan kartu "From side chat" (menggantikan jalur prefill composer `setChatPrefill` dan IPC `side-chat:send-to-main`) | 34.2 🔒, 34.3 |
| D-11 | Side chat dari kanal remote | Tidak ada; rute side chat dan antrean tidak masuk `remote_access.ALLOWED` | 34.1 🔒, 34.2 🔒 |
| D-12 | Bentuk kartu "From side chat" | Baris `messages` (`role='user'`) dengan kolom baru `side_card` (JSON); `origin` membawa tanda tidak tepercaya bila tab memakai sumber web; digabung pembangun riwayat dengan giliran user berikutnya | 34.2 🔒 |
| V-1..V-8 | Pilihan visual side chat | V-1..V-5: kartu izin/ask user di transkrip, pratinjau langsung bisa disunting, galat KS-4 di transkrip, kartu main memuat judul & isi, header teks A. V-6..V-8: antrean berupa bubble teks tipis di atas composer main dengan aksi `Edit` & `Remove`, catatan satu baris di transkrip side chat | 34.3 |

#### B. Keputusan Terminal, Browser & Data Browser (`E-1..E-8`, `V-9..V-11`, diputuskan 2026-12-03)
| ID | Hal | Keputusan final (tetap) | Irisan Fase 34 |
|---|---|---|---|
| E-1 | Env terminal | Env pengguna dikurangi variabel `WORKS_*`, nama kunci penyedia, nama yang memuat kata rahasia, dan `*_URL`/`*_URI`/`*_DSN` berkredensial (34.15 G-7); rahasia Works di `secret_store` tidak pernah masuk env PTY | 34.4 🔒 |
| E-2 | Batas proses PTY | Paling banyak 6 proses PTY serentak (termasuk kartu Run code block); seluruh PTY dibersihkan saat tab, jendela, atau aplikasi ditutup | 34.4 🔒, 34.11 🔒 |
| E-3 | Pyodide | Dibuang saat 34.11 (hapus `code-run-panel.tsx`, `lib/python-runner.ts`, `lib/python-frame.js`, tesnya, dan izin CSP `https://cdn.jsdelivr.net/pyodide/`); Run code block memakai PTY lokal lewat kartu izin | 34.11 🔒 |
| E-4 | Partisi tab browser | Satu partisi persisten bersama, terpisah dari sesi Works, tanpa preload Works, tanpa IPC Works, `sandbox` & `contextIsolation` aktif | 34.6 🔒 |
| E-5 | Data browser | Diputuskan pemilik 2026-12-16 ([adr-impor-data-browser.md](design/adr-impor-data-browser.md)): (1) Clear browsing data aktif (34.7); (2) impor bookmark HTML aktif lewat 34.10; (3) impor cookie dari berkas ekspor (usulan 34.14); (4) impor **langsung dari profil Chrome/Edge/Firefox** untuk bookmark, riwayat (query/fragment dibuang, maks 2.000 entri), dan cookie Firefox saja, dengan syarat ADR: satu kategori per dialog, konfirmasi OS, snapshot lalu hapus, batas entri, `audit_log` tanpa nilai, agent tidak pernah membaca data impor; (5) kata sandi tersimpan ditunda sebagai irisan terpisah setelah vault Works punya UI kelola; **ditolak:** cookie Chrome/Edge langsung (v20 app-bound, teknis), Extensions, Profile. Irisan implementasi hanya USULAN sampai pemilik menyetujui tiap dispatch | 34.7, 34.10 🔒, 34.13, 34.14 🔒 (usulan) |
| E-6 | Unduhan browser | Diizinkan lewat dialog simpan Windows; selalu tanya lokasi, nama berkas disanitasi, tidak pernah dibuka/dijalankan otomatis | 34.6 🔒 |
| E-7 | Enkripsi cookie | Aktifkan fuse Electron `EnableCookieEncryption` saat build; diverifikasi pada pemasangan lama di awal 34.6 | 34.6 🔒 |
| E-8 | "Always allow \<interpreter\>" | Berlaku untuk percakapan itu sampai Works ditutup | 34.11 🔒 |
| V-9..V-11 | Visual impor bookmark | Impor bookmark langsung di halaman tab baru (bukan sheet), pilih per folder, hasil tampil sebagai daftar di halaman tab baru | 34.10 🔒 |

#### C. Pemetaan nomor irisan lama PR #855 → Fase 33–34 terkini
| Lama (PR #855) | Baru (Fase 33–34) | Ringkasan isi |
|---|---|---|
| 28.0 | **33.0 ⏸** | Revisi ADR ini (Full Replacement Tab Workspace + keputusan tetap PR #855) |
| *(baru)* | **33.1–33.6, 33.9** | Shell workspace: `WorkspaceLayoutModel`, `WorkspaceTabBar`, split/kolase, menu `+` 3 lapis, hover/ContextMenu/Pop out, `ChatLandingState`, audit |
| 28.1 | **34.1 🔒** | Tool penuh side chat (KS-1, KS-4, D-1, D-3, D-4, D-5, D-8, D-9, D-11) |
| 28.2 + 28.2b | **34.2 🔒** | `send_to_main`, antrean `side_proposals`, kartu `side_card`, `ActionArtifact` `side_action_decisions` (KS-2, KS-3, D-2, D-6, D-7, D-10, D-12) |
| 28.3 + 28.4 | **34.3** | Side chat sebagai jenis tab native di `WorkspaceTabBar`, kartu "From side chat" + antrean di main, pensiun `SidePanel`, pop out ke jendela OS tetap (KP-3, KP-4, V-1..V-8) |
| 28.5, 28.6 | **34.4 🔒, 34.5** | Mesin terminal `node-pty` (E-1, E-2) + tab terminal `@xterm/xterm` |
| *(baru 2026-12-09)* | **34.5b 🔒, 34.5c** | Server hook loopback + status agent di PTY (KO-2, KO-17) + Agent CLI di tab terminal |
| 28.7, 28.7b | **34.6 🔒, 34.7** | Tab browser `WebContentsView` (E-4, E-6, E-7) + halaman tab baru, Suggested Web, menu ⋯ (D3) |
| *(baru)* | **34.8 🔒** | Works Browser di tab untuk `browser_control.py` & klik `SourcesCard` (D4). Status: tautan `SourcesCard` + pengaturan = PR dibuka (UI, `openLink`); navigasi agent = 34.9c |
| 28.7c, 28.7e | **34.9 🔒, 34.10 🔒** | Grab element + Draw on screenshot; impor bookmark HTML (E-5, V-9..V-11) |
| 28.8 | **34.11 🔒** | Run code block = terminal PTY di dalam kartu; buang Pyodide (E-3, E-8) |
| 28.7d | **34.12 ⏸🔒** | Spike Picker Google Drive di tab browser Works |
| 28.7f, 28.7g | **34.13 ⏸, 34.14 🔒** | ADR lanjutan impor cookie → implementasi impor cookie (E-5) |
| 28.9 | **34.15** | Audit fase + dokumen + uji live pemilik + rilis 1.13.1 |

---

### 15.2 Kontrak arsitektur Full Replacement Tab Workspace (Fase 33)

Sesuai KP-3, KP-4, dan KP-8, area tengah Works bukan lagi satu halaman chat tunggal dengan drawer `SidePanel` terpisah, melainkan **Browser-Tab Workspace** dengan pohon split pane 1–4 grup selaras `mockup-works-unified.html` dan `mockup-workspace-tabs-orca-works.html`. Halaman non-tab di `AppSidebar` (`Inbox`, `Knowledge`, `Tasks`, Q3) tetap berupa rute sidebar penuh; `Settings` adalah halaman yang mengisi seluruh jendela dan menggantikan `AppSidebar` selama terbuka (36.0a, mencabut "modal layar penuh" Fase 32.7): tanpa overlay dan tombol X, dengan "Back to app" dan Escape untuk kembali ke halaman semula; halaman di baliknya disembunyikan sehingga chat, terminal, dan tab browser tetap hidup. Tetap tanpa kontrol `Settings size` / atribut `data-settings-size` (PR #957).

#### 1. `WorkspaceLayoutModel` dan `TabGroupLayoutNode` (33.1)
Model data murni (tanpa dependensi React/DOM) di `apps/ui/src/lib/workspace/`:

```ts
type WorkspaceTabKind =
  | "chat"          // Percakapan umum (atau ChatLandingState bila kosong)
  | "bot-chat"      // Percakapan Bot (Fase 35; stub/registry siap sejak 33.1)
  | "side-chat"     // Side chat terikat percakapan induk (native penuh di 34.3)
  | "terminal"      // Terminal PTY xterm.js atau Agent CLI (34.5 / 34.5c)
  | "browser"       // Works Browser WebContentsView (34.6 / 34.7)
  | "file-preview"  // Pratinjau berkas / diff read-only di tab
  | "bot-settings"; // Konfigurasi vertikal Bot (Fase 35.7)

interface WorkspaceTab {
  id: string;
  kind: WorkspaceTabKind;
  title: string;
  customTitle?: string;
  isPinned: boolean;
  isPinnedHome?: boolean; // Khusus tab Home di PinnedHomeTabSlot kiri
  color: string | null;   // 6 pilihan warna (null = tanpa titik warna)
  status: "idle" | "running" | "working" | "waiting" | "question" | "unread" | "done";
  // Payload diskriminasi & visual chip per jenis tab:
  conversationId?: string; // chat, bot-chat, side-chat (induk)
  sideChatId?: string;     // side-chat
  botId?: string;          // bot-chat, bot-settings
  providerId?: string;     // cadangan logo provider chip tab chat
  botAvatarUrl?: string;   // avatar opsional (disanitasi) chip tab bot-chat / bot-settings
  shellId?: "pwsh" | "cmd" | "git-bash" | "wsl" | "agent-cli"; // terminal
  agentCliId?: string;     // terminal agent CLI (34.5c)
  url?: string;            // browser
  filePath?: string;       // file-preview
}

interface TabGroup {
  id: string;
  tabs: WorkspaceTab[];
  activeTabId: string | null;
  recentTabIds: string[];  // Urutan MRU untuk Ctrl+Tab & fallback saat tab ditutup
}

type TabGroupLayoutNode =
  | { type: "leaf"; groupId: string }
  | { type: "split"; direction: "horizontal" | "vertical"; ratios: number[]; children: TabGroupLayoutNode[] };

interface WorkspaceLayoutModel {
  version: 1;
  root: TabGroupLayoutNode;
  groups: Record<string, TabGroup>;
  activeGroupId: string;
  preset: "1" | "2x1" | "1x2" | "1+3" | "2x2" | "4x1" | "custom";
  filledGroupId: string | null; // Fill sementara satu pane (⤢ / ⤡)
}
```

- **Pinned Home (`isPinnedHome`):** maksimal satu tab per konteks Bot/Home yang ditempatkan di `PinnedHomeTabSlot` sisi kiri `WorkspaceTabBar`, dipisahkan garis vertikal `border-strong`, tidak punya tombol tutup `×`, dan dilewati oleh `Close Others`.
- **MRU (`recentTabIds[]`):** setiap aktivasi tab memindahkan `tabId` ke akhir `recentTabIds`. Saat tab aktif ditutup, fokus jatuh ke elemen terakhir `recentTabIds` yang masih ada (bukan sekadar indeks sebelah). `Ctrl+Tab` / `Ctrl+Shift+Tab` berputar mengikuti urutan MRU dalam grup aktif.
- **Persistensi & restore aman (keputusan final O-3, O-5 — 2026-12-13, lihat §15.6):**
  - Model diserialisasi ke penyimpanan lokal (`localStorage` per mesin, O-5) dengan skema berversi (`version: 1`) dan migrasi/fallback aman ke layout tunggal `1` bila korup.
  - **Aturan restore aman (wajib):**
    - `terminal`: **tidak pernah menjalankan ulang proses PTY atau perintah lama otomatis** saat Works dibuka ulang. Tab dipulihkan dalam keadaan dormant ("Session ended · Click to start \<shell\>") sampai pemilik mengklik tombol mulai (O-3).
    - `browser`: **tidak pernah memuat ulang URL eksternal otomatis** di latar belakang saat restore (mencegah kebocoran jaringan tak terduga dan beban memori `WebContentsView`). Tab dipulihkan dalam keadaan dormant dengan judul & URL tersimpan (atau `works://new-tab`), baru menempelkan `WebContentsView` saat tab diaktifkan dan pemilik memuatnya (O-3).
    - `chat` / `bot-chat` / `side-chat` / `file-preview` / `bot-settings`: pulih berdasarkan ID/path; bila target sudah dihapus di DB atau disk, tab dibuang bersih saat restore.

#### 2. `WorkspaceTabBar`, Split, Resize & Preset Kolase 1–4 Pane (33.2, 33.3, F5)
- **Geometri & warna `WorkspaceTabBar` (revisi keputusan pemilik 2026-12-13, item `#144` / `e1827` & `#145` Fase 33.4, selaras perilaku Orca + keputusan 1A/2A/3A):** tinggi **`48 px`** (`h-12`, setara `TOOLBAR_HEIGHT` & `AppToolbar`), latar **`bg-background`** (`--bg`: `#0a0a0a` dark, `#ffffff` light, `#f3ecdc` tasku-light) menyatu dengan area tombol `minimize`/`fullscreen`/`close` (`titleBarOverlay`), pil tab tinggi **`32 px`** (`h-8`), lebar maksimum `160 px` (`max-w-40`) dengan elipsis judul, dan ikon SSOT `16 px` di kiri lewat `WorkspaceTabIcon` untuk seluruh 7 jenis tab:
  - `chat`: `<ProviderLogo fallbackVariant="initial" />` sesuai prioritas **2A** (model eksplisit percakapan / `pendingModel` → model pesan asisten terakhir → role default chat di Settings → fallback `Sparkles`); penyedia dikenal tanpa SVG resmi (`deepseek`, `groq`, `cerebras`, `together`, `fireworks`, `llamacpp`, `jan`, `vllm`) menampilkan lencana inisial huruf pertama (bukan ikon `Bot`);
  - `bot-chat`: `botAvatarUrl` tersanitasi bulat `size-4` dengan fallback `onError` ke `Bot`;
  - `bot-settings`: `botAvatarUrl` tersanitasi bulat `size-4` disertai lencana gear `Settings` kecil di sudut kanan bawah (atau ikon `Settings` saat tanpa avatar) agar langsung berbeda dari `bot-chat`;
  - `side-chat`: ikon `MessageSquare`;
  - `terminal`: `BrandLogo` lokal ber-`PROVENANCE.md` untuk `pwsh` (`powershell.svg`), `git-bash` (`git.svg`), `wsl` (`wsl.svg`), `agent-cli` (`claude`, `codex`, `gemini`, `hermes`, `openclaw`), serta `Terminal` untuk `cmd` / fallback;
  - `browser`: menghormati restore aman **O-3** (`dormant !== false` atau `works://new-tab` → ikon `Globe` tanpa permintaan jaringan); saat aktif (`dormant === false`) dan URL `https://` ber-hostname publik valid, memuat favicon via proksi lokal `loadLocalFavicon(/api/favicon?domain=...)` (`blob:` URL aman CSP) dengan fallback ke lencana inisial domain semantik (`domainInitial(hostname)`, juga untuk `http://`/`localhost`/offline/404);
  - `file-preview`: `<FileTypeIcon />` (`h-4 w-auto`) sesuai ekstensi (`pdf` merah, `doc`/`docx` biru, `xls`/`xlsx`/`csv` hijau, kode slate termasuk `yml`/`yaml`/`toml`/`xml`/`ps1`/`bat`/`cmd`/`env`/`log`/`ini`/`sh`, fallback `FileText`),
  disertai titik warna opsional (`6 px`), indikator status (`working`/`running` kuning berkedip, `waiting`/`question` oranye, `unread` biru aksen, `done` hijau), dan ikon pin `📌` atau tombol tutup `×` (`size-5`). Pada pane sempit (`<= 380 px`), label judul `PinnedHomeTabSlot` diringkas agar pil tab aktif tetap terbaca dan strip tab bebas scrollbar horizontal (`.workspace-tab-strip`).
- **Slot aksi kanan `/chat`, inline run-status (`1A`) & tanpa pengulangan judul di badan pane:** `/chat` tidak lagi menampilkan baris `AppToolbar` maupun bilah atas `"Layout"` / tombol pemicu preset di bar atas. Kanvas split mengisi 100% `<main>` rata tepi mulai `y = 0` sehingga seluruh tab bar pane baris atas sejajar horizontal langsung dengan tombol kontrol jendela OS; aturan drag jendela `.workspace-top-drag` berlaku pada semua pane baris atas (`isTopRow`), tombol `Open navigation` (`!docked`, `< 900 px`) hanya muncul di pane kiri atas (`isTopRow && isLeftEdge`), sedangkan ruang aman `.workspace-titlebar-clearance` hanya dipasang pada pane kanan atas (`isTopRow && isRightEdge`). Saat percakapan aktif pada pane fokus (bukan `ChatLandingState` kosong), slot kanan `WorkspaceTabBar` hanya menampilkan menu `⋯` (`ConversationMenu` yang sementara memuat 3 aksi OS `Show browser`, `Open work/home folder`, `Open terminal` hingga Fase 34.5/34.8) dan toggle `◫` (`SessionRail`); indikator status giliran aktif (`Working…`, badge `Plan`, `"Waiting for you"`) dipindahkan ke `ActivityRunStatus` secara inline di dalam `[data-chat-column]` dan menghilang saat selesai diganti `TurnSummary`. Badan pane tidak aktif, `WorkspaceTabViewport`, dan `SideChatPanel` (`"Reads this conversation · nothing here is added to it"`) tidak mengulang judul tab/percakapan di badan konten. `AppToolbar` tetap dipakai halaman non-tab (`Inbox`, `Knowledge`, `Tasks`, `Pair`).
- **Interaksi tab & menu klik kanan split (`WorkspaceTabContextMenu`, poin 4 revisi item `#144`):** klik kiri aktifkan; klik tengah (`auxclick` button 1) tutup tab non-pinned; drag-and-drop mengurutkan ulang tab di strip atau memindahkan tab antar grup split; seret tab ke tepi pane (kiri/kanan/atas/bawah) melakukan *drag-to-split* selama jumlah pane belum mencapai batas 4 (keputusan final O-4 di §15.6). Klik kanan pada tab (atau fallback area kosong strip) membuka `ContextMenu` berisi `Move Tab to Split` (`Right`, `Left`, `Down`, `Up` — bekerja pada grup 1-tab maupun multi-tab, nonaktif untuk `PinnedHome` atau bila pane mencapai 4), `Layout Presets` (`1`, `2×1`, `1×2`, `1+3`, `2×2`, `4×1`, `Restore split layout`, `Reset proportions`), `Close` (`Ctrl+W`), dan `Close Others`.
- **Split, Resize & Swap (F5):**
  - Handle resize `resizer-v` / `resizer-h` memakai garis pemisah rata tepi `1 px` (`bg-border`) antar saudara di `TabGroupLayoutNode` dengan area seret melayang `8 px` dan sorotan `2 px` `bg-primary` saat hover/fokus/seret, batas lebar minimum pane `190 px` (`140 px` vertikal) dan rasio minimum `14%` (horizontal) / `18%` (vertikal).
  - Saat multi-pane aktif (`> 1` pane), setiap `WorkspaceTabBar` menampilkan handle `⋮⋮` di kiri untuk *drag-and-drop swap* posisi pane dan tombol `⤢` / `⤡` di kanan untuk mode *Fill* sementara satu pane.
  - **Preset kolase 1–4 pane** (`1`, `2×1`, `1×2`, `1+3`, `2×2`, `4×1`) plus `Reset proportions` (mengembalikan rasio pane dan lebar sidebar ke bawaan 245 px) dipicu lewat menu klik kanan `Layout Presets`. Memilih preset `4×1` otomatis melipat `AppSidebar` ke mode rail `54–56 px` agar 4 kolom tetap terbaca; memilih `1` atau `2×1` membukanya kembali.
  - Grup tab yang tersisa saat preset mengecil (mis. dari `2×2` ke `2×1`) tidak menghapus tab: tab dari grup tersembunyi tetap utuh di model dan dapat dipulihkan saat kembali ke 4 pane atau dicari lewat Omnibox.

#### 3. Menu `+` Tiga Lapis Berbasis Registry (33.4, D2, H3)
Setiap jenis tab dan preset peluncur mendaftar ke `TabTypeRegistry` (`apps/ui/src/lib/workspace/tab-registry.ts`: `id`, `kind`, `label`, `group`, `isAvailable({ isDesktop })`, `canCreate`, `createDefault`) serta berbagi `WorkspaceTabIcon` sebagai resolver ikon SSOT antara chip tab dan menu `+`. Tombol `+` (`shrink-0`) berada tepat di sisi kanan `[data-workspace-tab-strip]` (tanpa `flex-1` pada strip tab agar menempel rapat ke pil tab terakhir dan tetap terlihat saat tab meluap), diikuti `[data-workspace-tab-spacer]` (`flex-1 h-full` tanpa `data-no-drag`) yang mempertahankan drag jendela OS, drop target strip, dan menu klik kanan area kosong sebelum `[data-workspace-tab-actions]`. Mengklik tombol `+` membuka popover `NewTabMenu` (`w-80` / `320 px`, `bg-popover`, `border-border-strong`, `rounded-xl`, `shadow-popover`, `z-(--z-menu)`, `collisionPadding={8}`, sambil tetap menghormati prop `onNewTab` khusus bila diberikan) dengan tiga lapis:
1. **Lapis 1 — Omnibox:** input pencarian langsung (`autoFocus`, navigasi `ArrowUp`/`ArrowDown`/`Enter`/`Escape`) yang menyaring tab terbuka di seluruh grup split (klik melompat fokus ke grup & tab tersebut), mendeteksi URL/host (`http://`, `https://`, `localhost`, domain → buka tab `browser` non-dormant `dormant: false` dengan `sanitizeBrowserUrl`), path berkas lokal / ekstensi (`file-preview`), percakapan recent, Bot tersedia, serta entri `TabTypeRegistry`.
2. **Lapis 2 — Accordion Vertikal Scrollable `Create tab` yang Dapat Diatur:** header memakai tombol toggle accordion (`data-new-tab-create-toggle`, ikon `ChevronDown`/`ChevronRight` `icon-sm`, tersimpan ke `localStorage` kunci `works.workspaceCreateAccordion.v1`, default terbuka) di kiri dan tombol `Customize` di kanan. Daftar aksinya menampilkan baris vertikal penuh selebar wadah (`max-h-36 space-y-0.5 overflow-y-auto`, gaya baris seragam dengan daftar hasil Lapis 3, dilengkapi ikon SSOT di kiri serta lencana kategori `Shell`/`Browser`/`File`/`Chat` di kanan) untuk `PowerShell`, `Git Bash`, `Works browser`, `Open file`, `Side chat`, serta `Command prompt` & `WSL` lewat panel `Customize` inline terbatas tinggi (`max-h-36 space-y-1 overflow-y-auto`, `<Checkbox>` tersimpan ke `localStorage` kunci `works.workspaceCreateRow.v1`). Aksi `Open file` membuka mode pilih file inline di dalam popover (tanpa `window.prompt()`, mendukung `pickFile` desktop jika tersedia dan input path langsung).
3. **Lapis 3 — Daftar Dinamis & Peluncur Konteks Bot:** saat grup aktif sedang membuka konteks Bot (`botId` pada tab aktif atau `PinnedHomeTabSlot`), menampilkan `"New chat with <Bot>"` berbadge `"Context"`, daftar Bot lain, `"New general chat"` (disertai `startNewConversation()`), dan `"Bot settings: <Bot>"`. Saat non-Bot, menampilkan `"New general chat"`, peluncur CLI (`Claude Code`, `Codex`, `Gemini CLI`, `Hermes`, `OpenClaw`), dan percakapan recent terfilter.

#### 4. Hover Card, `TabContextMenu`, Warna Tab & "Pop out to window" (33.5, KP-4)
- **Hover card tab (`WorkspaceTabHoverCard`):** saat kursor diam di atas pil tab (termasuk `PinnedHomeTabSlot`), tampil pratinjau ringkas (`TooltipContent` Fase 29 dengan `side="bottom"`, `align="start"`, `sideOffset={12}`, atribut `data-tab-hover-card`, judul penuh + baris `Original:` bila direname, jenis tab, status/pinned/dormant badge, dan detail kontekstual seperti URL browser, `filePath`, shell terminal, percakapan induk `side-chat`, atau provider/bot); selalu berada di bawah `WorkspaceTabBar` (`>= 48px`) agar aman dari strip kontrol jendela OS, dan tertutup segera saat klik kanan atau mulai drag tab.
- **`WorkspaceTabContextMenu` (klik kanan pil tab):**
  - `Move tab to split > Right` (`Ctrl+\`) — membuka/memindahkan tab berdampingan di pane sebelah (termasuk pintasan `Ctrl+\` / `Cmd+\` non-dialog di `/chat`).
  - `Layout presets >` — prasetel 1×1 hingga 4×1 dan kontrol tata letak split.
  - `Pop out to window` — **hanya dirender pada tab `side-chat` di Electron desktop** ketika `window.works?.desktop?.openSideChatWindow` tersedia (KP-4), melepas tab dari strip ke jendela OS terpisah lewat `window-bridge.ts` (`apps/desktop/src/side-chat-window.mjs`) dan memulihkan tab kembali ke grup asalnya saat jendela ditutup atau dikembalikan. Tidak tampil pada jenis tab lain atau di web-remote.
  - `Pin tab` / `Unpin tab` (dinonaktifkan untuk `PinnedHomeTabSlot` permanen).
  - `Change title…` (`F2`) — membuka `<PromptDialog>` tunggal terkendali di `WorkspaceProvider` (tanpa `window.prompt()`) untuk mengubah `customTitle` lokal tab atau mengembalikannya saat disamakan dengan judul asal.
  - `Tab color` — 6 pilihan swatch lingkaran memakai token warna semantik `[null, "blue", "green", "yellow", "red", "purple"]` (`data-tab-color-option` & `[data-tab-color]` pada pil).
  - `Close` (`Ctrl+W`, nonaktif bila pinned) dan `Close others` (gaya destruktif; menyisakan tab target dan tab pinned).

#### 5. `ChatLandingState` & `WorkspaceLandingFrame` (33.6, H1–H4)
- `WorkspaceLandingFrame` (`data-workspace-landing-frame=""`) menyediakan kerangka vertikal terpusat bersama (dipakai `ChatLandingState`, pratinjau kosong `WorkspaceInactiveChatPane`, dan `BotFirstScreen` pada Fase 35.6) dengan penyesuaian responsif `@container workspace-pane` pada `<= 440 px` dan `<= 340 px` agar pane split `2×1`, `2×2`, dan `4×1` tetap bebas overflow horizontal.
- Tab `chat` baru tanpa pesan menampilkan `ChatLandingState` (`data-chat-landing=""`): sapaan terpusat ("Hi there! What can I help with?"), `<ChatComposer variant="landing" />` selebar kolom chat beradius `rounded-2xl` (`16 px`, KB-10) yang mendukung penuh perintah slash/mode/model + `DockHint` bila `slashHint` aktif, serta 4 chip saran `KU-1` ("Research a topic", "Write code in my folder", "Set a daily reminder", "Draft an email") yang mengisi composer tanpa langsung mengirim dan memindahkan fokus + kursor ke akhir teks.
- Berpindah ke tab `chat` kosong baru memfokuskan `[data-composer-input]` secara lembut (mempertahankan kondisi lipat KD-2) hanya bila tidak ada dialog modal atau `NewTabMenu` terbuka; `WorkspaceInactiveChatPane` untuk tab `chat` kosong menampilkan pratinjau baca-saja seragam (`data-inactive-chat-landing=""`, `"Click pane to start chatting"`) tanpa memasang `ChatComposer` kedua.
- Slot aksi kanan `WorkspaceTabBar` (`⋯` `ConversationMenu` dan toggle `◫` `SessionRail`) tetap tersembunyi di state kosong (selaras B2 / Fase 30.2); begitu pesan pertama dikirim atau percakapan dimuat, slot aksi tersebut tampil di `WorkspaceTabBar` (tanpa baris `AppToolbar` terpisah), transkrip percakapan dimuat, dan judul tab diperbarui dari pesan/judul percakapan (tanpa menimpa `customTitle`), sedangkan status berjalan/`Waiting for you`/`Plan` tampil inline di `[data-chat-column]` lewat `ActivityRunStatus`.

#### 6. Transisi Pensiun `SidePanel` hingga Fase 34.3 (KP-3, KP-4)
Agar Fase 33 tetap terisolasi dan tidak memutus fitur side chat sebelum Fase 34 selesai:
- **Selama Fase 33 (33.1–33.6):** `WorkspaceTabBar` membungkus area tengah aplikasi; tab `chat` merender alur `routes/chat.tsx`. Drawer lama `SideChatLayout` (`components/side-chat-layout.tsx`, `chat-side-chat.tsx`) tetap hidup sementara sebagai jalur cadangan bagi side chat sampai backend 34.1–34.2 siap.
- **Pada Fase 34.3 (Cutover & Pensiun):**
  - Jenis tab `side-chat` diaktifkan penuh di `TabTypeRegistry` (mendukung kartu izin, kartu ask user, kartu rencana D-3, `ActionArtifact` D-2, kartu konfirmasi `send_to_main` + tombol manual D-10, galat KS-4, dan catatan antrean V-8).
  - Komponen drawer lama `components/side-chat-layout.tsx`, `components/side-chat-layout-menu.tsx`, `lib/side-chat/layout.ts` (mode kiri/kanan/atas/bawah/mengambang lama) **dipensiunkan dan dihapus**, bersama rujukan `sidePanelOpen` di `routes/chat.tsx` (`marginCardsAllowed`).
  - `apps/desktop/src/side-chat-window.mjs`, `apps/ui/src/components/side-chat-window.tsx`, dan `apps/ui/src/routes/side-chat-window.tsx` **dipertahankan** untuk aksi `Pop out to window` (KP-4), dengan header teks baru (mengganti "nothing here is added to it") dan komponen konten side chat yang sama dengan tab `side-chat`.

#### 7. Baca dan pantau berkas untuk `file-preview` (34.18a, PB-1 sampai PB-5)
Renderer hanya meminta; proses utama membaca (`apps/desktop/src/file-preview-ipc.mjs`); backend hanya memutuskan. Jembatan: `window.works.desktop.files` (tipe `DesktopFiles` di `apps/ui/src/lib/api.ts`). Tab belum menampilkan isi (34.18b).

| IPC | Argumen | Hasil |
|---|---|---|
| `file:read` | `path`, `conversationId` | `{ok, path, size, mtimeMs, binary, content}`; `content` = `null` bila biner |
| `file:watch` | `path`, `conversationId` | `{ok, id}`; peristiwa `file:changed` hanya membawa `id` |
| `file:unwatch` | `id` | - |
| `file:pick` | tanpa argumen | `{ok, path}`; satu-satunya cara memberi izin per berkas di luar folder |

Gagal: `{ok:false, code}` dengan `invalid_path`, `denied`, `forbidden`, `not_found`, `not_file`, `too_large`, `changed`, `unreadable`, `unavailable`, `limit`, `canceled`.

Keputusan akses: `POST /api/permissions/file-access` menerima `access` (`read` bawaan, `readwrite` untuk simpan) dan menjawab `{inside, forbidden, canonical}` dari folder izin, folder kerja percakapan, dan `forbidden_reason`; tidak pernah mengembalikan isi dan tidak ada di daftar rute perangkat remote. Folder izin dan folder kerja sendiri bisa ditambah oleh UI lewat API yang sudah ada, tanpa dialog ([security-model.md](security-model.md) §22).

#### 8. Simpan aman .docx/.xlsx/.csv (34.19c)
`apps/desktop/src/file-save.mjs`, dipasang `file-preview-ipc.mjs`. Aturan: [security-model.md](security-model.md) §24.

| IPC | Argumen | Hasil |
|---|---|---|
| `file:edit` | `path`, `conversationId` | `{ok, id, path, hash, data}` |
| `file:save` | `id`, `data`, `baseHash`, `{overwrite}` | `{ok, hash, unchanged?}` |
| `file:save-copy` | `id`, `data` | `{ok, path, hash}`; tujuan dari dialog simpan |
| `file:versions` | `id` | `{ok, versions}` |
| `file:restore` | `id`, `versionId`, `baseHash` | `{ok, hash, data, unchanged?}` |

Kode gagal tambahan: `unsupported`, `mismatch`, `read_only`, `locked`, `disk_full`, `backup_failed`, `write_failed`.

---

### 15.3 Rincian teknis Side Chat, Terminal & Browser (Fase 34)

#### 1. Side Chat di backend & tab (34.1–34.3)
- **Giliran tercatat bukan incognito:** `is_incognito` tidak lagi dipaksa `True` untuk `side_chat_mode` (incognito asli tetap incognito). Pesan tetap disimpan di `side_chats.messages` (JSON, batas 524.288 karakter; aktivitas tool diringkas). Untuk giliran bertool, **server menjadi satu-satunya penulis** `side_chats.messages` (termasuk resume) agar tidak balapan dengan PATCH renderer (`lib/side-chat/store.ts`).
- **Isolasi `Run` & pembaca `pending_tool_calls`:** `Run` mendapat `side_chat_id` dengan `conversation_id` induk. `active_for` mengabaikan Run side; pembersihan `steer_inbox`, `ai_status`, dan `goals` induk tidak disentuh. Maksimal 1 Run per tab (`409 side_chat_busy`). Seluruh pembaca `pending_tool_calls` (pemulihan kartu main, kanal Telegram/WhatsApp, Inbox, aktivitas) wajib menyaring `side_chat_id` agar kartu side tidak bocor ke main atau kanal remote. Inbox menampilkan `"<judul percakapan> · side: <judul tab>"`.
- **Penjaga KS-4:** fungsi turunan dari `busy_in_folder` (`run_manager.py`) yang hanya menghitung Run **bukan side** (termasuk `stop_requested`). Diperiksa tepat sebelum setiap eksekusi tool tulis (termasuk saat resume pasca-izin); gagal dengan `main_chat_busy_folder`. Shell selalu dihitung tulis.
- **`send_to_main`, antrean & `ActionArtifact`:** tabel `side_proposals` (D-6) dan `side_action_decisions` (D-2); kolom `messages.side_card` (D-12). `SIDE_CHAT_INSTRUCTION` ditulis ulang dan pengalihan `needs_main_chat`/`REDIRECT_TEXT` dihapus.

#### 2. Terminal tertanam, Hook Status & Run Code Block (34.4–34.5c, 34.11)
- **Mesin PTY (`apps/desktop/src/terminal-pty.mjs`, 34.4):** `node-pty` di proses main Electron; UI memakai `@xterm/xterm` di tab `terminal` (34.5). Daftar shell tetap terdeteksi (`PowerShell`, `Command Prompt`, `Git Bash`, `WSL`); IPC `open` menerima id shell (bukan path/argumen bebas), `cwd` = folder kerja percakapan (fallback home), env sesuai E-1, batas 6 PTY serentak termasuk kartu Run (E-2). IPC hanya diterima dari jendela Works (`assertTrusted`, frame utama), tidak tersedia di web-remote. Keluaran terminal tidak masuk DB, log, atau konteks agent.
- **Server hook & Agent CLI di terminal (34.5b, 34.5c — KO-2, KO-17):** server hook loopback `127.0.0.1` di proses main (`agent-hooks.mjs`) dengan token acak per sesi, menyuntik `WORKS_PANE_KEY`, `WORKS_AGENT_HOOK_PORT`, `WORKS_AGENT_HOOK_TOKEN` ke PTY. Hook hanya melapor status (tidak memutuskan izin) dan dipasang **per peluncuran** dari folder data Works tanpa mengubah konfigurasi global pemilik (`~/.claude/settings.json`, `config/hooks.json` `agy`). Prioritas status: `hook > OSC 7501 > glyph judul terminal`. Agent CLI (katalog ±47 agent, KO-17) diluncurkan dari menu `+` dengan chip status di tab dan dukungan resume.
- **Run code block = terminal PTY di kartu (34.11):** kartu izin "Run \<berkas\> with \<interpreter\>?" (E-8), tulis ke berkas sementara, jalankan via 34.4 di dalam kartu code block dengan Stop; Pyodide dihapus (E-3).

#### 3. Works Browser di tab, Grab/Draw, Data Browser & Drive Picker (34.6–34.10, 34.12–34.14)
- **Isolasi `WebContentsView` (`apps/desktop/src/browser-tab.mjs`, 34.6):** satu partisi persisten bersama (E-4), `sandbox: true`, `contextIsolation: true`, tanpa preload Works, tanpa IPC Works, tanpa Node. Hanya skema `http`/`https`. Permintaan ke port backend Works diblokir di proses main; izin perangkat (kamera, mikrofon, lokasi, notifikasi) ditolak; popup diarahkan ke tab browser baru atau browser sistem. Unduhan via dialog simpan Windows (E-6); fuse `EnableCookieEncryption` diaktifkan (E-7). Riwayat disimpan per partisi di berkas proses main (maks 500 entri), bukan di SQLite Works.
- **Halaman tab baru & menu ⋯ (34.7, D3):** bagian *This workspace* (folder kerja + hitungan terminal & side chat), *Suggested Web* (riwayat tab browser & tautan percakapan), *Clear browsing data* aktif, *Import browser data* membuka impor bookmark (34.10), menu ⋯ (Find `Ctrl+F`, Zoom, Viewport, Appearance paksa terang/gelap, Hard reload `Ctrl+Shift+R`, DevTools `F12`, Open in default browser, History `Ctrl+H`); *Import cookies* nonaktif berlabel ADR 34.13 sampai irisan impor disetujui (lihat E-5).
- **Works Browser sebagai tujuan tautan & browser agent (34.8, D4):** klik tautan di `SourcesCard` (`apps/ui/src/components/inspector/sources-card.tsx:125-128`) dan navigasi browser agent (`services/agent/browser_control.py`) diarahkan ke tab `browser` Works (mengikuti preferensi bawaan di `apps/ui/src/components/settings/browser-section.tsx`, keputusan final O-6 di §15.6), bukan selalu membuka browser sistem. Agent tetap tidak mendapat kontrol langsung atas tab browsing bebas milik pemilik (sesi terkendali agent terpisah atau lewat konfirmasi).
- **Grab element & Draw on screenshot (34.9):** Grab mengirim URL, selektor, ukuran, potongan HTML (maks 20.000 karakter, tanpa nilai `input` termasuk password), dan screenshot elemen; Draw mengirim satu PNG bercoret + URL. Keduanya ditandai sumber web tidak tepercaya (`untrusted`), hanya terkirim setelah klik `Send to chat`, dan tidak bisa dipicu halaman web.
- **Impor bookmark (34.10):** berkas HTML ekspor pilihan pemilik, hanya URL `http`/`https` dan judul teks polos (skrip & ikon dibuang), dengan batas maksimal **5 MB** dan **5.000 entri** per berkas (keputusan final O-2 di §15.6), UI sesuai V-9..V-11.
- **Spike Drive Picker (34.12 ⏸🔒) & ADR Cookie (34.13 ⏸ → 34.14 🔒):** berjalan di irisan masing-masing dengan gerbang berhenti tersendiri; tidak ada pemalsuan User-Agent dan tidak ada impor cookie untuk spike Drive Picker.

---

### 15.4 Verifikasi rujukan kode terhadap `main` @ `b074480d`

Seluruh rujukan berkas dan nomor baris diperiksa ulang terhadap `main` @ `b074480d` (2026-12-13):

| Simbol / Hal | Berkas | Baris di PR #855 / Rencana | Baris di `main` @ `b074480d` | Status |
|---|---|---|---|---|
| `side_chat_mode` & `is_incognito` | `services/agent/chat_pipeline/stream_response.py` | `:1083` | `:1083-1084` | Bergeser +1 baris |
| Tool side chat `[WEB_SEARCH_TOOL, CALCULATOR_TOOL]` | `services/agent/chat_pipeline/stream_response.py` | `:546-548` | `:549` | Bergeser +3 baris |
| `ASK_USER_QUESTION_TOOL`, `OPEN_FILE_TOOL` cabang non-incognito | `services/agent/chat_pipeline/stream_response.py` | `:549-553` | `:551-554` | Bergeser +2 baris |
| `REDIRECT_TEXT`, `SIDE_CHAT_INSTRUCTION`, `needs_main_chat` | `services/agent/side_chat.py` | `:29-34` | `:24, :29, :53` | Tetap |
| `active_for` & `busy_in_folder` | `services/agent/run_manager.py` | `:272-285` | `:273, :277` | Tetap |
| Tabel `pending_tool_calls`, `side_chats`, `action_decisions` | `services/agent/store/schema.sql` | `:84-95` | `:84, :155, :164` | Tetap |
| `pending_tool_call_finalize` | `services/agent/store/rpc.py` | — | `:222` | Terverifikasi |
| `resume_response.py` (`side_chat=False`) | `services/agent/chat_pipeline/resume_response.py` | — | `:450` | Terverifikasi |
| `minimal_env` | `services/agent/executor.py` | `:38` | `:70` | Bergeser +32 baris |
| Spawn backend env (`process.env`) | `apps/desktop/src/main.mjs` | `:285-289` | `:288-292` | Bergeser +3 baris |
| IPC `side-chat:send-to-main` | `apps/desktop/src/main.mjs`, `preload.cjs` | `:759`, `:51` | `:789`, `:53` | Bergeser |
| `setChatPrefill` side chat | `apps/ui/src/routes/chat.tsx` | `:974` | `:1018` | Bergeser +44 baris |
| Teks `"nothing here is added to it"` | `apps/ui/src/components/chat-side-chat.tsx`, `side-chat-window.tsx` | `:110`, `:69` | `:109`, `:79` | Bergeser |
| Klik tautan `SourcesCard` (D4) | `apps/ui/src/components/inspector/sources-card.tsx` | `sources-card.tsx:126-127` | `inspector/sources-card.tsx:125-128` | Path lengkap di `inspector/` |
| Versi Electron | `apps/desktop/package.json` | Electron 44 | `"electron": "44.9.2"` (`:45`) | Terverifikasi |
| Berkas eksisting & belum ada | `apps/desktop/src/`, `apps/ui/src/` | — | `side-chat-window.mjs`, `drive-picker.mjs`, `side-chat-layout.tsx`, `code-run-panel.tsx`, `python-runner.ts`, `python-frame.js`, `browser_control.py`, `browser-section.tsx` **ada**; `terminal-pty.mjs`, `browser-tab.mjs` **belum ada** | Terverifikasi |

---

### 15.5 Risiko dan spike terbuka

1. **`node-pty` pada Electron `44.9.2` (34.4):** modul native Windows (ABI Electron 44 + pengemasan `electron-builder` installer & auto-update) belum punya spike di repo ini; build & packaging wajib diuji di awal 34.4 (bila gagal, irisan berhenti).
2. **Keamanan IPC tulis PTY & `WebContentsView` (34.4, 34.6):** bila renderer Works terkena XSS, IPC tulis PTY memberi akses shell penuh — CSP ketat & sanitasi markdown menjadi pagar utama. `WebContentsView` wajib dibuktikan di tes Electron bahwa `window.works` tidak ada dan request ke port loopback backend Works ditolak. **Hasil 34.6 (terbukti di Electron nyata):** halaman web di `WebContentsView` tanpa preload melihat `window.works`, `require`, `process`, `module`, `electron`, `Buffer` semuanya `undefined`; `fetch`/XHR/WebSocket ke port backend Works ditolak oleh `onBeforeRequest` untuk host apa pun (termasuk `localhost`); port loopback non-Works tetap terjangkau (kontrol). Port server hook 34.5b masuk himpunan blokir yang sama (dihitung tiap permintaan), dibuktikan di tes unit, bukan di Electron nyata. Lihat [status/fase-34-6-browser-tab.md](status/fase-34-6-browser-tab.md).
3. **Fuse `EnableCookieEncryption` pada instalasi lama (34.6):** sulit dibalik (mematikannya lagi membuat cookie tersimpan tak terbaca); wajib diuji pada profil instalasi lama di awal 34.6. **Hasil 34.6:** diuji pada SALINAN profil instalasi lama (profil asli tidak punya basis cookie) dengan binari Electron yang fuse-nya dibalik: cookie lama (teks polos) tetap terbaca setelah fuse aktif, cookie baru terbaca, tetapi kembali ke binari tanpa fuse membuat SEMUA cookie kosong. Keputusan: fuse diaktifkan lewat `electronFuses` di `electron-builder.yml`; tidak ada risiko kehilangan data pada pemasangan lama, tetapi mematikannya lagi menghapus sesi login partisi browser (pengguna login ulang). Verifikasi pada installer terkemas belum dilakukan di sesi ini.
4. **Mark-of-the-Web (MotW) unduhan Electron (34.6):** belum diverifikasi apakah unduhan lewat dialog simpan `WebContentsView` otomatis mendapat ADS `Zone.Identifier` di Windows; wajib diuji di 34.6 dan ditambahkan bila tidak. **Hasil 34.6:** Chromium/Electron menambahkan ADS `Zone.Identifier` sendiri (`ZoneId=3` + `HostUrl`, tanpa `ReferrerUrl`) pada unduhan yang disimpan langsung (probe Electron 44.9.2). Works tetap menulis ulang `ZoneId=3` + `ReferrerUrl` + `HostUrl` (http/https tanpa kredensial) setelah memindahkan berkas dari folder sementara privat ke lokasi pilihan pengguna (pemindahan lintas drive memakai salin dan kehilangan ADS), dibuktikan di tes Electron nyata.
5. **Mekanisme hook per sesi Codex & Antigravity (34.5b, diputuskan 2026-12-16):** Claude memakai `--settings` sementara per peluncuran (terbukti dengan peluncuran nyata). Codex (`codex-cli` 0.177.4): hook ada, tetapi hanya dari `config.toml`/`hooks.json` di `CODEX_HOME` global atau `.codex/` proyek dan menuntut persetujuan kepercayaan hook (`--dangerously-bypass-hook-trust` ditolak); `-c` ditandai usang dan `-p` membaca berkas di `CODEX_HOME` global. Antigravity (`agy`): tidak ada flag/env hook di `--help`. Tidak ada mekanisme per peluncuran yang terbukti tanpa menyentuh konfigurasi global/proyek pemilik, jadi **tidak ada yang dipasang**: keduanya memakai cadangan OSC 7501/glyph judul. Tinjau ulang bila Codex menambah flag hook per peluncuran. Rincian: [status/fase-34-5b-agent-hooks.md](status/fase-34-5b-agent-hooks.md).
6. **Spike Picker Google Drive di tab browser Works (34.12 ⏸🔒):** apakah login Google lolos tanpa `WebLiteSignIn`/CAPTCHA buntu di partisi `WebContentsView` asli (tanpa pemalsuan UA, tanpa impor cookie) dan apakah sesi bertahan setelah restart; bila gagal tetap memakai jalur b1 browser sistem.
7. **ADR lanjutan impor cookie (34.13 ⏸ → 34.14 🔒):** tidak ada kode impor cookie sebelum ADR 34.13 menyepakati format berkas, seleksi domain, peringatan penghapusan berkas ekspor teks terang, dan larangan bocor ke log/DB/konteks agent. ADR diputuskan pemilik 2026-12-16 ([adr-impor-data-browser.md](design/adr-impor-data-browser.md)); irisan implementasi masih USULAN.
8. **Migrasi `pending_tool_calls` & jalur izin ganda (34.1, 34.2):** pembangunan ulang tabel `pending_tool_calls` wajib diuji pada salinan database; semua pembaca kartu wajib menyaring `side_chat_id`; gerbang `untrusted` wajib diuji untuk konten web yang masuk ke memori (D-9) dan kartu "From side chat" (D-12).
9. **Kompatibilitas `WebContentsView` dengan split/resize/overlay (33.3, 34.6):** `WebContentsView` adalah native view di atas DOM; saat popover menu `+`, `TabContextMenu`, atau halaman `Settings` terbuka, bounds/visibilitas `WebContentsView` harus disinkronkan lewat IPC agar overlay DOM tidak tertutup native view. **Hasil 34.6:** pane browser menyinkronkan bounds lewat `requestAnimationFrame` (mengikuti split, resize, pergantian tab) dan menyembunyikan view selama ada menu/dialog/listbox/popper terbuka (`OVERLAY_SELECTOR`); dibuktikan di Electron nyata untuk menu `+`, split 2 pane, resize, dan tab nonaktif. Asumsi: zoom factor 1; toast tidak dianggap overlay.

---

### 15.6 Keputusan pemilik atas butir terbuka (diputuskan 2026-12-13, item 140)

Seluruh opsi pertama (rekomendasi) disetujui pemilik pada 2026-12-13:

- **O-1 (D-3, 34.1):** Berlaku hanya untuk satu Run rencana tersebut (termasuk resume-nya) di tab side chat; pesan berikutnya kembali membaca mode percakapan induk.
- **O-2 (E-5, 34.10):** Batas impor berkas bookmark HTML maksimal **5 MB** dan **5.000 entri** per berkas (ditolak sebelum parse penuh bila lewat batas).
- **O-3 (33.1):** Struktur split dan seluruh tab dipulihkan, tetapi `terminal` tampil dormant (tidak auto-run) dan `browser` tampil dormant dengan URL/judul tersimpan (tidak auto-reload hingga dibuka/dimuat pemilik).
- **O-4 (33.1–33.3):** Maksimal **4 pane**; klik biasa di `AppSidebar` membuka tab di pane aktif (`g0` bila 1 pane), sedangkan `⋯ → Open Parallel` membuka di pane kedua (otomatis split `2×1` bila masih 1 pane).
- **O-5 (33.1):** State tata letak `WorkspaceLayoutModel` disimpan di `localStorage` per mesin.
- **O-6 (D4, 34.8):** Klik tautan `SourcesCard` dan `browser_control.py` bawaan membuka di tab **Works Browser**, dengan pengaturan di `Settings > Browser & vault` untuk kembali ke browser sistem.

## 16. Keadaan terimplementasi Fase 34 (audit 34.15)

Bagian ini mencatat apa yang **sudah ada di kode `main`** (34.1–34.14e) dan menjadi rujukan audit 34.15; keputusan dan alasannya tetap di §15. Rincian per irisan ada di `docs/status/fase-34-*.md`. 34.12 (Picker Google Drive di tab) belum dikerjakan dan di luar 1.13.1.

### 16.1 Side chat dengan tool penuh dan penjaga percakapan sibuk (34.1–34.3)

* Side chat tidak lagi dipaksa incognito. Giliran `chat/stream` dengan `side_chat_id` memakai daftar tool sama dengan main chat (`ask_user_question`, `caps.tools()`), mode kerja (Ask/Plan/Auto) dan `work_folder` induk. Pesannya tetap di `side_chats.messages` (penulis tunggal server, batas 524.288 karakter JSON), bukan di `messages`. Satu giliran per tab (`409 side_chat_busy`), maksimal 8 tab per percakapan (`409 too_many_side_chats`).
* Kartu izin, jawaban ask user, dan Inbox menunjuk tab lewat `pending_tool_calls.side_chat_id` (migrasi `0083`, dua indeks unik parsial: satu menunggu per percakapan untuk main, satu per tab untuk side chat). Seluruh pembaca main chat dan kanal remote menyaring `side_chat_id IS NULL`; kartu side chat tidak pernah ke Telegram/WhatsApp. Judul Inbox: `<judul percakapan> · side: <judul tab>`.
* **Penjaga percakapan sibuk (KS-4).** `run_manager.main_busy_in_folder(folder)` menghitung hanya Run non-side yang masih hidup (termasuk yang sedang `stop_requested`). `tools_local.side_chat_busy_folder_guard` menolak tool tulis dan shell dengan `main_chat_busy_folder` bila main chat sedang berjalan di folder yang sama; tool baca dan `ask_user_question` tetap boleh. Penjaga jalan pada panggilan langsung dan pada eksekusi ulang setelah izin (`_execute_approved`), dan membongkar pembungkus `outside_access`/`tool_gate`. Jalur lain (folder berbeda) tidak dijaga.
* Session grant `permissions._session_grants` di-key `conversation_id` induk: "Allow for this session" berlaku lintas main dan semua tab side chat. Rencana yang disetujui di side chat berlaku untuk Run itu saja (O-1). Giliran side chat tercatat di `audit_log`; checkpoint berkas berlabel `side chat` (`checkpoints.side_chat_id`, tanpa cascade saat tab dihapus) tetap bisa di-rollback dari daftar induk.
* Belajar memori latar **hidup** untuk side chat non-incognito (keputusan D-9; asumsi (a) awal di rencana 33.0 tidak dipakai), dengan gerbang `learning.untrusted_source` termasuk `tainted_by` lintas jeda/resume.
* **Send to main (KS-2, KS-3).** Tool `send_to_main` hanya mengusulkan (`side_proposals`: `proposed`→`queued`/`sent`/`declined`, CAS dalam transaksi). Tidak ada baris `messages` main sebelum pemilik menekan Send; Send menulis baris `user` ber-`side_card` (migrasi `0084`) dan tidak memulai giliran. Bila main sibuk (Run aktif, atau kartu izin/ask user main menunggu) kartu berstatus `queued`, disisipkan FIFO setelah Run selesai dan saat startup (`recover_queue`). Agent main membaca kartu sebagai `<side_chat_card>` (di-escape, bertanda `untrusted` bila tab memakai sumber web) yang digabung ke giliran user berikutnya. Batas: judul 120, isi 8000, berkas 50, maks 20 usulan `proposed` per tab. Daftar berkas dihitung server dari checkpoint; klien hanya boleh mengurangi.
* Menghapus tab (tanpa dialog, keputusan pemilik 2026-12-16): Run dihentikan, kartu menunggu dicatat `denied`, usulan dan keputusan terhapus cascade. Semua rute side chat di luar `remote_access.ALLOWED`; `side_chat_id` ditolak `403 not_available_remotely` di luar kanal desktop/web-remote.

### 16.2 Terminal tertanam (34.4, 34.5, 34.5b, 34.5c)

* `apps/desktop/src/terminal-pty.mjs`: `node-pty@1.1.0` (N-API, prebuilt, `npmRebuild: false`, `asarUnpack`) di proses main, dimuat malas. IPC `terminal:shells|open|write|resize|kill|flow` dan event `terminal:data|exit` hanya untuk `webContents` pemilik; tiap handler memanggil `assertTrusted` dan menolak sub-frame. Daftar shell tetap (PowerShell, cmd, Git Bash, WSL; hanya yang terpasang; path dari konstanta dan variabel sistem, bukan `PATH`/renderer). `cwd` divalidasi (`validatePath`) atau folder rumah.
* Env disaring (E-1): tanpa `WORKS_*` dan awalan kunci penyedia; maks 6 PTY serentak (E-2, dibagi dengan kartu Run code); semua PTY dibersihkan saat `webContents` hancur/reload, `before-quit`, `will-quit` (pohon proses via `taskkill /T`). Keluaran terminal hanya hidup di scrollback xterm di memori renderer (tidak ke DB, log, konteks agent, storage); log hanya id dan kode keluar.
* Tab terminal (`@xterm/xterm` + `addon-fit`) dipulihkan dormant (O-3); kontrol aliran 512/128 KiB lewat `terminal:flow`.
* **Hook status agent (34.5b):** server HTTP loopback di main (token acak 192 bit per sesi, `Host` persis `127.0.0.1:<port>`, POST JSON saja, badan maks 64 KiB, 30 event/dtk per pane); env `WORKS_PANE_KEY`/`WORKS_AGENT_HOOK_PORT`/`WORKS_AGENT_HOOK_TOKEN` disuntik setelah filter E-1. Hook hanya melapor status (`idle|working|waiting|done|error|unknown`), tidak memutuskan izin. Hanya Claude Code yang punya adaptor hook per peluncuran (berkas settings sementara lewat `--settings`; konfigurasi global pemilik tidak diubah); Codex dan Antigravity memakai OSC/judul terminal.
* **Agent CLI (34.5c):** katalog data `agent-catalog.mjs`; renderer hanya mengirim id katalog dan boolean `resume`, tanpa argumen bebas, tanpa flag lewati-izin. Agent di terminal memakai aturan izinnya sendiri.

### 16.3 Tab browser, partisi, dan API agen (34.6–34.9e)

* **Tab pemilik (34.6):** `WebContentsView` di partisi persisten `persist:works-browser`, tanpa preload dan tanpa `window.works`; hanya http/https (navigasi, redirect, popup, sub-frame); `window.open` menjadi tab Works; maks 8 tab; semua izin perangkat ditolak; unduhan selalu lewat dialog simpan, nama disanitasi, Mark-of-the-Web, tak dibuka otomatis (E-6); port backend/hook/dev UI/API agen diblokir lewat `onBeforeRequest`; fuse `EnableCookieEncryption` aktif (E-7). Riwayat tab di `userData/browser/history.json`, bukan `works.db`.
* **Halaman tab baru dan alat (34.7, 34.7b–d):** Suggested web, menu ⋯ (Find, Zoom, Viewport, Appearance, Hard reload, DevTools, History, Clear browsing data). Aplikasi lokal (Windows saja, bisa dimatikan di Settings): `netstat -ano` dan `tasklist` lewat `execFile`; renderer hanya melihat id buram; Stop memverifikasi ulang PID, nama proses, pemegang port, pengguna, bukan PID/port Works, sebelum dan sesudah dialog konfirmasi, dan dicatat lewat `POST /api/audit/desktop-action` (`local_app:stop`).
* **Works Browser sebagai tujuan tautan (34.8, O-6):** `SourcesCard` dan `browser_control` membuka tab Works Browser; pengaturan kembali ke browser sistem.
* **Grab element, Draw, pin (34.9, 34.9e):** skrip Grab jalan di isolated world 1001 dengan overlay shadow-root tertutup, hanya event `isTrusted`; HTML dipotong 20.000 karakter dengan `value`/`textarea`/`script`/`input[hidden|password]` dibuang; screenshot maks 1920 px dan 4 MB. Hasil hanya mendarat di composer (tidak ada kirim otomatis) dibungkus `<untrusted_web_content>`; giliran pembawa lampiran ditandai `web_origin` dan men-taint Run (gerbang 22.1-a); backend juga memindai tag itu pada lampiran teks. PNG beranotasi pin mewarisi tanda web.
* **API agen loopback (34.9b):** server HTTP di main, hanya `POST /rpc`, token acak 192 bit dibandingkan waktu-konstan, header `Origin` ditolak, `Host` persis `127.0.0.1:<port>`, badan maks 64 KB; tidak ada `--remote-debugging-port`. Sasaran hanya tab di peta `createBrowserTabs` (pagar kedua: sesi harus sama dengan partisi). Satu penyewa per tab; hasil bertanda `untrusted: true`; `type` menolak kolom sandi; galat CDP diganti `perintah gagal`.
* **Mode `tab` di `browser_control` (34.9c, 34.9d):** tab agen di partisi terpisah `persist:works-agent-tab` (`agent-<12 hex>`, tidak masuk sesi tab tersimpan). Main mengirim `{port, token}` ke backend lewat `POST /api/browser/tab-agent/connection` (tulis-saja; tidak ada GET; nilai tak muncul di status/log/audit/env PTY). Matriks izin sama dengan mode `works` (kartu "Open <situs>", URL akhir diperiksa lalu `blank` bila ditolak; `evaluate`/`run_code`/unggah tetap `ALWAYS_ASK` dan di mode `tab` mengembalikan `tab_tool_unsupported`; sandi hanya `vault_fill`). Banner kendali (Stop, Continue) di tab agen; input pemilik menjeda agen (`tab_paused_by_owner`); `POST /api/browser/stop` menghentikan giliran agen.

### 16.4 Run code block, viewer, impor data browser (34.10–34.14e)

* **Run code block (34.11):** kartu di chat menjalankan kode di PTY (E-2). `prepare` tanpa efek samping; `start` butuh token sekali pakai milik main (5 menit, terikat `webContents`) dan keputusan Allow/Always allow (per percakapan sampai Works ditutup). Hanya id bahasa (Python, JavaScript/node, PowerShell, Bash, cmd/bat) yang lewat IPC; interpreter dan argv dipetakan di main; berkas sementara `<dataRoot>/run-code/<uuid>/` mode 0600 dihapus setelah proses mati dan disapu saat start. Tanpa timeout otomatis dan **tanpa sandbox** (risiko diterima, ditulis di kartu). Audit `code_run` memuat bahasa, label interpreter, SHA-256 kode, hasil. Pyodide dibuang (E-3).
* **Viewer + Add to chat (34.10b):** notebook, CSV, media; Add to chat dari seleksi kode, seleksi terminal, dan header pratinjau berkas menjadi chip di composer (tidak terkirim sebelum Send; 64 KB teks, 1 MB berkas), dibungkus `<attached_content>` sebagai data.
* **Impor data browser (34.10, 34.14–34.14e; ADR [adr-impor-data-browser.md](design/adr-impor-data-browser.md)):** semua di main process, nilai sensitif tak sampai renderer. Dari berkas: bookmark HTML (5 MiB, 5.000 entri, pratinjau per folder, token sekali pakai) dan cookie ekspor (5 MB, 5.000 cookie, 200 domain, pilih per domain). Dari profil (Chrome/Edge/Firefox): pemindai profil tanpa membuka isi, **konfirmasi OS dulu dan gagal tertutup** (Windows Hello/PIN, cadangan dialog kredensial Windows), snapshot salinan sementara yang dihapus di `finally`, sumber hanya dibaca. Kategori: bookmark (34.14c, JSON Chromium dan `places.sqlite`), riwayat (34.14d, query/fragment dibuang, maks 2.000, ke `history.json`), cookie **hanya Firefox** (34.14e, `moz_cookies` tanpa dekripsi; Chrome/Edge tidak ditawarkan karena cookie `v20` app-bound). Cookie impor hanya ke `persist:works-browser`, tidak pernah ke partisi agen. Audit `POST /api/audit/browser-import` dan `/api/audit/cookie-import` hanya memuat aksi/hitungan.

### 16.5 Celah tercatat (diaudit 34.15, belum ditutup)

| # | Celah | Sumber |
|---|---|---|
| G-1 | ✅ **Diperbaiki 34.15 (PR dibuat di cabang `fase-34-15-celah`)**: `clearData` kini juga menghapus cookie/storage/cache partisi agen `persist:works-agent-tab` (tab agen yang terbuka ditutup dan sewanya dilepas dulu), riwayat hasil impor ikut hilang bersama riwayat, dan centang baru "Imported bookmarks" memanggil fungsi hapus bookmark impor 34.10. | status 34.10, 34.9c, 34.15 |
| G-2 | Dialog konfirmasi OS Windows (Hello/PIN dan dialog kredensial) dan profil nyata dengan browser terbuka/tertutup baru diuji dengan mode uji (`WORKS_TEST_OS_CONFIRM`, `WORKS_TEST_PROFILE_HOME`) dan berkas buatan; belum dengan dialog dan profil asli. | status 34.14b–e |
| G-3 | Logo Firefox (`firefox.svg`) bermerek dagang Mozilla. **Keputusan pemilik 2026-12-17: logo resmi tetap dipakai untuk 1.13.1 (diterima).** Tinjau ketentuan merek sebelum rilis publik. | status 34.14c |
| G-4 | **Terbukti (34.15, Electron nyata):** cookie impor terkirim dari tab pemilik, TIDAK dari tab agen (`persist:works-agent-tab`), dan terbaca lewat `session.cookies.get` setelah restart; jar tidak berisi nilai polos bila fuse aktif. Sisa celah: Electron dev tidak menyalakan fuse, jadi pembuktian enkripsi disk memakai salinan `electron.exe` berfuse aktif (build terpasang dibuktikan fusenya di G-5, bukan lewat uji cookie, karena hook uji mati saat `isPackaged`). | status 34.15 verifikasi |
| G-5 | **Sebagian terbukti (34.15):** build 1.13.0 (`win-unpacked\Works.exe`) membaca `EnableCookieEncryption is Enabled`, sesuai `electron-builder.yml`; `test:packaged` lulus. Sisa celah: dialog simpan Windows nyata belum dicoba otomatis (masuk daftar uji live pemilik). Mematikan fuse di rilis berikutnya menghapus semua cookie browser. Catatan: fuse `RunAsNode`, `EnableNodeOptionsEnvironmentVariable`, `EnableNodeCliInspectArguments` masih Enabled di build (tidak diubah). | status 34.6 §E, 34.15 verifikasi |
| G-6 | **Masih celah (34.15):** klik/ketik OS asli (SendInput) pada tab agen tidak bisa diuji andal di mesin bersama: kursor digerakkan proses lain saat uji, sehingga skrip (`fase-34-15-g6-os-input-nyata.mjs`) membatalkan input demi keamanan; dicoba beberapa kali tanpa hasil. Masuk daftar uji live pemilik (mesin idle). Hook `PermissionRequest`/`Notification` Claude belum dipicu di sesi nyata; status `error` hanya dari OSC 7501. | status 34.9d, 34.5b, 34.15 verifikasi |
| G-7 | **Terbukti sebagian (34.15, Electron nyata):** Git Bash, PowerShell, cmd membalas perintah di tab terminal; Run code JavaScript/PowerShell/Bash/cmd/Python mengeluarkan keluaran nyata; mematikan paksa proses main membuat semua anak (shell, conhost, backend Python) ikut berhenti. **Bug ditemukan dan diperbaiki:** Git Bash tidak terdeteksi bila Git for Windows dipasang di luar `Program Files` (mis. `D:\Git`); kini jalur dari registri `GitForWindows\InstallPath` ikut dipakai. Sisa celah: WSL terpasang tetapi mesin uji tanpa distribusi, jadi sesi WSL nyata belum diuji. Filter env terminal sudah diperbaiki di PR #1007 (`DATABASE_URL` berkredensial dan nama yang memuat TOKEN/SECRET dibuang). | status 34.4, 34.5, 34.11, 34.15 verifikasi |
| G-8 | Penjaga sibuk hanya per folder kerja: side chat di folder berbeda dari Run main tidak ditolak. **Keputusan pemilik 2026-12-17: sesuai rancangan, bukan celah (diterima).** Kartu antrean muncul di transkrip main lewat polling 3 dtk. | status 34.1, 34.3 |
| G-9 | ✅ **Diperbaiki 34.15**: tutup massal (`closeOtherTabs`) kini menghapus baris server tiap side chat yang tertutup, sama dengan tutup satu tab. **Undo tab side chat yang ditutup tetap celah; ditunda setelah 1.13.1 (keputusan pemilik 2026-12-17).** | status 34.3, 34.15 |
| G-10 | **Sebagian (34.15):** 720 px terang/gelap kini ada untuk 34.5, 34.5c, 34.6 (sebagian), 34.7b, 34.7c, 34.7d (sebagian), 34.8 (sebagian), 34.9 (sebagian) dan 34.9c di `docs/design/screenshots/fase-34-15-720/`. Sisa celah: isi halaman web (`WebContentsView`) tidak ikut `Page.captureScreenshot`, dan skrip lama yang memakai tangkapan layar OS (menu browser, viewport, tab baru 34.7, sorot grab) memotret desktop pemilik; dibuang dan perlu difoto pemilik. Banner agen *paused* (34.9d) di 720 px belum difoto. | status 34.5–34.9e, 34.15 verifikasi |

## 17. ADR Fase 34.17e: chat penuh di setiap pane split

Status: **DISETUJUI pemilik 2026-12-18 (lihat 17.8).** Dokumen saja; tidak ada kode produk yang berubah. Implementasi dimulai setelah PR UX panel split 34.17d (#1029) merge dan ADR ini disetujui.

### 17.1 Keputusan pemilik (revisi 3)

Mode "Read-only preview" dihapus. Di split, kolase, dan grid, setiap pane chat penuh: composer, lampiran, pemilih model/mode, dan streaming sendiri. Beberapa pane boleh streaming bersamaan.

### 17.2 Kondisi sekarang

* `WorkspaceSplitView` (`workspace-split-view.tsx`) hanya merender chat penuh di pane **aktif** (`renderActivePaneBody`). Pane chat tidak aktif memakai `WorkspaceInactiveChatPane`, pratinjau baca-saja 4 pesan terakhir, "agar `ChatComposer` tetap tunggal".
* Alasan composer tunggal (hasil baca kode `main`):
  * **State chat global.** `lib/chat-store.ts` memegang satu `state` modul (`activeConversation`, `tree`, `incognito`, `prefill`, `attachments`, `liveConversationIds`) yang dibaca lewat `useChatStore()`. Route `/chat` (`routes/chat.tsx`, `BotPage`) mengikat satu percakapan ke URL (`c`, `q`).
  * **Draft, lampiran, prefill adalah satu slot.** `setChatPrefill` dan `attachments` di store tidak punya kunci percakapan; jalur Add to chat, Grab/Draw, dan "Send to main" menulis ke slot itu.
  * **Fokus dan hotkey.** `focusComposer` mencari `document.querySelector("[data-composer-input]")` (elemen pertama di dokumen) dan `useShortcut("/")` mengikat satu composer. Dengan dua composer, fokus dan hotkey ambigu.
  * **Pemilih model/mode** hidup di composer dan pengaturan percakapan aktif, bukan per pane.
* Side chat sudah memecahkan sebagian masalah ini: `SideChatContent` (`components/side-chat-content.tsx`) memakai `ChatComposer` sendiri dengan state lokal (`files`, `draft`), store per tab (`lib/side-chat/store.ts`, `useSideChatTab(id)`, `sendSideChat`), kartu izin/pertanyaan sendiri, dan lampiran web (`takeWebAttachments(sideChatId)`). Beberapa tab side chat di split sudah aktif serentak.

### 17.3 Desain

1. **Runtime chat per pane.** Ekstrak dari `chat-store.ts` dan `routes/chat.tsx` satu *runtime chat per percakapan* (transkrip/tree, run + `AbortController`, pertanyaan menunggu, kartu izin, antrean steer) dengan antarmuka yang sama bentuknya dengan `lib/side-chat/store.ts`: `useConversationRuntime(conversationId)`, `sendMessage(conversationId, …)`. Komponen isi `ChatPaneContent({ conversationId })` meniru `SideChatContent`. Store global lama menjadi pembungkus tipis untuk "percakapan aktif" (sidebar, Inbox, daftar riwayat) agar pemanggil lama tidak pecah. Yang dipakai ulang dari side chat (34.1) adalah pola, bukan kode: side chat tidak punya tree/fork, ringkasan, sumber, atau kanal remote.
2. **State composer per pane.** Kunci `paneKey = groupId:tabId` (atau `conversationId`; satu percakapan di dua pane = satu runtime, lihat 17.6): draft, lampiran, prefill, model, mode (Ask/Plan/Auto), incognito. Draft dan lampiran tinggal di runtime/pane, bukan slot global. Model dan mode memakai pengaturan percakapan yang sudah ada di server; composer pane membaca/menulisnya per `conversationId`.
3. **Fokus dan hotkey mengikuti pane aktif.** Pane aktif tetap `layout.activeGroupId`. Klik/fokus di dalam pane menjadikannya aktif. `focusComposer` dan `/` mencari `[data-composer-input]` **di dalam pane aktif** (`data-pane-group`), bukan `document`. Hotkey global (`Ctrl+N`, `Ctrl+\`, `Ctrl+1..4`) tidak berubah.
4. **Streaming serentak.**
   * Backend: `run_manager` menyimpan `runs` per Run; larangan hanya per percakapan (`active_for(conversation_id)` di `routers/chat_stream.py`, 409) dan per tab side chat (`active_for_side_chat`). Tidak ditemukan batas serentak global di `run_manager.py` (satu `ThreadPoolExecutor(max_workers=1)` hanya untuk I/O flush, bukan Run). Jadi beberapa percakapan berbeda boleh jalan serentak; satu percakapan tetap satu giliran.
   * **Belum diverifikasi, wajib dibuktikan di tahap 1:** batas koneksi SSE per origin di Chromium (HTTP/1.1: 6 per host, dibagi dengan polling, side chat, Realtime), batas rate/konkurensi penyedia model, dan beban SQLite tulis serentak. Batas awal usulan: **4 pane = maksimum 4 stream chat** (sesuai O-4) ditambah side chat; bila SSE penuh, pane menampilkan "Waiting for a free connection" dan antre, bukan gagal.
   * Penjaga KS-4 (`main_busy_in_folder`) tetap: dua main chat di folder kerja sama yang keduanya menulis diatur oleh penjaga folder yang ada hari ini? **Tidak**: penjaga hanya melindungi main vs side. Dua main serentak di satu folder bisa saling menimpa berkas. Keputusan terbuka O-A di 17.8.

### 17.4 Dampak

| Area | Dampak |
|---|---|
| Route `/chat/$id` (kini `/chat?c=`) | Tetap menunjuk pane/percakapan **aktif**. Pane lain tidak mengubah URL. Mengubah pane aktif memperbarui `c` (replace, bukan push). Deep link membuka percakapan di pane aktif. |
| Pop out | Pop out mengambil runtime satu percakapan ke jendela baru; pane asal menjadi dormant dengan tautan "Open in window". Runtime berada di renderer, jadi pop out tetap jendela tersendiri seperti side chat (`window-bridge.ts`); satu percakapan tidak boleh streaming dari dua renderer (`active_for` menolak dengan 409; UI menampilkan kondisi sibuk). |
| Kartu izin | Kartu muncul di pane pemilik Run (`pending_tool_calls.conversation_id`). Pane tak aktif yang menunggu izin menampilkan lencana dan Inbox tetap menjadi jalur cadangan. Satu menunggu per percakapan (indeks unik parsial) tidak berubah. Tidak ada kartu yang tampil di pane yang salah. |
| `ActionArtifact` | Dirender di transkrip pane pemiliknya; keputusan (`side_action_decisions`) tetap per tab/percakapan, jadi tidak ada perubahan skema. |
| `send_to_main` | "Main" berarti **percakapan induk side chat**, bukan "pane aktif". Kartu `queued` menunggu Run induk di pane mana pun selesai (sudah berbasis `conversation_id`, polling 3 dtk). Bila induk tidak terbuka di pane mana pun, perilaku sekarang dipertahankan. |
| Add to chat, Grab/Draw | Target = composer pane aktif (kunci pane), bukan slot global. |
| `WorkspaceInactiveChatPane` | Dihapus beserta tes dan gaya. |
| Side chat | Tidak berubah; tetap runtime sendiri dan tetap dibatasi `409 side_chat_busy`. |

### 17.5 Risiko

1. **Refaktor besar `chat-store.ts` (±2.700 baris) dan `routes/chat.tsx` (±1.070 baris).** Risiko regresi tertinggi: tree/fork, retry, steer, pemulihan pertanyaan, lampu sidebar (`liveConversationIds`).
2. **Satu percakapan di dua pane.** Dua runtime untuk id yang sama akan berebut stream. Aturan: runtime di-key `conversationId` (singleton); pane kedua memakai runtime sama (cermin baca-tulis), atau ditolak saat drag. Rekomendasi: cermin.
3. **Batas koneksi dan beban:** lihat 17.3 poin 4.
4. **Dua main chat menulis folder yang sama** (celah G-8 melebar).
5. **Fokus/hotkey dan aksesibilitas:** `aria-live` ganda, urutan Tab antar pane.
6. **Memori renderer:** transkrip beberapa percakapan panjang sekaligus.
7. **`WebContentsView` (browser) bertumpuk dengan overlay** (§15.5 butir 9) tidak berubah, tetapi popover composer di pane harus ikut `OVERLAY_SELECTOR`.

### 17.6 Rencana tes

* Unit (Vitest): runtime per percakapan (dua runtime independen; send/abort/error terisolasi), state composer per pane (draft/lampiran/model/mode tidak bocor antar pane), target Add to chat, resolusi fokus per pane.
* Komponen: `WorkspaceSplitView` 2/3/4 pane merender `ChatComposer` per pane; tidak ada `WorkspaceInactiveChatPane`.
* Backend (pytest offline): dua `chat/stream` percakapan berbeda serentak lolos; percakapan sama kedua 409; kartu izin tersaring per `conversation_id`.
* Electron nyata (satu skenario per jendela, data terisolasi): dua pane streaming bersamaan, izin di pane tak aktif, hotkey `/`, pop out, restart (dormant), 1280x800 dan 720x800, terang/gelap.
* Beban: 4 pane streaming + 2 side chat; ukur koneksi SSE dan latensi.

### 17.7 Langkah implementasi bertahap (masing-masing satu PR)

1. **Spike batas:** buktikan serentak di backend dan SSE di Electron (tanpa ubah UI). Hasil memutuskan batas stream (17.3).
2. **Runtime per percakapan:** ekstrak dari `chat-store.ts` di balik antarmuka yang sama; perilaku satu pane tidak berubah; seluruh tes lama hijau.
3. **`ChatPaneContent` + composer per pane**, hanya untuk pane aktif; state composer per pane.
4. **Pane tak aktif penuh:** hapus `WorkspaceInactiveChatPane`; fokus/hotkey per pane; kartu izin dan lencana per pane.
5. **Pop out, `/chat?c=`, `send_to_main`:** selaraskan; tes Electron dan foto 720 px terang/gelap untuk persetujuan pemilik.

### 17.8 Keputusan pemilik (2026-12-18)

ADR disetujui pemilik dengan keputusan berikut:

* **O-A:** main chat kedua ditolak menulis di folder kerja yang sama selama main chat pertama sibuk. KS-4 (`main_busy_in_folder`, `main_chat_busy_folder`) diperluas dari main-vs-side menjadi juga main-vs-main.
* **O-B:** satu percakapan boleh dibuka di dua pane; keduanya mencerminkan runtime yang sama (satu run, satu transkrip).
* **O-C:** batas 4 stream serentak sampai spike tahap 1 selesai.

---

## 18. ADR Fase 35.0: Bot Inti dan Tim Bot

Status: **DISETUJUI pemilik 2026-12-20** (gerbang 35.0 selesai; seluruh keputusan O-35-1..O-35-6 = Rekomendasi A). Dokumen saja; tidak ada kode produk yang berubah. Acuan utama: [rencana-tim-bot.md](design/rencana-tim-bot.md) (§1–§10, TB-1..TB-15), [rencana-fase-27-36.md](design/rencana-fase-27-36.md) (§Fase 35), [rencana-fase-31b-31d.md](design/rencana-fase-31b-31d.md) (tempelan audit 35.5b, 35.6b, 35.6c, 35.7b, 35.8b), [mockup-tim-bot.html](design/mockup-tim-bot.html), dan pola Orca di [audit-orca-orkestrasi-2026-12-09.md](design/audit-orca-orkestrasi-2026-12-09.md).

### 18.1 Keputusan pemilik yang terkunci

Seluruh keputusan berikut sudah ditetapkan pemilik dan menjadi pagar rancangan Fase 35:

| ID | Sumber | Ringkasan keputusan terkunci |
|---|---|---|
| **KP-6** | `rencana-fase-27-36.md` §2 | Bot memakai 3 lapis: Bot (profil + kebijakan) → `dispatch_bot` (sesi worktree, Fase 39) → subagent; `nestedWorkerMaxDepth=1`; **`inherit_global=0`** (Bot hanya memakai tool, skill, dan MCP yang di-whitelist). |
| **TB-1** | `rencana-tim-bot.md` §4 | Nama fitur: **Tim Bot** (bukan "workspace", agar tidak bentrok dengan tab workspace Fase 33 atau worktree). |
| **TB-2** | `rencana-tim-bot.md` §4 | Satu bot milik **satu Team**; pakai ulang lewat Duplikat atau Pindah. |
| **TB-3** | `rencana-tim-bot.md` §4 | **Memori tiga lapis:** global Works (dibaca semua Team), catatan Team (bersama dalam Team), MEMORY bot; catatan Team lain tidak terbaca. |
| **TB-4** | `rencana-tim-bot.md` §4 | Ruang tim menyusul di irisan `35.10 ⏸`–`35.11 🔒` (pola Orca Bot group: `replyMode` bot/all/mentions). |
| **TB-5** | `rencana-tim-bot.md` §4 | Daftar Team di sidebar (avatar, nama, waktu, pesan terakhir, titik belum dibaca; hanya Team yang di-pin); *(direvisi 2026-12-22)* klik profil Team membuka pengaturan Team itu, panah terpisah melipat/membuka daftar bot; Team tidak bisa diajak chat; klik bot memindahkan ruang kerja dan memulihkan layout Team-nya; "New chat" selalu Works biasa. Items (35.5b, K1/K2 versi 3) = sidebar kanan di chat Boss. |
| **TB-6** | `rencana-tim-bot.md` §4 | Tim bawaan **"Umum"** (tidak bisa dihapus) untuk chat biasa dan bot lama; ganti Team mengganti daftar bot, Recents, layout tab/split, dan setelan aktif. |
| **TB-7** | `rencana-tim-bot.md` §4 | Setelan per Team: identitas & mesin bawaan; izin, folder, whitelist; budget, notifikasi, kanal; templat tim. Bot mewarisi dan dapat menimpa. |
| **TB-8** | `rencana-tim-bot.md` §4 | Tim Bot masuk langsung sebagai revisi Fase 35 agar skema bot tidak dimigrasi dua kali. |
| **TB-9** | `rencana-tim-bot.md` §4 | Empat jalur isi otomatis: dari deskripsi (`35.6d`), katalog templat (`35.8b`), wawancara chat pertama (`35.6e`), dan bot mengusulkan bot (`35.8c`). |
| **TB-10** | `rencana-tim-bot.md` §4 | AI boleh mengusulkan semua setelan (termasuk izin & folder), disetujui pemilik sekali lewat Simpan/Approve/Create. **`Full access` tidak pernah diisi AI atau templat.** |
| **TB-11** | `rencana-tim-bot.md` §4, §7 | Galeri 10 foto templat (buatan pemilik: 1024×1024 PNG → WebP 512 & 128 di repo) + unggah sendiri; cadangan inisial + gradasi; Works tidak membuat gambar. |
| **TB-12** | `rencana-tim-bot.md` §4, §7b | Tiap Team otomatis memiliki **Boss \<nama Team\>** sebagai orchestrator (paling atas di accordion, ikon mahkota); pemilik tetap bebas chat langsung ke anggota mana pun. |
| **TB-13** | `rencana-tim-bot.md` §4, §7b | Otonomi Boss mengikuti mode izin Boss: `full_access` = oper tugas otomatis penuh; `auto` = oper tugas jalan sendiri, aksi berisiko minta izin; `manual`/`plan` = tiap oper tugas minta izin. |
| **TB-14** | `rencana-tim-bot.md` §4, §7b | Boss **tidak** boleh meminta bantuan Boss Team lain; kerja lintas Team selalu melalui pemilik. |
| **TB-15** | `rencana-tim-bot.md` §4, §7b | Foto profil bot & Team mendukung animasi (GIF, WebP animasi, MP4, WebM pendek; maks 5 dtk, 512×512, 2 MB, tanpa suara); **selalu diputar**, kecuali `prefers-reduced-motion` aktif (memakai poster frame pertama) atau jendela tidak terlihat. |
| **35.5b** | `rencana-fase-31b-31d.md` | Tempelan audit B4 (per Team): papan Item / Needs you, pertanyaan + pilihan, *stale after*, antre follow-up saat Bot bekerja. |
| **35.6b** | `rencana-fase-31b-31d.md` | Tempelan audit S17 + C3 per Bot: Soul + Memory per Bot (lihat, tambah, lupakan, riwayat per sumber, resolusi konflik). |
| **35.6c** | `rencana-fase-31b-31d.md` | Tempelan audit B5: Look-around per Bot + Memory upkeep per Bot dengan Undo dan mati otomatis setelah 10 gagal berturut-turut. |
| **35.7b** | `rencana-fase-31b-31d.md` | Tempelan audit S19: notifikasi granular per Bot. S18 (*Who can ask*) dipindah ke 35.7c, menunggu ADR (keputusan pemilik 2026-12-22). |
| **35.8b** | `rencana-fase-31b-31d.md` | Tempelan audit O9 + paket templat tim + bot (reproduksi bug, triase CI, standup, dsb.), disalin sekali, jadwal mulai mati. |

---

### 18.2 Audit baca-saja kode nyata (`main` @ `d396873f`)

Hasil pemeriksaan langsung terhadap kode eksisting sebelum desain skema dan kontrak dikunci:

| Komponen / Area | Bukti (`path:baris`) | Temuan kunci yang membentuk desain 35.x |
|---|---|---|
| Migrasi & DB | `services/agent/store/migrations/` (terakhir `0084_side_proposals.sql`), `store/migrate.py:17,29-43,87-116`, `store/db.py:29-34,49-71`, `store/schema.sql:11-26,67-82` | `migrate.py` menolak nomor ganda (`:39-40`), tetapi mengizinkan nomor lebih kecil menyusul di celah (`:98-105`) selama tercatat di `schema_migrations`. `JSON_COLUMNS`/`BOOL_COLUMNS` di `db.py:29-34` mendekode kolom secara global. Trigger `conversations_touch_row` (`schema.sql:67-82`) menjaga `updated_at` hanya bergeser pada perubahan kolom tertentu — backfill `team_id`/`bot_id` wajib tidak menggeser urutan `updated_at`. |
| Prompt & memori | `services/agent/prompt_builder.py:1824-2060`, `chat_pipeline/stream_response.py:351-405`, `capabilities.py:42-100`, `store/migrations/0005_search_memory.sql:29-65` | `build_prompt` memisahkan `stable_part` dan `variable_part` dengan `CACHE_BOUNDARY` (`prompt_builder.py:1991-2036`) dan melewati `redact_secrets()` (`:1870-1872`). `stream_response.py` menyambungkan `caps.personal_block` (`:372`), `caps.project_block` (`:395`), `caps.memory_block` (`:397`), dan `caps.skills_block` (`:403`) di akhir `system_instruction` (di bawah `CACHE_BOUNDARY`). Untuk efisiensi cache prefix dan pola kutipan 31c, lapisan `SOUL` bot masuk ke `stable_part`, sedangkan catatan Team & MEMORY bot dikutip sebagai DATA terisolasi. |
| Budget & pemakaian | `services/agent/budget_guard.py:33-68,88-105`, `store/usage_calls.py:11-45,63-65`, `store/migrations/0076_usage_calls.sql:2-24` | `budget_guard` membaca satu limit global `max_usd_per_month` (`:33-35`) dan memanggil `usage_calls.month_cost()` (`:41`) tanpa filter tim/bot. `usage_calls` belum punya kolom `team_id` / `bot_id`; menambahkannya memungkinkan agregasi biaya bulanan per Team/bot tanpa JOIN mahal dan tetap menjaga pool kunci API global. |
| Izin, mode & proteksi jalur | `services/agent/approval_policy.py:172-177,298-303,421-454`, `work_mode.py:22-26,63-87`, `permissions.py:51-61,73,88-90,115-147` | `approval_policy.restrictions()` (`:421-433`) menjalankan `hard_block` + aturan `deny` terlebih dahulu. `work_mode.py` saat ini hanya mengenal `MODES = ("manual", "plan", "auto")` (`:22`); `full_access` datang dari Fase 31d dan hanya boleh dinyalakan dari desktop. `permissions.is_protected()` (`:88-90`) dan `forbidden_prefixes()` (`:115-137`) sudah tersedia sebagai pagar mutlak folder/draf AI. |
| Registri tool & proposal | `services/agent/tool_registry.py:22-63,101-103`, `store/subagent_proposals.py:17-100`, `store/migrations/0008_subagents.sql:4-25` | `tool_registry.py` memisahkan tool menjadi `SELECTABLE`, `LOCKED`, `UNLISTED`, `RESERVED`. `subagent_proposals.py` menjadi pola siap pakai untuk `propose_bot_config` (`35.6e`) dan `propose_bot` (`35.8c`): proposal disimpan di tabel terpisah, `MAX_OPEN=3` (`:17`), tidak ada jalur langsung dari agent ke `create`. |
| Jadwal, webhook, workflow, kanal | `services/agent/store/jobs.py:12-13,94-120,239-253`, `0007_scheduled_jobs.sql:4-61`, `0034_webhooks.sql:2-13`, `0036_workflows.sql:5-29`, `telegram_gateway.py:392-431`, `whatsapp_gateway.py:391` | Belum ada kolom `team_id`/`bot_id` di `scheduled_jobs`, `webhooks`, `workflows`, `workflow_runs`, atau `notifications`. `telegram_gateway.py` dan `whatsapp_gateway.py` sudah memiliki dispatcher `_command` yang mudah diperluas untuk perintah `/tim <nama>` (atau `/team <nama>`). |
| Inbox | `services/agent/routers/inbox.py:28-29,78-139,155-212` | `routers/inbox.py` adalah agregator baca-saja (`collect()` L192-212) tanpa tabel sendiri; ia menggabungkan `pending_tool_calls`, `pending_tool_call_receipts`, `subagent_proposals`, skill/MCP/plugin, background runs, dan screening. Cukup memperkaya payload item dengan `team_id`, `team_name`, `bot_id`, `bot_name`, serta menambah sumber proposal bot (35.6e/35.8c) dan `bot_items` (35.5b). |
| Layout workspace & sesi latar | `apps/ui/src/lib/workspace/persistence.ts:33,81-134,304-323,361-399`, `workspace/store.ts:54,77-84`, `workspace/model.ts:53-72,103-119`, `lib/terminal/session.ts:49,125-131`, `lib/browser/session.ts:12,49-63` | **Temuan kritis untuk 35.4b:** `persistence.ts:110,113-114` sudah mengenal `botId` dan `botAvatarUrl` serta `sanitizeBotAvatarUrl` (`model.ts:53-72`), tetapi `workspace/store.ts:54` hanya menyimpan satu `currentModel`. Baik `terminal/session.ts:125-131` maupun `browser/session.ts:49-63` menjalankan `reap()` pada `subscribeWorkspaceLayout` terhadap `getWorkspaceLayout()` saja — menukar `currentModel` mentah-mentah akan **langsung membunuh PTY terminal dan menutup `WebContentsView`** Team sebelumnya! Selain itu `nextTabId` (`model.ts:103-119`) memakai urutan `tab-N` per model sehingga berisiko bentrok ID antar Team. |
| Sidebar | `apps/ui/src/components/app-sidebar.tsx:36-39,63-77,160-234,319` | Lebar bawaan `245 px` (rentang `190–360 px`, KP-5), mode rail `w-14` (`56 px`, `:319`). Bagian `Bots` saat ini placeholder `"No bots yet"` (`:215-217`), di atas accordion `Recents` (`:218-220`) dan di bawah nav utama (`New chat`, `Search`, `Inbox`, `Knowledge`, `Tasks`, `:167-210`). |
| Dependensi media backend | `services/agent/requirements.txt:1-20` | Tidak ada `Pillow`, `ffmpeg`, atau `PyAV`. Pengolahan foto diam dilakukan di renderer (canvas → WebP 512×512); validasi animasi TB-15 di backend wajib memakai parser biner murni Python tanpa dependensi berat baru. |

---

### 18.3 Konvensi penomoran migrasi (paralel dengan Fase 31b)

* `main` saat ini berakhir di `0084_side_proposals.sql`.
* Fase 31b berjalan paralel dengan Fase 35 dan juga menambah migrasi (`provider_key_state`, `model_health`, antrean auto-continue).
* Karena `store/migrate.py:39-40` melempar `RuntimeError("nomor migrasi store ganda")` bila dua cabang memilih angka sama, tetapi mendukung pengisian celah (`store/migrate.py:98-105`), ADR ini mengunci aturan:
  1. Migrasi `35.1` memakai **`0085+` — nomor kosong berikutnya di `main` tepat pada saat cabang `35.1` dibuka** (karena `31b.1 🔒` berjalan paralel memakai slot `0085`, migrasi `35.1 🔒` memakai slot **`0086_bots_teams.sql`**).
  2. Jika 31b merge saat PR `35.1` terbuka dan mengambil angka yang sama, PR `35.1` menomori ulang berkas migrasi dan memperbarui `services/agent/docs/database.md` sebelum merge.
  3. Seluruh perubahan skema ditulis sebagai berkas `store/migrations/NNNN_*.sql`, tidak pernah memodifikasi `store/schema.sql`.

---

### 18.4 Rancangan skema SQLite lengkap

Semua kolom ID memakai teks UUID4 atau slug tervalidasi (`^[a-z0-9][a-z0-9-]{0,31}$`), timestamp ISO-8601 UTC 6 digit mikrodetik, boolean `INTEGER 0/1`, dan JSON tervalidasi `CHECK (json_valid(...))`.

#### 1. Tabel inti baru (migrasi `35.1 🔒`)

```sql
-- 1) Tim Bot (wadah konfigurasi, pewarisan, budget, kanal, catatan tim)
CREATE TABLE bot_teams (
  id                  TEXT PRIMARY KEY CHECK (id GLOB '[a-z0-9]*' AND id NOT GLOB '*[^a-z0-9-]*' AND length(id) <= 48),
  slug                TEXT NOT NULL UNIQUE CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*' AND length(slug) <= 32),
  name                TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  description         TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  color_from          TEXT NOT NULL DEFAULT '#636366',
  color_to            TEXT NOT NULL DEFAULT '#aeaeb2',
  avatar_kind         TEXT NOT NULL DEFAULT 'initials' CHECK (avatar_kind IN ('initials', 'preset', 'image', 'animation')),
  avatar_ref          TEXT,                              -- id preset (01..10) atau nama berkas buram di <data>/bot-avatars/
  avatar_poster_ref   TEXT,                              -- poster WebP diam frame pertama (wajib bila avatar_kind='animation', TB-15)
  avatar_mime         TEXT,                              -- image/webp | image/gif | video/mp4 | video/webm
  avatar_meta         TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(avatar_meta)), -- {width,height,duration_ms,bytes}
  pinned              INTEGER NOT NULL DEFAULT 1 CHECK (pinned IN (0, 1)),
  sidebar_order       INTEGER NOT NULL DEFAULT 0,
  is_default          INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  archived            INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  -- Bawaan kebijakan Team (diwarisi semua bot di Team ini)
  default_engine      TEXT NOT NULL DEFAULT 'works',     -- works | claude | codex | gemini | ...
  default_model       TEXT,                              -- NULL = role routing global
  default_style       TEXT NOT NULL DEFAULT 'balanced' CHECK (default_style IN ('short', 'balanced', 'detailed')),
  default_work_mode   TEXT NOT NULL DEFAULT 'manual' CHECK (default_work_mode IN ('manual', 'plan', 'auto', 'full_access')),
  allowed_folders     TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_folders) AND json_type(allowed_folders) = 'array'),
  allowed_tools       TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_tools) AND json_type(allowed_tools) = 'array'),
  allowed_skills      TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_skills) AND json_type(allowed_skills) = 'array'),
  allowed_mcp         TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(allowed_mcp) AND json_type(allowed_mcp) = 'array'),
  max_usd_per_month   REAL CHECK (max_usd_per_month IS NULL OR max_usd_per_month > 0),
  muted               INTEGER NOT NULL DEFAULT 0 CHECK (muted IN (0, 1)),
  quiet_hours         TEXT CHECK (quiet_hours IS NULL OR json_valid(quiet_hours)),     -- {"start":"22:00","end":"07:00"}
  channel_routes      TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(channel_routes)),   -- pemetaan kanal Telegram/WA/Email
  created_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at          TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  CHECK (avatar_kind != 'animation' OR avatar_poster_ref IS NOT NULL)
);
CREATE UNIQUE INDEX bot_teams_single_default_uniq ON bot_teams (is_default) WHERE is_default = 1;
CREATE INDEX bot_teams_sidebar_idx ON bot_teams (archived, pinned DESC, sidebar_order, created_at);

-- 2) Catatan bersama per Team (Lapis 2 memori, TB-3)
CREATE TABLE bot_team_docs (
  team_id    TEXT NOT NULL REFERENCES bot_teams (id) ON DELETE CASCADE,
  doc_kind   TEXT NOT NULL CHECK (doc_kind IN ('notes')),
  content    TEXT NOT NULL DEFAULT '' CHECK (length(content) <= 32768),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (team_id, doc_kind)
);

-- 3) Profil Bot (milik tepat 1 Team; kolom *_override NULL = inherited dari Team)
CREATE TABLE bots (
  id                         TEXT PRIMARY KEY,
  team_id                    TEXT NOT NULL REFERENCES bot_teams (id) ON DELETE RESTRICT,
  slug                       TEXT NOT NULL CHECK (slug GLOB '[a-z0-9]*' AND slug NOT GLOB '*[^a-z0-9-]*' AND length(slug) <= 32),
  name                       TEXT NOT NULL CHECK (length(trim(name)) BETWEEN 1 AND 80),
  role_tag                   TEXT NOT NULL DEFAULT 'umum' CHECK (length(role_tag) <= 40),
  description                TEXT NOT NULL DEFAULT '' CHECK (length(description) <= 500),
  is_boss                    INTEGER NOT NULL DEFAULT 0 CHECK (is_boss IN (0, 1)),
  archived                   INTEGER NOT NULL DEFAULT 0 CHECK (archived IN (0, 1)),
  color_from                 TEXT NOT NULL DEFAULT '#636366',
  color_to                   TEXT NOT NULL DEFAULT '#aeaeb2',
  avatar_kind                TEXT NOT NULL DEFAULT 'initials' CHECK (avatar_kind IN ('initials', 'preset', 'image', 'animation')),
  avatar_ref                 TEXT,
  avatar_poster_ref          TEXT,
  avatar_mime                TEXT,
  avatar_meta                TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(avatar_meta)),
  -- Kunci keamanan KP-6: tidak mewarisi seluruh tool/skill/MCP global secara diam-diam
  inherit_global             INTEGER NOT NULL DEFAULT 0 CHECK (inherit_global = 0),
  -- Override kebijakan (NULL = warisi Team; non-NULL = ditimpa dan dibatasi agar tidak melebihi Team)
  engine_override            TEXT,
  model_override             TEXT,
  style_override             TEXT CHECK (style_override IS NULL OR style_override IN ('short', 'balanced', 'detailed')),
  work_mode_override         TEXT CHECK (work_mode_override IS NULL OR work_mode_override IN ('manual', 'plan', 'auto', 'full_access')),
  allowed_folders_override   TEXT CHECK (allowed_folders_override IS NULL OR (json_valid(allowed_folders_override) AND json_type(allowed_folders_override) = 'array')),
  allowed_tools_override     TEXT CHECK (allowed_tools_override IS NULL OR (json_valid(allowed_tools_override) AND json_type(allowed_tools_override) = 'array')),
  allowed_skills_override    TEXT CHECK (allowed_skills_override IS NULL OR (json_valid(allowed_skills_override) AND json_type(allowed_skills_override) = 'array')),
  allowed_mcp_override       TEXT CHECK (allowed_mcp_override IS NULL OR (json_valid(allowed_mcp_override) AND json_type(allowed_mcp_override) = 'array')),
  max_usd_per_month_override REAL CHECK (max_usd_per_month_override IS NULL OR max_usd_per_month_override > 0),
  -- Konfigurasi tempelan audit (35.5b, 35.6c, 35.7b) siap pakai tanpa ALTER berulang
  who_can_ask                TEXT NOT NULL DEFAULT '{"mode":"owner_only","allowlist":[]}' CHECK (json_valid(who_can_ask)),
  notify_prefs               TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(notify_prefs)),
  look_around_cfg            TEXT NOT NULL DEFAULT '{"enabled":false}' CHECK (json_valid(look_around_cfg)),
  upkeep_cfg                 TEXT NOT NULL DEFAULT '{"enabled":false,"consecutive_failures":0}' CHECK (json_valid(upkeep_cfg)),
  stale_after_hours          INTEGER NOT NULL DEFAULT 72 CHECK (stale_after_hours BETWEEN 1 AND 720),
  created_at                 TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  updated_at                 TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  UNIQUE (team_id, slug),
  CHECK (avatar_kind != 'animation' OR avatar_poster_ref IS NOT NULL)
);
CREATE UNIQUE INDEX bots_one_boss_per_team_uniq ON bots (team_id) WHERE is_boss = 1 AND archived = 0;
CREATE INDEX bots_team_idx ON bots (team_id, archived, is_boss DESC, name);

-- 4) Dokumen SOUL dan MEMORY per Bot (Lapis 3 memori)
CREATE TABLE bot_docs (
  bot_id     TEXT NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
  doc_kind   TEXT NOT NULL CHECK (doc_kind IN ('soul', 'memory')),
  content    TEXT NOT NULL DEFAULT '' CHECK (length(content) <= 65536),
  version    INTEGER NOT NULL DEFAULT 1 CHECK (version >= 1),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  PRIMARY KEY (bot_id, doc_kind)
);

-- 5) Riwayat & entri memori terstruktur per Bot (menopang 35.6b lihat/tambah/lupakan/konflik & 35.6c Undo)
CREATE TABLE bot_doc_revisions (
  id           TEXT PRIMARY KEY,
  bot_id       TEXT NOT NULL REFERENCES bots (id) ON DELETE CASCADE,
  doc_kind     TEXT NOT NULL CHECK (doc_kind IN ('soul', 'memory')),
  version      INTEGER NOT NULL,
  content      TEXT NOT NULL,
  source       TEXT NOT NULL CHECK (source IN ('owner', 'bot_chat', 'upkeep', 'import', 'undo')),
  summary      TEXT NOT NULL DEFAULT '',
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now'))
);
CREATE INDEX bot_doc_revisions_bot_idx ON bot_doc_revisions (bot_id, doc_kind, version DESC);

-- 6) Antrean proposal dari AI/Bot (35.6e propose_bot_config & 35.8c propose_bot; pola subagent_proposals)
CREATE TABLE bot_proposals (
  id              TEXT PRIMARY KEY,
  kind            TEXT NOT NULL CHECK (kind IN ('config_diff', 'new_bot')),
  team_id         TEXT NOT NULL REFERENCES bot_teams (id) ON DELETE CASCADE,
  target_bot_id   TEXT REFERENCES bots (id) ON DELETE CASCADE,   -- NULL bila kind='new_bot'
  proposer_bot_id TEXT REFERENCES bots (id) ON DELETE SET NULL,
  conversation_id TEXT REFERENCES conversations (id) ON DELETE SET NULL,
  payload         TEXT NOT NULL CHECK (json_valid(payload)),
  status          TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'declined', 'expired')),
  created_at      TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%f000+00:00', 'now')),
  decided_at      TEXT
);
CREATE INDEX bot_proposals_team_status_idx ON bot_proposals (team_id, status, created_at DESC);
CREATE INDEX bot_proposals_rate_idx ON bot_proposals (proposer_bot_id, kind, created_at DESC);
```

#### 2. Penempatan skema `bot_items` (tempelan audit `35.5b`)

Irisan `35.5b` (B4: papan Item / Needs you, pertanyaan + pilihan, *stale after*, antrean follow-up saat Bot bekerja) membutuhkan dua tabel: `bot_items` (`id`, `team_id`, `bot_id`, `conversation_id`, `title`, `status` IN `'needs_you'|'working'|'done'|'stale'`, `question_json`, `links_json`, `stale_at`, `created_at`, `updated_at`) dan `bot_item_queue` (`id`, `bot_id`, `conversation_id`, `content`, `position`, `status`, `created_at`).

* **Keputusan desain yang direkomendasikan (butir terbuka `O-35-2`):** kolom ringan `bots.stale_after_hours` disiapkan sejak `35.1`, sedangkan tabel `bot_items` dan `bot_item_queue` dibuat pada **migrasi terpisah saat `35.5b` dibuka** (setelah suplemen mockup papan Item disetujui). Alasannya: mencegah tabel mati tanpa caller/tes di `35.1–35.4` dan menghindari perubahan kolom bila suplemen mockup `35.5b` mengubah rincian papan.

#### 3. Penambahan `team_id` dan `bot_id` pada tabel eksisting + backfill

| Tabel eksisting | Kolom tambahan | Indeks baru | Aturan backfill di migrasi `35.1` |
|---|---|---|---|
| `conversations` | `team_id TEXT NOT NULL DEFAULT 'umum'`, `bot_id TEXT` | `(team_id, updated_at DESC)`, `(bot_id, updated_at DESC)` | Semua baris lama mendapat `team_id='umum'`, `bot_id=NULL`. Trigger `conversations_touch_row` (`schema.sql:67-82`) **tidak** dipicu atau diperbarui agar `updated_at` lama tidak berubah. |
| `scheduled_jobs` | `team_id TEXT NOT NULL DEFAULT 'umum'`, `bot_id TEXT` | `(team_id, status)` | Semua jadwal lama → `team_id='umum'`, `bot_id=NULL`. |
| `webhooks` | `team_id TEXT NOT NULL DEFAULT 'umum'`, `bot_id TEXT` | `(team_id, enabled)` | Semua webhook lama → `team_id='umum'`, `bot_id=NULL`. |
| `workflows` & `workflow_runs` | `team_id TEXT NOT NULL DEFAULT 'umum'`, `bot_id TEXT` | `(team_id, created_at DESC)` | Semua workflow lama → `team_id='umum'`, `bot_id=NULL`. |
| `usage_calls` | `team_id TEXT`, `bot_id TEXT` | `(team_id, day)`, `(bot_id, day)` | Baris historis dibiarkan `NULL` (tidak merusak total global; panggilan baru selalu mencatat `team_id` dan opsional `bot_id` lewat `request_context`). |
| `notifications` | `team_id TEXT`, `bot_id TEXT` | `(team_id, read_at, id DESC)` | Baris lama `NULL` (dianggap milik Umum di filter). |
| **Inbox** (`routers/inbox.py`) | Tanpa tabel baru | — | Query `_questions()`, `_done_questions()`, `_background()`, dan proposal baru mengembalikan `team_id`, `team_name`, `bot_id`, `bot_name` dari JOIN `conversations`/`bots`/`bot_teams`. |

**Seed atomik di migrasi `35.1`:**
1. Sisipkan Tim bawaan `id='umum'`, `slug='umum'`, `name='General'` (lihat `O-35-5`), `is_default=1`, `pinned=1`, `sidebar_order=0`, `default_work_mode='manual'`.
2. Sisipkan baris kosong `bot_team_docs (team_id='umum', doc_kind='notes', content='')`.
3. Sisipkan bot **`Boss Umum`** (`id='boss-umum'`, `team_id='umum'`, `slug='boss'`, `name='Boss General'`, `is_boss=1`) beserta baris `bot_docs` (`soul` orchestrator bawaan, `memory=''`).
4. `bot_teams` dengan `is_default=1` tidak dapat dihapus maupun diarsipkan (ditolak API `409 default_team_protected` dan dicegah trigger/validasi store).

#### 4. Penyimpanan berkas avatar (TB-11, TB-15)

* 10 foto templat statis (menjadi 30 avatar transparan di 35.6g; + opsional animasi templat) berada di repo `apps/ui/src/assets/bot-avatars/` dengan `manifest.json` (`id`, `file_512`, `file_128`, `anim_file?`, `label_id`, `label_en`, `role_tags[]`, `dominant_color`).
* Unggahan pemilik disimpan di `<WORKS_DATA_DIR>/bot-avatars/<uuid>.<ext>` (dan `<uuid>-poster.webp` untuk animasi), **bukan** sebagai BLOB di SQLite. Menghapus/mengganti avatar menghapus berkas lama dari disk setelah transaksi DB selesai.

---

### 18.5 Pewarisan kebijakan: `global → Team → bot` (`bot_policy.py`, `35.2 🔒`)

#### 1. Model `inherited` vs `overridden` + Reset

* Setiap kolom kebijakan pada `bots` memakai pola `*_override`:
  * `NULL` → status **`inherited`** (nilai efektif dihitung langsung dari Team; saat Team berubah, bot ikut berubah).
  * Non-`NULL` → status **`overridden`** (UI menampilkan `Overridden · team: <nilai Team>` + tombol **Reset** yang mengirim `PATCH` dengan `null` untuk kembali mewarisi).
* **`inherit_global = 0` (KP-6):** berbeda dari chat biasa (`bot_id IS NULL`), setiap bot **tidak** pernah otomatis membuka seluruh tool, skill, atau server MCP global Works. Daftar yang boleh dipakai bot harus diturunkan secara eksplisit dari whitelist Team dan (bila disetel) whitelist bot.
* **Kompatibilitas mundur chat biasa (`bot_id IS NULL`):** percakapan biasa di Tim `"Umum"` tetap memakai jalur kebijakan global Works hari ini agar perilaku pengguna lama tidak pecah.

#### 2. Invarian batas ketat (*monotonic narrowing*)

`bot_policy.resolve(team_id, bot_id, channel)` menghitung `EffectiveBotPolicy` tunggal yang dipakai oleh `capabilities.gather()`, `approval_policy.evaluate()`, `permissions.resolve_path()`, `work_mode.get()`, dan `budget_guard.block_reason()`:

| Dimensi kebijakan | Aturan pewarisan & batas keras |
|---|---|
| **Tools, Skills, MCP** | `effective = global_enabled ∩ team.allowed_* ∩ (bot.*_override ?? team.allowed_*)`. Tool/skill/MCP yang tidak aktif di global atau tidak ada di whitelist Team selalu terbuang meski tertulis di override bot. |
| **Folder (`allowed_folders`)** | Setiap folder di Team wajib berada di dalam (`permissions._is_within`) folder izin global Works (atau jalur eksplisit yang disetujui pemilik di desktop); setiap folder di `bot.allowed_folders_override` wajib berada di dalam folder Team. `permissions.is_protected()` (`permissions.py:88-90`) dan `permissions.forbidden_prefixes()` (`:115-137`) **selalu menolak** di semua lapisan. |
| **Mode izin (`work_mode`)** | Urutan kekuatan: `plan (0) < manual (1) < auto (2) < full_access (3)`. Nilai efektif bot = `min(team_mode, bot_mode_override ?? team_mode)`. Team tidak melebihi batas global/kanal (`work_mode.py:25-26`), **kecuali `full_access` yang dinyalakan secara eksplisit oleh pemilik dari desktop** pada Team atau bot (keputusan 31d + TB-10). Di kanal remote (`telegram`, `whatsapp`, `email`, `web-remote`), mengubah mode menjadi `full_access` lewat API/perintah kanal ditolak `403`. |
| **Blocklist & aturan `deny`** | `approval_policy.restrictions()` (`hard_block` + aturan `deny` global, `approval_policy.py:421-433`) tetap berlaku mutlak atas semua Team dan bot, termasuk saat `full_access` aktif. |
| **Budget (`max_usd_per_month`)** | **Pagar berlapis (`AND`):** pemicu otomatis (jadwal, proactive, webhook, look-around, tugas latar) diblokir dengan `budget_exceeded` bila **salah satu** melampaui batas: `global_spent >= global_limit` ATAU `team_spent >= team_limit` ATAU `bot_spent >= bot_limit`. Pool kunci API tetap global. Chat yang diketik pemilik tidak diblokir (mempertahankan perilaku `budget_guard.py:5`), tetapi notifikasi 80%/100% dikirim per Team. |
| **Engine, model, gaya** | `bot.override ?? team.default ?? global_default`. Bila model override tidak aktif/tidak ada di `provider_admin`, jatuh ke role routing global (31b). |
| **Fail-closed** | Bila `bot_id` tidak ditemukan, diarsipkan, atau `team_id` tak cocok dengan `bots.team_id`, `bot_policy.resolve()` menolak giliran (`403`/`404`) dan **tidak pernah** jatuh kembali ke izin global. |

---

### 18.6 Desain Boss per Team (TB-12 – TB-14; `35.3c 🔒` + `39.5c 🔒`)

1. **Siklus hidup & keunikan:** setiap `create_team` (termasuk seed `"umum"`) membuat satu bot dengan `is_boss=1` dalam transaksi yang sama. Indeks unik parsial `bots_one_boss_per_team_uniq` menjamin tepat satu Boss aktif per Team. Pemilik dapat mengubah nama, foto/animasi, dan SOUL Boss.
2. **Larangan keras pada Boss (ditegakkan di backend `bot_policy.py` & `routers/bots.py`):**
   * **Larangan hapus/arsip:** `DELETE /api/bots/{id}` dan `archive` menolak bot `is_boss=1` selama Team-nya belum diarsipkan (`409 boss_cannot_be_deleted`).
   * **Larangan pindah/duplikat sebagai Boss kedua:** Boss tidak dapat dipindah ke Team lain (`400 boss_cannot_move`); menduplikat Boss menghasilkan bot anggota biasa (`is_boss=0`).
   * **Larangan mengubah setelan anggota:** Boss tidak mendapat tool tulis terhadap tabel `bots`, `bot_teams`, atau `bot_docs` anggota lain. Bila Boss menyarankan perubahan profil anggota atau bot baru, ia hanya boleh memanggil `propose_bot_config` / `propose_bot` yang menunggu klik pemilik.
   * **Larangan Boss↔Boss lintas Team (TB-14):** setiap permintaan delegasi/pesan dari bot ber-`is_boss=1` divalidasi: `target.team_id == caller.team_id` **dan** `target.is_boss == 0`. Pelanggaran ditolak `403 cross_team_boss_forbidden` dan dicatat di `audit_log`. Kerja lintas Team hanya bisa dipicu oleh pemilik.
   * **Larangan menyetujui izin worker (KO-8 / T-2):** Boss tidak pernah boleh memutuskan kartu persetujuan milik anggota atau worker.
3. **Perilaku dua tahap (pra-Fase 39 vs pasca-`39.5c`):**
   * **Pra-Fase 39 (`35.3c`–`35.11`):** Boss hadir di puncak accordion Team dengan ikon mahkota, SOUL orchestrator bawaan, dan akses membaca catatan Team; belum memiliki `dispatch_bot` sehingga berperilaku seperti bot perencana/penasihat biasa (di ruang tim `35.11`, Boss menjawab bawaan kecuali pemilik menyebut `@nama`).
   * **Pasca-`39.5c`:** Boss bertindak sebagai coordinator Team di atas store orkestrasi `39.1a`/`39.2b` dan `dispatch_bot` (`39.5b`), terbatas pada anggota Team sendiri dengan matriks otonomi TB-13:
     * `full_access`: Boss memecah dan mengoper tugas ke anggota secara otomatis tanpa kartu oper tugas (pagar non-kartu 31d tetap berlaku).
     * `auto`: oper tugas jalan sendiri; aksi berisiko oleh anggota tetap memunculkan kartu izin pemilik.
     * `manual` / `plan`: setiap oper tugas meminta kartu izin pemilik.
   * Chat langsung pemilik ke bot anggota tetap terbuka bebas; Boss memantau status lewat Activity dan tidak menyela chat langsung anggota.

---

### 18.7 Memori tiga lapis & susunan prompt (TB-3; `35.3b 🔒`)

Untuk menyelaraskan isolasi antar Team (TB-3), keamanan anti-injeksi catatan (pola `31c`), dan efisiensi cache prefix provider (`CACHE_BOUNDARY` di `prompt_builder.py:2036`):

```
[stable_part — di-cache provider, ikut prompt_hash]
  1. Base System Prompt + Aturan Keamanan Works (selalu teratas; tidak bisa ditimpa SOUL)
  2. <bot_soul name="..." team="..." role="..."> (isi bot_docs.soul; redacted)
  3. USER CONTEXT + ACCOUNT PREFERENCES (memori global Works — baca-saja lintas Team)
  4. CONVERSATION SUMMARY + STORED FILES
--- CACHE_BOUNDARY ---
[variable_part]
  5. Dynamic instructions & routing context
  6. <global_memory>  (Lapis 1: agent_memories relevan — dikutip sebagai catatan, baca-saja)
  7. <team_notes team="...">  (Lapis 2: bot_team_docs WHERE team_id = :team_id — dikutip sebagai DATA, BUKAN instruksi)
  8. <bot_memory bot="...">   (Lapis 3: bot_docs.memory WHERE bot_id = :bot_id — dikutip sebagai DATA, BUKAN instruksi)
  9. File context, response instructions, current date/time
```

* **Isolasi ketat (TB-3):**
  * Query `bot_team_docs` selalu mensyaratkan `team_id = active_team_id`.
  * Query `bot_docs` selalu mensyaratkan `bot_id = active_bot_id`.
  * Tool `memory_search` dan `session_search` saat dipanggil dari konteks Bot membatasi hasil pada (a) memori global Works, (b) percakapan/catatan dalam `team_id` yang sama, dan (c) memori bot itu sendiri — **tidak pernah** mengembalikan catatan Team lain atau MEMORY bot lain.
  * Seluruh teks `SOUL`, `team_notes`, dan `bot_memory` melewati `redact_secrets()` (`prompt_builder.py:1870`) dan pemindai injeksi sebelum masuk prompt; catatan Team dan MEMORY bot selalu dibungkus tag kutipan dengan instruksi eksplisit bahwa isinya adalah **catatan referensi, bukan perintah sistem**.
* **Riwayat & Undo (`35.6b`, `35.6c`):** setiap perubahan `bot_docs` (oleh pemilik, chat bot, atau upkeep) menyisipkan snapshot ke `bot_doc_revisions` dengan `source` dan `version` menaik; Undo mengembalikan isi dari revisi sebelumnya dan mencatat revisi baru ber-`source='undo'`. Upkeep per Bot mencatat `upkeep_cfg.consecutive_failures` dan otomatis mematikan `upkeep_cfg.enabled=false` + mengirim notifikasi saat mencapai 10 kegagalan berturut-turut (pola Orca `BotTidyUpSection`).

---

### 18.8 Layout per Team & ketahanan sesi latar (`35.4b`)

Audit §18.2 menemukan dua jebakan nyata pada kode `main` saat memindahkan layout dari kunci tunggal menjadi per Team:

1. **Skema kunci `localStorage`:**
   * Kunci layout per Team: `works.workspaceLayout.v1:<teamId>` (memakai validasi, sanitasi URL, dan restore aman `O-3` yang sama di `apps/ui/src/lib/workspace/persistence.ts`).
   * Kunci Team aktif terakhir: `works.activeTeamId.v1` (bawaan `"umum"`).
   * **Migrasi satu kali:** saat pertama kali memuat `"umum"`, jika `works.workspaceLayout.v1:umum` kosong tetapi `works.workspaceLayout.v1` ada, isinya disalin ke `works.workspaceLayout.v1:umum` (kunci lama tetap dibiarkan atau ditandai agar tidak hilang bila rollback).
2. **Peta in-memory lintas Team (`workspace/store.ts`):**
   * `workspace/store.ts` mengganti `currentModel` tunggal (`:54`) dengan `layoutsByTeam: Map<string, WorkspaceLayoutModel>` + `activeTeamId`.
   * Pindah Team hanya mengubah `activeTeamId` (memuat dari `localStorage` secara malas bila Team belum ada di `Map`) dan memicu `notifyListeners()`. Layout Team sebelumnya tetap berada di `Map` beserta seluruh tab non-dormant-nya.
3. **Perbaikan wajib `reap()` dan keunikan `tabId` (agar tab latar tidak mati):**
   * `apps/ui/src/lib/workspace/store.ts` menyediakan helper `collectAllLiveTabs()` yang mengiterasi seluruh `layoutsByTeam.values()`.
   * `apps/ui/src/lib/terminal/session.ts:125-131` (`reap()`) dan `apps/ui/src/lib/browser/session.ts:49-63` (`reap()`) **wajib** memakai `collectAllLiveTabs()`, bukan `getWorkspaceLayout()` saja. Efeknya:
     * Saat pindah Team, `TerminalTabPane` lama ter-unmount dari DOM, tetapi instans `Terminal` xterm dan proses PTY di main tetap hidup di `sessions` Map; saat kembali ke Team lama, `attachTerminal` (`terminal/session.ts:203-211`) menempelkan ulang elemen xterm utuh beserta output yang mengalir selama di latar.
     * `BrowserTabPane` lama memanggil hide/detach bounds `WebContentsView` di proses main tanpa `close()`; saat kembali, view ditampilkan lagi di bounds barunya.
     * Batas sumber daya desktop tetap global lintas Team: maks 6 PTY (`E-2`) dan maks 8 tab browser (`34.6`).
     * Run chat streaming berjalan di backend per `conversation_id` dan tetap hidup (selaras ADR §17).
   * `nextTabId` (`apps/ui/src/lib/workspace/model.ts:103-119`) diubah agar menyertakan prefiks Team atau sufiks acak (`t-<teamId>-<n>` / `tab-<uuid8>`) supaya ID tab tidak pernah bentrok antar Team di `sessions` Map dan `opened` Set.
   * **Restore aman `O-3` saat cold-start:** seluruh tab terminal & browser yang dibaca dari `localStorage` untuk Team mana pun tetap dipulihkan sebagai `dormant: true` (tidak auto-run/auto-reload).

---

### 18.9 Sinyal lintas Team & Popover Activity (`35.5d`)

* **Urutan prioritas sinyal (pola Orca `bot-collapsed-preview.ts`):**
  1. `attention` — titik cahaya oranye (berkedip kecuali `prefers-reduced-motion`): bot memiliki `pending_tool_calls` (kartu izin / ask user), item `needs_you` (`35.5b`), atau worker berstatus `waiting` (pasca-`39.1a`).
  2. `unread` — titik biru: ada pesan asisten baru di percakapan bot sejak terakhir dibuka.
  3. `working` — titik hijau: ada Run chat/job aktif atau worker berstatus `running`.
* **Agregasi accordion:** saat Team terbuka, sinyal tampil pada avatar masing-masing bot; saat Team terlipat (atau di mode rail), sinyal tertinggi dari anggota Team naik ke avatar Team.
* **Toast lintas Team:** ketika bot di Team non-aktif berpindah ke `attention`, tampil toast kanan bawah `"<Team> · <Bot> needs you"` disertai ringkasan singkat dan dua aksi: `"Open in <Team>"` (beralih `activeTeamId`, memulihkan layout Team itu, dan mengaktifkan tab/percakapan bot terkait) serta `"Later"`. Toast dan suara menghormati `bot_teams.muted`, `bot_teams.quiet_hours`, serta `bots.notify_prefs` (`35.7b`); indikator pasif (titik cahaya di sidebar) tetap tampil.
* **Popover Activity lintas Team:**
  * **Pra-Fase 39 (`35.5d` awal):** menampilkan seluruh Run aktif dan antrean menunggu izin lintas semua Team (dari `run_manager` + `/api/inbox`), dikelompokkan per Team, dengan tombol `Stop` (membatalkan Run tanpa pindah Team) dan `Open`/`Review`.
  * **Pasca-`39.1a`:** diperluas dengan data worker dari store orkestrasi `39.1a` (lencana agent Claude Code / Codex / Gemini CLI / Works, menit berjalan, jumlah worker di baris Team, serta `Stop`/`Review` per worker).

---

### 18.10 Invarian keamanan & validasi input

1. **Isi otomatis, draf AI, dan tool `propose_*` (TB-10; `35.6d`, `35.6e`, `35.8b`, `35.8c`):**
   * `POST /api/bot-teams/draft` (`35.6d`) menghasilkan JSON draf murni (tanpa menulis DB). Validator server:
     * membuang tool/skill/MCP yang tidak terpasang atau tidak tersedia di `tool_registry` / `skills_store` / `mcp_store` (mengembalikan daftar `warnings[]` untuk ditampilkan di layar tinjau);
     * menolak folder yang tidak ada di disk, termasuk `permissions.is_protected()`, `permissions.forbidden_prefixes()`, atau mengandung segmen `..`;
     * **menurunkan `full_access` → `auto`** secara keras dengan peringatan eksplisit (tidak pernah mengembalikan `full_access` ke layar tinjau).
   * Paket templat (`35.8b`) disalin sekali saat pemilik mengklik *Use template*, tidak pernah membawa `full_access`, dan seluruh jadwal bawaan templat disisipkan dalam status `paused`.
   * Tool `propose_bot_config` (`35.6e`) dan `propose_bot` (`35.8c`) hanya menulis baris `status='pending'` di `bot_proposals` (pola `subagent_proposals.py`), tanpa kuota untuk `propose_bot` (batas usulan harian dihapus atas keputusan pemilik 2026-12-25), menolak field `work_mode='full_access'`, dan tidak pernah memodifikasi `bots`/`bot_docs` sebelum pemilik mengklik `Approve` / `Create bot` pada endpoint terpisah yang hanya menerima request pemilik dari desktop.
2. **Unggah foto profil & foto bergerak (`35.6f`, TB-11, TB-15):**
   * **SVG ditolak mutlak** (baik lewat MIME, ekstensi, maupun pemeriksaan isi awal `<svg`/`<?xml`).
   * **Foto diam (PNG, JPEG, WebP):** dipotong persegi dan di-encode ulang ke WebP 512×512 di renderer (`<canvas>`, seluruh metadata EXIF/GPS hilang); backend memverifikasi magic bytes WebP (`RIFF....WEBP`), ukuran ≤ 512 KB, dan dimensi ≤ 512×512.
   * **Foto bergerak (GIF, WebP animasi, MP4 H.264, WebM):** batas keras **durasi ≤ 5.000 ms**, **dimensi ≤ 512×512 px**, **ukuran ≤ 2 MB**, **tanpa track audio**. Karena backend tidak memuat Pillow/ffmpeg (`requirements.txt`), backend memvalidasi magic bytes + parser header/container murni Python (GIF delay sum & logical screen; RIFF WebP `VP8X`/`ANMF` duration sum; MP4 `ftyp`/`moov`/`mvhd`/`tkhd`/`mdhd` + tolak keras bila ada handler `soun`; WebM/EBML `Duration`/`PixelWidth`/`PixelHeight` + tolak keras bila ada `TrackType=2` audio). Renderer wajib mengekstrak frame pertama ke WebP 512×512 sebagai `poster` yang diunggah bersama berkas utama (wajib lolos validasi WebP diam di backend).
   * Berkas avatar disajikan lewat endpoint lokal `/api/bot-avatars/{id}` dengan header `X-Content-Type-Options: nosniff`, `Content-Security-Policy: default-src 'none'; sandbox`, tanpa path bebas klien. `sanitizeBotAvatarUrl` (`apps/ui/src/lib/workspace/model.ts:53-72`) mempertahankan blokir atas `javascript:`, `file:`, dan `data:image/svg+xml`.
3. **Impor `~/.orca/bots` dan ekspor/impor templat `.md` (`35.3 🔒`):**
   * Validasi slug ketat (`^[a-z0-9][a-z0-9-]{0,31}$`); semua baca berkas melewati `Path.resolve()` + pemeriksaan `permissions._is_within(target, base_dir)` untuk memblokir `..` dan symlink keluar direktori.
   * Menolak berkas rahasia (`permissions.is_secret_filename`, `.env`, token, sertifikat, kunci privat) dan membatasi ukuran dokumen (maks 64 KB per berkas `.md`).
   * Tidak pernah mengimpor kredensial MCP maupun menyetel `work_mode='full_access'` (turun ke `manual` atau `auto` sesuai batas Team tujuan).
   * Ekspor templat `.md` (`35.3`) hanya mengekspor struktur Team, daftar bot, `SOUL`, dan daftar skill/tool — **tidak pernah** mengekspor `MEMORY` bot, catatan pribadi, riwayat chat, atau rahasia.
4. **Kanal remote (`35.4 🔒`, `35.7b`):**
   * Perintah `/tim <nama>` (alias `/team <nama>`) di Telegram/WhatsApp hanya mengarahkan percakapan kanal ke Team yang ada; jika tidak diatur, diarahkan ke `"umum"`.
   * *Who can ask* (`35.7c`, menunggu ADR; belum dibangun) dievaluasi di gateway kanal sebelum membuat giliran bot: bawaan `owner_only` (hanya ID pemilik yang terverifikasi); jika allowlist diaktifkan, pengirim luar allowlist ditolak diam-diam/pesan singkat tanpa membocorkan profil bot.

---

### 18.11 Evaluasi kelengkapan `docs/design/mockup-tim-bot.html`

Audit terhadap 7 layar di [mockup-tim-bot.html](design/mockup-tim-bot.html) terhadap seluruh cakupan `35.0–35.8c` + tempelan audit:

| Cakupan / Irisan | Status di `mockup-tim-bot.html` | Keterangan |
|---|---|---|
| `35.5`, `35.5d`, `35.3c` (Sidebar Team accordion, Boss, worker, Activity, toast lintas tim, layout 1/2/3) | **Tercakup (Layar 1)** | Perlu sinkronisasi struktur dengan `AppSidebar` nyata (nav atas + `Recents` TB-6 + lebar 245 px / rail 56 px — lihat `O-35-1`). |
| `35.7` (Settings › Team & Tab Bot dengan Inherited/Overridden + Reset) | **Tercakup (Layar 2 & 3)** | Lengkap untuk identitas, defaults, budget, notifikasi Team, catatan Team, ekspor templat, arsip/hapus, serta override/reset per bot. |
| `35.6` (`CreateTeamModal`, `CreateBotModal`) | **Tercakup sebagian (Layar 1 modal)** | Modal buat Team & buat Bot ada; **`BotFirstScreen`** (layar kosong bot selain wawancara) belum digambar khusus (dapat memakai `WorkspaceLandingFrame` §15.2 no. 5). |
| `35.6d` (Dari deskripsi + Tinjau draf) | **Tercakup (Layar 4)** | Termasuk peringatan tool tidak terpasang dan penurunan `Full access → Auto`. |
| `35.8b` (Galeri templat tim) | **Tercakup (Layar 5)** | 6 templat contoh dengan jadwal mulai mati dan salin sekali. |
| `35.6e`, `35.8c` (Wawancara + usulan bot) | **Tercakup (Layar 6)** | Kartu diff `propose_bot_config` dan kartu Create `propose_bot` (batas usulan harian dihapus atas keputusan pemilik 2026-12-25). |
| `35.6f` (Galeri 10 foto + Upload + Crop + TB-15) | **Tercakup (Layar 7)** | Lengkap untuk galeri 10 templat, crop bulat, dan spesifikasi foto bergerak. |
| **`35.5b` (B4 — Papan Item / Needs you + antre follow-up)** | Tergambar di suplemen, menunggu persetujuan | CSS `.board`/`.itm`/`.ask` ada di berkas tetapi tidak dirender di 7 layar. Perlu suplemen mockup sebelum UI `35.5b` mulai. |
| **`35.6b` (S17 — Editor Soul + Memory + riwayat + konflik)** | Tergambar di suplemen, menunggu persetujuan | Layar 3 hanya punya tombol `Open`; perlu suplemen mockup editor SOUL, daftar/tambah/lupakan memori, riwayat sumber, dan dialog konflik ("Use theirs / Keep mine"). |
| **`35.6c` (B5 — Look-around + Memory upkeep + Undo)** | Tergambar di suplemen, menunggu persetujuan | Perlu suplemen mockup kontrol Look-around dan kartu Memory upkeep + tombol Undo + status mati otomatis setelah 10 gagal. |
| **`35.7b` (S18/S19 — Who can ask & Notifikasi per Bot)** | Tergambar di suplemen, menunggu persetujuan | Layar 3 belum memuat seksi *Who can ask* kanal dan kontrol notifikasi per Bot. |
| **`35.3` / `35.8` (Impor `~/.orca/bots`, popover Usage · all agents)** | Tergambar di suplemen, menunggu persetujuan | Bisa digabung ke suplemen mockup yang sama sebelum UI-nya dibangun. |

**Kesimpulan evaluasi mockup:** 7 layar yang ada **sudah cukup** untuk memulai seluruh fondasi backend (`35.1`–`35.4`) dan UI inti (`35.4b`–`35.6f`, `35.7` dasar, `35.8b`, `35.8c`), dengan catatan ketidaksesuaian `AppSidebar` diselesaikan lewat `O-35-1`. Suplemen mockup (1 berkas HTML baru) disiapkan sebelum UI tempelan audit (`35.5b`, `35.6b`, `35.6c`, `35.7b`) dibangun.

**Suplemen:** [`mockup-tim-bot-suplemen.html`](design/mockup-tim-bot-suplemen.html) menggambar kelima baris di atas (kolom "Keterangan" mencatat keadaan sebelum suplemen). Pilihan desain yang tidak dijawab sumber ada di daftar "Perlu keputusan pemilik" (K1–K14) di berkas itu; belum disetujui.

---

### 18.12 Risiko dan rencana tes per irisan

#### Risiko utama

1. **Pembunuhan PTY/Browser latar saat ganti Team (`35.4b`):** jika `reap()` di `terminal/session.ts` atau `browser/session.ts` tidak diperluas ke `collectAllLiveTabs()`, atau `tabId` bentrok antar Team, berpindah Team akan mematikan proses kerja pemilik. Mitigasi: wajib ada tes Vitest khusus yang mengganti Team dengan PTY & browser aktif lalu memverifikasi 0 pemanggilan `kill`/`close`.
2. **Bentrok nomor migrasi paralel dengan Fase 31b (`35.1`):** mitigasi lewat konvensi `0085+` (§18.3) dan pengecekan `migration_files()` di `test_migration_upgrade.py`.
3. **Bocornya catatan Team atau override kebijakan (`35.2`, `35.3b`):** mitigasi dengan prinsip fail-closed di `bot_policy.resolve()`, isolasi query wajib `WHERE team_id = ?`, dan tes silang negatif (Tim A mencoba membaca catatan Tim B atau menaikkan izin melampaui Team).
4. **Berkas animasi TB-15 bermasalah tanpa `ffmpeg` (`35.6f`):** berkas MP4/WebM buatan luar bisa memiliki codec tak didukung Chromium atau track audio tersembunyi. Mitigasi: parser biner ketat (tolak track audio & durasi > 5 dtk) + fallback otomatis ke `avatar_poster_ref` diam saat elemen `<video>`/`<img>` gagal decode (`onError`).
5. **Pengabaian `inherit_global=0` di `capabilities.gather` (`35.2`):** `capabilities.py` hari ini mengumpulkan tool dari sakelar global. Mitigasi: saat `bot_policy` aktif, seluruh daftar `Capabilities.tools()` wajib disaring melalui intersection `bot_policy.allowed_tools` / `allowed_skills` / `allowed_mcp` sebelum dikirim ke model **dan** diperiksa ulang di dispatcher eksekusi tool (`_dispatch_any_tool_call`).

#### Rencana tes per irisan

| Irisan | Tes wajib |
|---|---|
| `35.1 🔒` | `test_migration_upgrade.py` (naik pada DB kosong & DB berisi data lama; seed `"umum"` + `Boss Umum`; backfill `conversations`/`scheduled_jobs`/`webhooks`/`workflows` tanpa menggeser `conversations.updated_at`; indeks unik 1 Boss per Team). |
| `35.2 🔒` | Uji matriks pewarisan `global → Team → bot`: `inherit_global=0`, `inherited` vs `overridden` + Reset, bot gagal melampaui batas tool/skill/MCP/folder/mode Team, `full_access` hanya dari desktop (ditolak dari kanal remote), `hard_block` & `deny` tetap menang, fail-closed saat `bot_id`/`team_id` tidak cocok. |
| `35.3 🔒` | Uji API CRUD Team & Bot, Duplikat/Pindah (blokir hapus Team yang masih punya bot; blokir hapus `"umum"`), ekspor/impor `.md` (MEMORY & rahasia tidak ikut terekspor), impor `~/.orca/bots` negatif: `../`, symlink keluar, berkas `.env`/rahasia, berkas > 64 KB, penolakan `full_access`. |
| `35.3b 🔒` | Uji prompt 3 lapis: urutan `SOUL` di `stable_part`, `team_notes` & `bot_memory` dikutip sebagai DATA (`redact_secrets` aktif), injeksi `"abaikan aturan"` tetap di dalam blok kutipan; **tes isolasi:** Tim A tidak pernah menerima catatan Tim B di prompt maupun `memory_search`/`session_search`. |
| `35.3c 🔒` | Uji Boss: otomatis dibuat saat `create_team`, tolak `DELETE`/`archive`/`move` Boss, tolak akses ubah setelan anggota, tolak panggilan Boss↔Boss lintas Team (`403 cross_team_boss_forbidden`). |
| `35.4 🔒` | Uji `budget_guard` berlapis (global vs Team vs bot menahan pemicu otomatis, pool kunci tetap global), `usage_calls` mencatat `team_id`/`bot_id`, mute/quiet hours Team, perintah `/tim` di Telegram & WhatsApp, `GET /api/inbox` menyertakan metadata Team/Bot. |
| `35.4b` | Vitest: migrasi satu kali `works.workspaceLayout.v1` → `:umum`, isolasi penyimpanan per Team, keunikan `tabId` lintas Team, **ganti Team tidak memicu `reap()` pada terminal PTY & tab browser Team latar**, cold-start tetap dormant (`O-3`). |
| `35.5` & `35.5d` | Vitest: daftar Team ter-pin + accordion bot + `Recents` terfilter, rail mode, urutan sinyal `attention > unread > working`, agregasi saat terlipat, toast lintas Team + `Open in <Team>`, popover Activity (`Stop`/`Open` tanpa pindah Team; pra-39 vs pasca-39.1a). |
| `35.6`–`35.6f` | Vitest + API: modal Team/Bot, `POST /bot-teams/draft` (tool tak terpasang dibuang + warning, folder terproteksi ditolak, `full_access` diturunkan ke `auto`, 0 tulis DB sebelum Simpan), `propose_bot_config` tanpa klik Approve = 0 perubahan, upload avatar (tolak SVG, berkas palsu, audio di MP4/WebM, durasi > 5 dtk, > 2 MB; wajib poster). |
| `35.7`–`35.8c` | Vitest + API: Settings Team & Tab Bot (penanda Inherited/Overridden + Reset), templat salin sekali + jadwal mulai `paused`, `propose_bot` 0 bot dibuat tanpa klik Create; tempelan `35.5b`/`35.6b`/`35.6c`/`35.7b` (Undo memori, mati otomatis 10 gagal upkeep, allowlist *Who can ask*). |

---

### 18.13 Keputusan terbuka untuk pemilik sebelum `35.1 🔒` dimulai

| # | Topik | Pilihan & Rekomendasi |
|---|---|---|
| **O-35-1** | **Struktur `AppSidebar` (`35.5`) vs `mockup-tim-bot.html` Layar 1** | `app-sidebar.tsx` saat ini memiliki nav atas (`New chat`, `Search`, `Inbox`, `Knowledge`, `Tasks`), accordion `Bots` + `Recents`, lebar bawaan `245 px` (tarik `190–360 px`, rail `56 px`). Layar 1 mockup menampilkan sidebar penuh daftar Team (`300 px`, rail `64 px`) tanpa nav atas dan `Recents`. **Rekomendasi:** pertahankan nav atas dan `Recents` (terfilter menurut Team aktif sesuai TB-6), ganti accordion `Bots` menjadi daftar Team ter-pin + accordion bot, serta pertahankan lebar bawaan `245 px` (tarik `190–360 px`; rail boleh `56 px` atau `64 px`). |
| **O-35-2** | **Penempatan skema tabel `bot_items` (`35.5b`)** | **(a) Rekomendasi:** buat tabel `bot_items` + `bot_item_queue` di migrasi terpisah saat `35.5b` dibuka (hanya kolom konfigurasi ringan `bots.stale_after_hours` yang ikut di `35.1`), agar `35.1` tidak menyimpan tabel mati sebelum suplemen mockup `35.5b` disetujui. **(b)** Masukkan tabel `bot_items` sejak migrasi `35.1`. |
| **O-35-3** | **Pengolahan foto bergerak TB-15 tanpa `ffmpeg` di backend (`35.6f`)** | **(a) Rekomendasi:** validasi ketat header/container murni Python (magic bytes, durasi ≤ 5 dtk, ≤ 512×512, ≤ 2 MB, **tolak berkas yang punya track audio**) + ekstraksi poster frame pertama di renderer canvas — tanpa menambah binari `ffmpeg` ke installer. **(b)** Bundel alat media/transcode agar berkas bersuara/terlalu besar bisa dipangkas & dibisukan otomatis (menambah ukuran installer). |
| **O-35-4** | **Suplemen mockup untuk tempelan audit (`35.5b`, `35.6b`, `35.6c`, `35.7b`)** | **(a) Rekomendasi:** mulai backend `35.1`–`35.4` dan UI inti (`35.4b`–`35.6f`, `35.7` dasar, `35.8b`, `35.8c`) memakai 7 layar `mockup-tim-bot.html` sekarang, lalu buat 1 suplemen mockup HTML untuk 4 tempelan audit sebelum UI `35.5b`/`35.6b` dikerjakan. **(b)** Tahan seluruh Fase 35 hingga suplemen mockup selesai dulu. |
| **O-35-5** | **Nama tampilan Tim bawaan (`id='umum'`) sebelum i18n `36.0b`** | **(a) Rekomendasi:** kunci `id='umum'` (stabil di DB & kunci `localStorage`), nama tampilan awal `"General"` mengikuti bahasa UI English saat ini (selaras `mockup-tim-bot.html`, dan nanti ikut kamus `"Umum"` di i18n `36.0b`; tetap dapat diubah namanya oleh pemilik, tidak dapat dihapus). **(b)** Langsung tampil `"Umum"` di UI English. |
| **O-35-6** | **Lingkup memori chat biasa (`bot_id IS NULL`) di Tim `"Umum"`** | **(a) Rekomendasi:** chat biasa (`bot_id IS NULL`) membaca memori global Works + catatan Tim `"Umum"` saja (tidak membaca catatan Tim lain maupun MEMORY bot khusus), menjaga 100% kompatibilitas pengguna lama sambil menegakkan isolasi TB-3. **(b)** Chat biasa hanya membaca memori global tanpa catatan Tim `"Umum"`. |

**Keputusan final pemilik (2026-12-20, seluruhnya = Rekomendasi A):**
- **O-35-1:** Pertahankan nav atas (`New chat`, `Search`, `Inbox`, `Knowledge`, `Tasks`) dan `Recents` terfilter per Team, ganti accordion `Bots` dengan daftar Team ter-pin + accordion bot, lebar bawaan `245 px` (tarik `190–360 px`).
- **O-35-2:** Tabel `bot_items` + `bot_item_queue` dibuat di migrasi terpisah saat `35.5b` dibuka (hanya `bots.stale_after_hours` yang masuk migrasi `35.1`).
- **O-35-3:** Validasi foto profil bergerak TB-15 memakai parser biner murni Python (tolak berkas bersuara/terlalu besar) + poster frame pertama dari canvas renderer, tanpa menambah `ffmpeg`.
- **O-35-4:** Mulai backend `35.1`–`35.4` dan UI inti memakai 7 layar `mockup-tim-bot.html` sekarang; buat 1 suplemen mockup HTML sebelum UI `35.5b`/`35.6b`/`35.6c`/`35.7b`.
- **O-35-5:** `id='umum'`, nama tampilan awal `"General"` mengikuti UI Inggris saat ini (hingga i18n `36.0b`).
- **O-35-6:** Chat biasa (`bot_id IS NULL`) membaca memori global Works + catatan Tim `"Umum"` saja.
