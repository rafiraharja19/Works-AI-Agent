# Kebijakan katalog terkurasi (Fase 19)

Aturan isi katalog skill, server MCP, dan plugin pihak ketiga yang bisa dipasang pemilik lewat Knowledge > Catalog > Recommended. Disetujui pemilik 2026-10-29. Urutan kerja dan status ada di [PLAN.md](../PLAN.md) §7.5; bila berbeda, dokumen ini menang untuk **aturan isi katalog**, PLAN menang untuk urutan dan status.

## 1. Prinsip
* **Terkurasi, bukan dibundel.** Daftar ada di `services/agent/catalog/curated.json` *(baru, 19.1)* dan ikut installer yang ditandatangani. Isi item (kode skill, paket MCP) **tidak** ikut installer; diambil saat pemilik menekan Install.
* **Pin ke isi, bukan ke nama.** Setiap item menyebut `commit_sha` 40 karakter dan `tree_hash`. Ambil dari SHA itu; hash tidak cocok = `curated_hash_mismatch`, tidak ada yang diantre.
* **Tidak ada jalan pintas persetujuan.** Install hanya memasukkan item ke antrean yang sudah ada (`catalog_items` berstatus `queued`, lalu Approve oleh pemilik). Server MCP tetap `pending` sampai disetujui, plugin lewat kartu proposal plugin. Agent tidak punya tool untuk memasang atau menyetujui.
* **Pembaruan hanya lewat pemilik.** Manifes baru datang bersama rilis aplikasi; tombol "Check for updates" membandingkan upstream dengan pin. Hash baru menjadi baris baru berstatus `new`; persetujuan lama tidak berlaku untuk isi lain.
* **Katalog bukan daftar kepercayaan.** `static_scan` tetap dijalankan pada skill; hasilnya (risiko `low`/`medium`/`high`) ditampilkan sebelum Approve. Item berisiko `high` tidak masuk katalog.

## 2. Lisensi
| Lisensi | Boleh di katalog? |
|---|---|
| MIT, Apache-2.0, BSD, ISC | Ya, dengan atribusi (lisensi asli di `THIRD_PARTY_NOTICES.md` dan catatan di [PROVENANCE.md](../PROVENANCE.md) bila ada fork) |
| CC0 / domain publik | Ya |
| Proprietary / "source-available" (mis. skill `docx`, `pdf`, `pptx`, `xlsx` milik Anthropic) | **Tidak.** Pakai padanan berlisensi MIT dari Hermes |
| Tidak disebut atau tidak jelas | **Tidak** sampai pemilik memutuskan (titik BERHENTI) |

Katalog tidak menyalin isi item ke repo, kecuali fork Windows di `catalog/forks/<nama>` *(baru)* yang wajib membawa lisensi asli dan catatan perubahan.

## 3. Isi satu item `curated.json`
`id`, `kind` (`skill`, `mcp`, `plugin`), `repo`, `path`, `commit_sha`, `tree_hash`, `license`, `tier` (1, 2, 3), `windows` (`ok`, `needs_bins`, `unsupported`) beserta catatan, `requires` (`bins`, `env`, `os`), `install_hints` (winget/scoop), `api_hosts`, `suggested_profiles` (id peran subagen, hanya petunjuk, tidak memengaruhi hash). Item MCP juga boleh memuat `read_tools` (nama tool baca-saja yang ditinjau; ikut dalam hash definisi dan menggantikan kepercayaan pada anotasi server, lihat tools-and-permissions). Item MCP menambah `transport` (`stdio` atau `http`), `command` dan `args` dengan **versi persis** (tanpa `latest` atau rentang) atau `url` dan `auth`. Loader menolak id ganda, versi mengambang, dan SHA bukan 40 karakter heksadesimal.

Risiko minimum: server MCP `stdio` = `medium` (menjalankan kode lokal). Server `http` dengan OAuth = `medium`. Skill mengikuti `static_scan`.

**Hash item MCP (19.2).** Item `mcp` tidak punya folder untuk dihitung. `tree_hash`-nya adalah SHA-256 atas definisi kanonik server (jenis, transport, perintah, argumen, url, auth, nama env, host API) dan loader menolak manifes bila hash tidak sama dengan definisinya, sehingga perintah atau versi tidak bisa berubah tanpa hash ikut berubah. Id item MCP juga id server (maks 32 karakter). `auth` hanya `none` atau `oauth`; `http` wajib `https` (http hanya untuk localhost). `scripts/manual/curate_item.py --mcp` mengisi hash itu.

**Plugin (19.2).** `tree_hash` item plugin adalah hash isi paket yang dihitung `plugin_store.inspect_plugin`. Persetujuannya hanya di Plugins & skills.

## 4. Tier dan isi awal
Tier 1 = kemampuan Hermes Agent dan OpenClaw (keduanya MIT); Tier 2 = repo lain yang kuat; Tier 3 = nanti, per permintaan. Hanya item yang jalan di Windows (atau punya petunjuk instalasi Windows) yang masuk.

