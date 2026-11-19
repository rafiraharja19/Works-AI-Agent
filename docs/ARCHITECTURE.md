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
