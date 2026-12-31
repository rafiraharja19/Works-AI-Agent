# Skill (Fase 7)

Format mengikuti [agentskills.io](https://agentskills.io/specification) (diperiksa 2026-10-21), sehingga skill dapat dibagikan dengan Hermes dan Claude Code.

## Penyimpanan
| Hal | Lokasi |
|---|---|
| Skill aktif (sumber kebenaran) | `<data>/skills/<name>/SKILL.md` + `scripts/`, `references/`, `assets/` |
| Antrean persetujuan | `<data>/skills/.staging/<name>/` + tabel `agent_skill_proposals` |
| Arsip versi lama | `<data>/skills/.versions/<name>/<revisi>/` + `agent_skill_versions` |
| Indeks | tabel `agent_skills` (revisi, hash isi, asal, penghitung, `enabled`, `tampered`) |

## Validasi (`skill_format.py`)
`name` 1-64 huruf kecil/angka/`-` (tidak diawali/diakhiri/berurutan `-`) dan sama dengan nama folder; `description` 1-1024; `compatibility` ≤ 500;
`metadata` peta string; `allowed-tools` string dipisah spasi. Tambahan Works: tanpa symlink/junction, ≤ 200 file, ≤ 512 KB per file, ≤ 2 MB total,
nama file aman, dan file teks yang memuat kredensial ditolak. Field tak dikenal tidak menolak skill (peringatan). `Bash`/`Read`/`Write`/... dipetakan ke
tool Works hanya untuk ditampilkan. **`allowed-tools` adalah permintaan, tidak pernah izin.**

**Importer yang toleran (15.9-a).** Skill dari ekosistem lain jarang persis mengikuti spesifikasi, jadi yang aman diperbaiki menjadi PERINGATAN, bukan penolakan:
`name` hilang (diambil dari nama folder, `name_derived`), `description` hilang (baris pertama isi, `description_derived`) atau > 1024 karakter (dipotong,
`description_truncated`), `metadata` bersarang/bool/daftar (diratakan jadi teks JSON, `metadata_flattened`; bukan peta: `metadata_ignored`), YAML rusak (dibaca per
baris `kunci: nilai`, `frontmatter_lenient`), `allowed-tools` berupa daftar atau dipisah koma/berkurung. Yang tetap GALAT: `name` salah bentuk atau beda dari
folder, kredensial sungguhan (contoh seperti `your-api-key-here`, `<token>`, `${TOKEN}`, `os.environ.get(...)` lolos), symlink, batas ukuran/jumlah.
Semua pesan berbahasa Inggris berawalan kode stabil (`kode: pesan`). `disable-model-invocation: true` menyimpan skill tetapi tidak menawarkannya ke model
(`prompt_block`) dan menolak `use_skill` (`model_invocation_disabled`); pemilik tetap bisa melihatnya. Fixture skill nyata: `services/agent/fixtures/skills/`.

## Manifes sidecar dan risiko (15.9-b)
Item katalog (skill, server MCP, plugin) punya satu baris `catalog_items` berisi sumber, commit SHA, lisensi, hash isi, runtime, nama env yang dibaca, host API, dan
**risiko yang diturunkan dari kode** oleh `static_scan.py` (bukan dari klaim README): `high` bila ada `curl | sh`, base64 yang dieksekusi, `eval` dinamis, hapus
rekursif/format, atau jalur kredensial (`.ssh`, `.aws`, `.env`, profil browser), atau bila skrip menjalankan proses DAN memakai jaringan/env berbau rahasia;
`medium` bila ada eksekusi, jaringan, pasang paket, hapus berkas, env berbau rahasia, `allowed-tools` meminta shell, atau file yang tidak bisa dibaca; selain itu `low`
(skill tanpa skrip). Analisis mencakup Python (AST), shell, PowerShell, batch, dan JavaScript; komentar tidak dihitung. Temuan hanya memuat kategori, file, dan baris
(tidak pernah nilai). Ini penilaian untuk manusia yang menyetujui, bukan jaminan: kode yang menyamarkan perilakunya bisa lolos. Isi yang berubah (hash baru) menjadi
baris baru berstatus `new`; persetujuan lama tidak berlaku untuk isi lain.

## Skrip skill di sandbox (15.9-d, `skill_sandbox.py`)
Tool `run_skill_script(name, script, args)` menjalankan satu skrip `scripts/` skill yang sudah disetujui di kontainer Docker pakai-buang (`DockerExecutor`: root read-only,
non-root, tanpa capability, batas memori/proses/waktu). Isi folder skill disalin sementara dan dipasang read-only di `/workspace`; tidak ada folder pengguna, kunci API,
atau variabel lingkungan host. Hanya `.py` (`python -B`), `.sh`/`.bash` (`bash`), `.js`/`.mjs`/`.cjs` (`node`); PowerShell dan batch tidak didukung. `use_skill` menyebut skrip yang bisa
dijalankan di `sandbox_scripts`. Citra hanya dari `executor.ALLOWED_IMAGES` (`python:3.12-slim` untuk Python/Bash, `node:22-slim` untuk Node); citra lain ditolak di `DockerExecutor`
sendiri. **Jaringan mati** kecuali skill punya item `catalog_items` berstatus `approved` untuk isi yang sama persis (hash) dan item itu mendeklarasikan host API: hanya host itu
yang terjangkau lewat proxy allowlist; isi yang berubah tidak mewarisi persetujuan. Item boleh memilih citra (`catalog.set_image`). Skill `disable-model-invocation` dan skill yang
berubah di luar persetujuan ditolak. Keluaran ditandai data tidak tepercaya dan setiap panggilan masuk audit (tanpa argumen). Tanpa Docker: `sandbox_unavailable` dengan petunjuk.
Skrip yang butuh berkas pengguna tetap lewat `run_shell` (kartu persetujuan). Rahasia per skill (19.4): lihat bagian di bawah.

## Katalog, impor massal, dan `find_skill` (15.9-e)
* **Impor repo** (`catalog_import.py`, `POST /api/catalog/import`): clone dangkal `https://` (tanpa hook), semua folder ber-`SKILL.md` (maks 50, kedalaman ≤ 5, tanpa folder tersembunyi/`node_modules`) divalidasi
  (importer toleran 15.9-a, pemeriksaan kredensial), skripnya dinilai `static_scan`, lalu masing-masing menjadi baris `catalog_items` berstatus `queued` bersama SALINAN isi yang dinilai
  (`<data>/catalog-cache/<id>`). Yang tidak valid dilewati dengan alasan (`name_invalid`, `credential_found`, ...) dan tidak masuk antrean. Tidak ada yang aktif.
  Kuota sendiri (tanpa penilai Claude): 10 impor per 24 jam, 200 item antre.
* **Layar Knowledge > Catalog (19.5)** punya tiga bagian: **Recommended** (daftar `catalog/curated.json` dengan tier, lisensi, status Windows, prasyarat yang kurang, tombol Install yang hanya mengantre, dan Check for updates yang hanya memberi informasi), **Queued** (impor repo dan antrean tinjauan), dan **Installed**. Install tidak pernah mengaktifkan apa pun.
* **Persetujuan** (layar Knowledge > Catalog): pemilik melihat risiko, ringkasan skrip, host, env, isi `SKILL.md`, dan revisi terpasang yang akan digantikan, lalu **Approve** memasang tepat salinan yang dinilai
  (hash dicocokkan; salinan berubah = ditolak) lewat `stage` + `approve`, dan menandai item `approved`. Hanya item yang disetujui untuk isi yang sama yang bisa membuka jaringan sandbox (15.9-d). Reject menghapus salinan.
  Hanya skill yang bisa dipasang dari katalog untuk saat ini; server MCP dan plugin tetap lewat jalurnya.
* **Katalog terkurasi (19.1, `curated_catalog.py`, `GET /api/catalog/recommended`):** daftar `services/agent/catalog/curated.json` ikut installer dan hanya berisi penunjuk: repo `https://`, `path`, `commit_sha` 40 hex, `tree_hash`,
  lisensi (MIT, Apache-2.0, BSD, ISC, CC0), tier, status Windows, prasyarat. `POST /api/catalog/recommended/{id}/install` mengambil tepat SHA itu (`fetch --depth 1` per SHA; bila host menolak, clone penuh lalu `checkout` SHA itu; HEAD harus sama),
  membuang `.git`, mencocokkan `tree_hash` (`curated_hash_mismatch` = tidak ada yang diantre), lalu memakai gerbang yang sama dengan impor repo (`queue_skill_folders`: validasi, `static_scan`, salinan yang dinilai, status `queued`).
  Satu item yang salah menolak seluruh manifes; `latest`, rentang versi, cabang/tag, dan lisensi di luar daftar ditolak. Kebijakan: `docs/design/katalog-kurasi.md`.
  **Server MCP dan plugin (19.2):** item `mcp` tidak punya folder; `tree_hash`-nya adalah hash definisi server (perintah, argumen, url, auth, nama env, host) dan manifes ditolak bila hash tidak sama dengan definisinya. Install mencatat baris `mcp` berstatus `queued` (risiko `medium`, tanpa jaringan) dan menyimpan definisi sebagai `mcp.json` di salinan yang dinilai; **Approve** di Catalog mendaftarkan server (`trust=ask`, versi dan perintah dipin) lalu menyetujui dan menyambungkannya seperti `/api/mcp/servers/{id}/approve`. Item `plugin` hanya masuk antrean usulan plugin: kartunya satu-satunya ada di Plugins & skills, dan baris Catalog mengikuti keputusan itu. `POST /api/catalog/recommended/check-updates` hanya melaporkan apakah HEAD upstream berbeda dari SHA yang dipin.
* **`find_skill(query, limit)`**: prompt hanya memuat 40 skill teratas; bila lebih banyak, prompt menyebut jumlah yang tidak tercantum dan model memanggil `find_skill` (kata + kemiripan makna, `skills_store.search`)
  untuk mencari di SEMUA skill yang boleh ditawarkan (bukan `disable-model-invocation`, aktif, tidak berubah). Hanya membaca; tidak memasang apa pun.
* **Prasyarat runtime:** skrip Python/Bash di sandbox memakai citra `python:3.12-slim` dan Node `node:22-slim` (butuh Docker Desktop). Server MCP yang dijalankan lewat `npx` butuh Node.js dan `uvx` butuh `uv` terpasang di komputer (Works tidak membundelnya); keduanya wajib menyebut versi persis.

## Prasyarat skill (19.3, `skill_requirements.py`)
Skill dari Hermes dan OpenClaw menyebut apa yang harus ada di komputer: `metadata.openclaw.requires.{bins, anyBins, env, config}` dan `os`, atau `platforms`, `required_environment_variables`, `prerequisites`, dan `metadata.hermes.requires_tools`. Saat disetujui, prasyarat itu dibaca dari SKILL.md dan disimpan di `agent_skills.requirements` (migrasi 0055; skill lama dibaca dari foldernya). Pemeriksaan (tanpa menjalankan apa pun): program ada di PATH (`shutil.which`), variabel lingkungan terisi, Windows termasuk platform yang didukung, dan tool Works yang disebut ada; nama tool agent lain yang tidak dikenal Works diabaikan. Hasilnya di-cache 5 menit per skill dan isi; `POST /api/skills/recheck` (tombol Recheck) mengosongkannya.
* **Belum terpenuhi = tidak ditawarkan:** skill tidak masuk daftar SKILL TERSEDIA dan tidak muncul di `find_skill`. `use_skill` (juga dengan `file`) menjawab `requirements_unmet` beserta daftar `unmet` (jenis, nama, alasan, petunjuk) dan tidak memuat instruksinya. `GET /api/skills` dan `GET /api/skills/{name}` menampilkan `requirements_status`; pemilik tetap bisa membaca isi skill.
* **Petunjuk Windows:** tabel winget bawaan (`gh`, `git`, `jq`, `ffmpeg`, `node`/`npx`, `python`, `uv`/`uvx`, `rg`, `pandoc`, `yt-dlp`, `op`) atau `install_hints` item katalog; program lain mendapat petunjuk umum (`winget search`). Petunjuk Homebrew dari skill tidak dipakai.
* **Katalog:** `GET /api/catalog/recommended` menyertakan `unmet` per item; server MCP stdio juga membutuhkan peluncurnya (`npx`/`uvx`) di PATH.
* **Skrip PowerShell:** `.ps1` tidak dijalankan di sandbox; hanya lewat `run_shell` dengan kartu persetujuan biasa.
* Prasyarat tidak pernah menambah izin; ia hanya menentukan apakah skill ditawarkan. Subagen belum menyaring (peringatan profil di 19.11).

## Rahasia per skill (19.4, `skill_secrets.py`)
Skrip sebuah skill sering butuh kunci API. Pemilik mengisinya di UI (`PUT /api/skills/{name}/env/{variable}`); nilai dienkripsi di brankas dengan nama `skill_env_<hash(skill:variabel)>` dan tidak pernah dikembalikan, ditulis ke audit, atau dikirim ke model.
* **Hanya nama yang dideklarasikan:** prasyarat `env` di SKILL.md (19.3) dan `env_names` item katalog. Nama lain ditolak. **Kunci Works ditolak:** nama yang menunjuk rahasia aplikasi (`GEMINI_API_KEY`, awalan `WORKS_`, dsb.) dan variabel dasar proses/proxy (`PATH`, `HTTP_PROXY`, ...); nilai tidak boleh berbaris baru atau NUL.
* **Hanya untuk isi yang disetujui:** `run_skill_script` menyuntik nilai (lewat `--env-file` sementara, bukan argv) hanya bila ada item katalog `approved` untuk hash isi skill yang sama persis, aturan yang sama dengan jaringan sandbox. Isi yang berubah menahan semua rahasia sampai disetujui lagi; hasil menyebut `secrets: {injected, withheld}` (nama saja).
* **Disamarkan:** stdout dan stderr melewati `secret_redaction.redact_values` (mentah, URL-encoded, JSON-escaped, base64); audit mencatat nama variabel saja.
* Nilai yang tersimpan dihitung sebagai "terisi" oleh pemeriksaan prasyarat (19.3), dan dicabut saat skill dihapus. Rute `env` tidak ada di akses jarak jauh.

## Alur persetujuan
1. **Masuk antrean:** `POST /api/skills/install` (folder, zip, atau git `https://`), atau agent lewat tool `propose_skill` (maks 3 per tugas). Tidak ada yang langsung aktif.
2. **Tinjau:** respons/antrean memuat laporan validasi, permintaan tool, peringatan, dan untuk pembaruan **diff** terhadap versi aktif.
3. **Setujui/Tolak:** hanya pengguna (`/api/skill-proposals/{name}/approve|reject`). Persetujuan memvalidasi ulang dan mencocokkan hash dengan yang diusulkan.
4. **Pembaruan** menyimpan versi lama; `rollback` mengembalikan isi revisi sebelumnya sebagai revisi baru. Tidak ada pembaruan diam-diam dan tidak ada tarikan otomatis
   dari marketplace (mis. ClawHub).
5. **Sumber:** zip diekstrak aman (zip-slip, symlink, jumlah/ukuran dibatasi); git hanya `https://`, `clone --depth 1`, tanpa hook, `.git` dibuang.

## Pemakaian oleh agent
* Prompt memuat daftar `nama: deskripsi` skill aktif (maks 40; bila lebih, yang paling cocok dengan pesan). Tingkat 1 progressive disclosure.
* `use_skill(name)` memuat isi `SKILL.md` + daftar file; `use_skill(name, file)` memuat satu file pendukung. Sebelum memuat, hash folder dibandingkan dengan hash saat
  disetujui: skill yang berubah di luar alur persetujuan ditandai `tampered` dan ditolak sampai disetujui ulang atau di-rollback.
* `scripts/` hanya berjalan lewat `run_shell` (kartu persetujuan biasa). Skill tidak menambah izin.
* Penghitung: `use_count` (saat dimuat agent), `success_count`/`fail_count` (`report_skill_outcome` atau `/feedback`).

## Skill pilihan (38.1b, `tools_skills.py`)

Pemilik boleh memilih maks 5 skill untuk **satu pesan** (field `skills` di chat, goal, dan bg). Server memuat isinya ke giliran itu (blok `chosen_skills`, header di `agent_context/rules/lean/chosen-skills.md`, isi = JSON yang sama dengan hasil `use_skill`), jadi tidak bergantung pada model memanggil tool. Berlaku di `classic` dan `lean`; lanjutan kartu memakai system instruction yang tersimpan. Mesin CLI: blok yang sama ditaruh di depan pesan giliran.

- **Siapa:** hanya pemilik dari desktop atau web remote. Ditolak untuk email, webhook, jadwal, Telegram, WhatsApp, percakapan yang dimulai orang lain.
- **Side chat:** bisa dipilih seperti di chat utama; diperiksa terhadap percakapan induk (Bot dan pembuka percakapan). Side chat dari chat incognito mengikuti aturan incognito. Composer side chat belum punya menunya.
- **Ditolak sebelum giliran berjalan:** tidak ada/terhapus, nonaktif, `tampered`, prasyarat belum terpenuhi, di luar skill yang boleh dipakai Bot (atau Bot tanpa `use_skill`).
- **`disable-model-invocation`:** pilihan pemilik diizinkan; `use_skill` dari model tetap ditolak.
- **Izin:** tidak bertambah. Mode, kartu, batas Bot, dan izin skrip sama seperti `use_skill`.
- **Dicatat:** nama saja di `messages.context_log.skills` (untuk chip dan ulang jawaban), di side chat pada pesan pemilik di `side_chats.messages`; incognito tidak menyimpan apa pun. Skill goal menunggu di `app_settings` sampai giliran pertama.
- **Ukuran:** isi per skill maks 20.000 karakter, jadi lima skill penuh sekitar 100.000 karakter (~25.000 token) untuk pesan itu.
- **Batas:** giliran `IMAGE_GEN` mengabaikannya (tanpa system prompt); berkas pendukung skill `disable-model-invocation` tidak bisa dibaca model; sesi mesin CLI menyimpan isinya di riwayatnya sendiri.

## Batas yang diketahui
* Aktivasi otomatis setelah lolos validasi (tanpa persetujuan) baru dibuat di Fase 9.
* Pencarian semantik skill belum ada (daftar penuh sampai 40 skill, lalu peringkat kata); embedding skill menyusul bila jumlahnya besar.
* `skills-ref validate` resmi tidak dipakai; validator sendiri meniru aturan spesifikasi.