### 4.1 Skill
* **Tier 1, Hermes:** docx, pdf, powerpoint, xlsx, arxiv, grounded-citations, llm-wiki, youtube-content, blocked-page-recovery, meeting-action-items, document-to-action-items, weekly-review-planning, email-inbox-triage (butuh Google MCP), obsidian, notion, github, systematic-debugging, test-driven-development, requesting-code-review, codebase-inspection, architecture-diagram, humanizer. Opsional: duckduckgo-search, searxng-search, rss-feeds.
* **Tier 1, OpenClaw:** weather, summarize, blogwatcher, goplaces, github, gh-issues, notion, obsidian, trello, xurl, nano-pdf, diagram-maker, visualize, healthcheck, skill-creator, openhue, spotify-player, 1password (sensitif: aksi selalu kartu).
* **Tier 2:** dari `anthropics/skills` (Apache-2.0): skill-creator, mcp-builder, doc-coauthoring, webapp-testing, theme-factory, canvas-design, algorithmic-art; dari `obra/superpowers` (MIT): brainstorming, writing-plans, writing-skills; dari `ComposioHQ/awesome-claude-skills` (Apache-2.0): file-organizer, invoice-organizer, content-research-writer, meeting-insights-analyzer; dari `huggingface/skills` (Apache-2.0): huggingface-papers.
* **Tier 3:** `addyosmani/agent-skills`, `mattpocock/skills`, `vercel-labs/agent-skills`, `instructa/agent-skills`, `InternScience/Awesome-Scientific-Skills`. `sickn33/antigravity-awesome-skills` (±2.872 skill, mutu bervariasi) hanya lewat impor manual, tidak masuk daftar terkurasi.

### 4.2 Server MCP
* **Referensi resmi:** Fetch, Git, Time, Memory, Sequential Thinking, Filesystem. Server **Everything** dipakai sebagai fixture uji klien MCP, bukan item katalog.
* **Google:** `workspace-mcp` (taylorwilsdon/google_workspace_mcp, MIT; Gmail, Calendar, Drive, Docs, Sheets, Tasks) dengan klien OAuth milik pemilik. Dikerjakan di 19.7 setelah ADR 19.6.
* **Produktivitas:** GitHub (resmi), Notion (remote, OAuth), Todoist, Context7.
* **Pencarian dan media:** Brave atau Exa, YouTube transcript.
* **Rumah:** Home Assistant (server MCP bawaan, HTTP lokal).

### 4.3 Plugin
Plugin bawaan `plugins/playwright` tetap. Plugin pihak ketiga masuk katalog bila formatnya subset yang didukung Works (`plugin.json`, `skills/`, `.mcp.json`, `commands/`, `hooks/`); nama maksimal 15 karakter.

### 4.4 Tidak masuk katalog
* Skill khusus macOS: apple-notes, apple-reminders, bear-notes, things-mac, peekaboo, imsg. Bisa dijadikan acuan untuk padanan Windows.
* tmux, himalaya (IMAP), Discord.
* Skill `docx`, `pdf`, `pptx`, `xlsx` milik Anthropic (lisensi proprietary).
* Windows-MCP dan Desktop Commander (menunggu ADR computer use, Fase 17).
* Transport SSE, STT lokal, `marketplace.json`.

### 4.5 Repo yang hanya bahan bacaan atau indeks
Bahan bacaan, tanpa isi untuk dipasang: `e2b-dev/awesome-ai-agents`, `Picrew/awesome-agent-harness`, `microsoft/ai-agents-for-beginners`, `Shubhamsaboo/awesome-llm-apps`, `punkpeye/awesome-mcp-clients`, `punkpeye/awesome-mcp-devtools`, `bh-rat/awesome-mcp-enterprise`. Indeks tautan (dipakai untuk mencari kandidat, bukan dipasang dari daftarnya): `VoltAgent/awesome-agent-skills`, `VoltAgent/awesome-openclaw-skills` (katalognya tidak diaudit), `travisvn/awesome-claude-skills`, `heilcheng/awesome-agent-skills`, `JackyST0/awesome-agent-skills`, `hesreallyhim/awesome-claude-code`, `collabnix/awesome-mcp-lists`, `punkpeye/awesome-mcp-servers`, `modelcontextprotocol/servers`.

## 5. Format yang diterima dan kompatibilitas
* Skill mengikuti agentskills.io (SKILL.md). Gating dari agent lain dibaca di 19.3: OpenClaw `metadata.openclaw.requires.{bins,env,config}` dan `os`; Hermes `platforms`, `required_environment_variables`, `requires_tools`. Skill yang prasyaratnya belum terpenuhi tidak ditawarkan ke model dan Catalog menampilkan alasannya beserta petunjuk instalasi Windows (winget/scoop), bukan petunjuk Homebrew.
* Skrip skill berjalan di sandbox Docker tanpa jaringan kecuali host yang dideklarasikan item yang disetujui. Secret skill hanya lewat 19.4.
* PowerShell dan batch tidak dijalankan di sandbox; `.ps1` hanya lewat `run_shell` dengan kartu.

## 6. Menambah atau mengubah item
1. PR yang mengubah `curated.json` dan, bila perlu, `docs/PROVENANCE.md` dan `THIRD_PARTY_NOTICES.md`; tidak ada pembaruan diam-diam.
2. Isi SHA dan `tree_hash` dari hasil ambil nyata (skrip bantu di 19.1), bukan dari klaim README.
3. Cek lisensi file (bukan hanya repo) dan catat di item.
4. Jalankan `static_scan` pada skill; risiko `high` = ditolak.
5. Tambahkan atau perbarui kasus di [uji-kapabilitas.md](../uji-kapabilitas.md) (area C17) bila perilaku item perlu diuji.
6. Item dengan lisensi tidak jelas atau berisiko tinggi: BERHENTI dan tanya pemilik.

## Isi awal manifes (19.5)
Batch pertama hanya memuat item yang sudah dibaca satu per satu dan dipasang uji: `openclaw-weather` dan `openclaw-skill-creator` (OpenClaw, MIT, SHA `745279f`). Sisa daftar tier di [PLAN.md](../PLAN.md) §7.5 ditambah bertahap dengan `scripts/manual/curate_item.py` setelah `SKILL.md`, prasyarat, dan lisensinya ditinjau; lisensi repo dipakai bila frontmatter kosong. Checkout kurasi memakai `core.autocrlf=false` supaya `tree_hash` sama di semua mesin.

## Fase injeksi (permintaan pemilik 2026-10-30, sebelum 14b)
Mengisi manifes secara bertahap (±10 item per batch, satu PR per batch, jeda untuk dicoba pemilik di Catalog). Setiap item: `SKILL.md` dan berkasnya dibaca, lisensi diperiksa (frontmatter atau lisensi repo), prasyarat dan host dicatat, lalu dipin ke commit dan `tree_hash` lewat `scripts/manual/curate_item.py` dan diuji pasang (hanya antre) pada data sementara.

| Batch | Isi | Status |
|---|---|---|
| 1 | Skill Hermes (MIT, commit `088f657`): `hermes-document-to-action-items`, `hermes-meeting-action-items`, `hermes-weekly-review-planning`, `hermes-systematic-debugging`, `hermes-test-driven-development`, `hermes-requesting-code-review`, `hermes-simplify-code`, `hermes-architecture-diagram`, `hermes-arxiv` (satu-satunya dengan skrip: risiko sedang, host `export.arxiv.org`), `hermes-humanizer` | Selesai |
| 2 | MCP referensi (Fetch, Git, Time, Memory, Sequential Thinking, Filesystem, GitHub, Context7) dengan versi dipin dan `read_tools` yang ditinjau | Berikutnya |
| 3 | Skill OpenClaw Tier 1 yang jalan di Windows, plugin, dan skill Tier 2 | Menyusul |

Sengaja belum masuk: `codebase-inspection` (butuh `pygount`), `obsidian` (butuh vault), `grounded-citations` dan `blocked-page-recovery` (skrip yang bergantung pada folder data Hermes; perlu peninjauan terpisah).

## Daftar yang bisa diperbarui tanpa rilis (20.3a, permintaan pemilik 2026-10-30)
Daftar bawaan (`catalog/curated.json`) ikut installer, sehingga menambah item biasanya butuh rilis. Agar tidak begitu, Works dapat mengambil daftar yang lebih baru dari sumber pembaruan pemilik, **dengan jaminan yang sama**:
* **Bertanda tangan Ed25519** oleh kunci pribadi pemilik (`scripts/manual/sign_manifest.py`; tidak pernah di repo atau di tangan agent). Kunci publik tertanam di `catalog_manifest.PUBLIC_KEYS_B64` (dua slot untuk rotasi). Tanpa kunci terpasang, fitur mati.
* **Lebih baru:** `sequence` harus naik; manifes lama yang sah tidak bisa dipasang ulang (anti-rollback). Nomor bundel installer (`sequence` di `curated.json`, bawaan 0) ikut dibandingkan.
* **Valid seluruhnya:** tiap item lolos pemeriksaan yang sama seperti bundel (SHA 40 hex, `tree_hash`, lisensi yang diizinkan, MCP dengan versi persis, `read_tools`). Satu item salah = seluruh manifes ditolak.
* **Sumber:** `WORKS_UPDATE_FEED` (https), `<sumber>/catalog/manifest.json`, tanpa pengalihan, maks 1 MB. Cache diperiksa ulang tanda tangannya **setiap dimuat**, jadi berkas cache yang diubah tidak berlaku.
* Memasang tetap hanya mengantre, hash isi dicocokkan saat clone, dan pemilik menyetujui. Item yang dicabut dari daftar baru tidak menghapus yang sudah terpasang.

Langkah pemilik (sekali): `keygen`, berikan kunci publik untuk ditempel dan dirilis. Setiap perubahan daftar: `sign` (urutan naik), `verify`, unggah ke R2 (`wrangler r2 object put works-updates/catalog/manifest.json ... --remote`), lalu Refresh list di Catalog > Recommended.
