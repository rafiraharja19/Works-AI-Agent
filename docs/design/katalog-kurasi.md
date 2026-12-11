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
Plugin bawaan `plugins/playwright` tetap. Plugin pihak ketiga masuk katalog bila formatnya subset yang didukung Works (`plugin.json`, `skills/`, `.mcp.json`, `commands/`, `hooks/`); nama maksimal 32 karakter (dinaikkan dari 15 pada gelombang 3c; id server `<plugin>-<server>` tetap maksimal 32).

### 4.4 Tidak masuk katalog
* Skill khusus macOS: apple-notes, apple-reminders, bear-notes, things-mac, peekaboo, imsg. Bisa dijadikan acuan untuk padanan Windows.
* tmux, himalaya (IMAP), Discord.
* Skill `docx`, `pdf`, `pptx`, `xlsx` milik Anthropic (lisensi proprietary).
* Windows-MCP dan Desktop Commander (menunggu ADR computer use, Fase 17).
* Transport SSE, STT lokal, `marketplace.json`.

### 4.5 Repo yang hanya bahan bacaan atau indeks
Bahan bacaan, tanpa isi untuk dipasang: `e2b-dev/awesome-ai-agents`, `Picrew/awesome-agent-harness`, `microsoft/ai-agents-for-beginners`, `Shubhamsaboo/awesome-llm-apps`, `punkpeye/awesome-mcp-clients`, `punkpeye/awesome-mcp-devtools`, `bh-rat/awesome-mcp-enterprise`. Indeks tautan (dipakai untuk mencari kandidat, bukan dipasang dari daftarnya): `VoltAgent/awesome-agent-skills`, `VoltAgent/awesome-openclaw-skills` (katalognya tidak diaudit), `travisvn/awesome-claude-skills`, `heilcheng/awesome-agent-skills`, `JackyST0/awesome-agent-skills`, `hesreallyhim/awesome-claude-code`, `collabnix/awesome-mcp-lists`, `punkpeye/awesome-mcp-servers`, `modelcontextprotocol/servers`.

## 5. Format yang diterima dan kompatibilitas
* Skill mengikuti agentskills.io (SKILL.md). Gating dari agent lain dibaca di 19.3: OpenClaw `metadata.openclaw.requires.{bins,env,config}` dan `os`; Hermes `platforms`, `required_environment_variables`, `requires_tools`. Skill yang prasyaratnya belum terpenuhi tidak ditawarkan ke model dan Catalog menampilkan alasannya beserta petunjuk instalasi Windows (winget/scoop), bukan petunjuk Homebrew. Connector MCP dinyatakan dengan `requires: {mcp: [id]}` di frontmatter (atau `metadata.openclaw.requires.mcp`, 26c.4): skill yang **hanya** kurang connector tetap ditawarkan dengan tanda `[needs connect: id]`, dan `use_skill` mengarahkan agent memanggil `request_connection`.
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

## Folder manifes pemilik dan persetujuan otomatis (1.9.0)
Item baru tidak lagi menunggu rilis: berkas `*.json` berbentuk sama dengan `curated.json` ditaruh di folder manifes pemilik (bawaan `%USERPROFILE%\Works\catalog`, di luar AppData; dapat diubah di Catalog > Recommended). Folder ini adalah **batas kepercayaan**: hanya pemilik (dan sesi pengembangan yang diizinkannya) yang menulisnya; jalurnya dilindungi dari tool tulis agent walau induknya diizinkan (`permissions.protected_paths`).

* **Per berkas, bukan semua-atau-tidak:** berkas atau item yang salah dilewati dan ditampilkan; id yang bentrok dengan item bawaan atau item lain ditolak. Item folder ditandai "From your folder".
* **Sinkronisasi hanya dari klik "Sync now"** (`POST /api/catalog/sync`, tugas latar, maks 25 item per putaran). Tidak ada loop latar dan agent tidak punya tool untuk ini.
* **Persetujuan otomatis** adalah sakelar milik pemilik (mati bawaan, konfirmasi sekali). Mati: item yang lolos verifikasi hanya diantre ("Verified, waiting for you"). Menyala: item yang lolos SEMUA gerbang disetujui lewat jalur yang sama dengan persetujuan pemilik, dengan pelaku audit `system`, ditandai `auto_approved`, dan server MCP **terdaftar tetapi tidak disambungkan**; tool tetap meminta kartu (`trust=ask`) kecuali `read_tools` yang ditinjau dan server ditandai `read` oleh pemilik.
* **Gerbang** (`catalog_verify.py`; satu gagal = tetap antre manual): G1 sumber `github.com` dipin ke SHA penuh; G2 lisensi dalam daftar; G3 hash isi cocok (di `curated_catalog.install`); G4 risiko skrip skill paling tinggi `medium` tanpa `secret_env`; G5 tanpa teks pengarah (`injection_scan`) di SKILL.md; G6 tanpa rahasia tertanam; G7 tanpa tautan simbolik; G8 MCP: `npx`/`uvx` dipin persis, paket ada di registri, rilis berumur >= 14 hari, tanpa skrip `preinstall/install/postinstall`, PyPI hanya wheel, nama env tidak menunjuk rahasia Works, server jarak jauh https; G9 plugin tanpa hooks, server MCP di dalamnya lolos G8, skill di dalamnya lolos G5-G7; G10 tidak menimpa skill/server/plugin milik pemilik dengan isi berbeda.
* **Cadangan dan pencabutan:** salinan DB dibuat sebelum persetujuan otomatis (3 terakhir disimpan); gagal membuatnya = sinkronisasi dibatalkan. "Revoke auto-approved" melepas hanya item bertanda otomatis yang isinya masih sama; yang sudah Anda ubah atau setujui sendiri tidak disentuh.
* **Nama sama dari sumber lain (1.9.3):** identitas di registri aktif tetap nama, jadi skill yang namanya sudah dipakai sumber lain dipasang dengan awalan pemilik repo (`anthropics-skill-creator`), dan skill di dalam plugin dengan awalan nama plugin (`notes-note-taker`). Nama di `SKILL.md` salinan terpasang diganti; sumber, commit, dan hash sumber tetap tercatat (`origin`, `catalog_items.tree_hash`), hash salinan terpasang di `installed_hash`. Manifes boleh memilih nama sendiri dengan `install_as` (hanya skill). Skill dari sumber yang sama diperbarui di tempat, bukan diberi awalan; skill yang sudah ada tidak pernah ditimpa sumber lain. Bila nama awalan pun terpakai, item dibatalkan (plugin) atau tidak bisa disetujui (skill). Server MCP tidak diberi alias: id manifes adalah id server.
* **Alat:** `scripts/manual/verify_manifest.py` menjalankan gerbang pra-unduh atas sebuah berkas sebelum ditaruh di folder.

## Fase injeksi (permintaan pemilik 2026-10-30, sebelum 14b)
Mengisi manifes secara bertahap (±10 item per batch, satu PR per batch, jeda untuk dicoba pemilik di Catalog). Setiap item: `SKILL.md` dan berkasnya dibaca, lisensi diperiksa (frontmatter atau lisensi repo), prasyarat dan host dicatat, lalu dipin ke commit dan `tree_hash` lewat `scripts/manual/curate_item.py` dan diuji pasang (hanya antre) pada data sementara.

| Batch | Isi | Status |
|---|---|---|
| 1 | Skill Hermes (MIT, commit `088f657`): `hermes-document-to-action-items`, `hermes-meeting-action-items`, `hermes-weekly-review-planning`, `hermes-systematic-debugging`, `hermes-test-driven-development`, `hermes-requesting-code-review`, `hermes-simplify-code`, `hermes-architecture-diagram`, `hermes-arxiv` (satu-satunya dengan skrip: risiko sedang, host `export.arxiv.org`), `hermes-humanizer` | Selesai |
| 2 | MCP referensi dengan versi dipin dan `read_tools` yang ditinjau: `ref-time` (`mcp-server-time==2026.10.28`, MIT), `ref-sequential` (`server-sequential-thinking@2.0.0`), `ref-memory` (`server-memory@2.0.1`), `ref-git` (`mcp-server-git==2026.10.28`, MIT), `ref-fetch` (`mcp-server-fetch==2026.10.28`, MIT), `ref-context7` (`@upstash/context7-mcp@4.4.4`, MIT, mengirim teks pencarian ke context7.com). Daftar tool dibaca dari kode paket yang dipin | Selesai |
| 3 | Skill OpenClaw Tier 1 yang jalan di Windows, plugin, dan skill Tier 2 | Berjalan: 3a/d (wave3a, 7 skill) ☑; 3c (wave3c, 3 skill berisiko tinggi, hanya persetujuan manual) ☑; 3d (wave3d, 28 skill `gws-*` dari googleworkspace/cli, Apache-2.0, lolos semua gerbang) ☑; 3e (wave3e, server MCP `excel-files` = excel-mcp-server 2.1.1, MIT, semua tool selalu kartu) ☑; 3f (wave3f, plugin `claude-md-management` dan `claude-code-setup`, tanpa hooks/MCP) ☑; sisanya menyusul |

**Pengecualian risiko tinggi (3c, keputusan pemilik 2026-10-30).** Aturan §1 "item berisiko `high` tidak masuk katalog" dikecualikan untuk tiga skill yang skripnya memasang paket atau menjalankan program luar: `anthropic-web-artifacts-builder` (Apache-2.0; skrip bash memasang pnpm/vite/parcel dan menghapus `dist`), `hermes-pdf` dan `hermes-microsoft-office` (MIT, Nous Research; skrip Python memanggil `soffice`/`pdftoppm` dan petunjuk `pip install`). Syaratnya: (1) gerbang G4 tidak dilonggarkan, jadi ketiganya **tidak pernah disetujui otomatis** (dijaga `test_a_high_risk_script_is_never_auto_approved_but_the_owner_can_approve_it_manually`); (2) pemilik menyetujui sendiri di Catalog setelah melihat risiko `high`; (3) skrip tidak berjalan di sandbox `run_skill_script` (tanpa paket Python/Node dan jaringan mati), hanya lewat `run_shell` dengan kartu. Skill dokumen Anthropic `docx`, `pdf`, `pptx`, `xlsx` tetap dikecualikan (source-available); padanan terbuka adalah dua skill Hermes tadi.

Sengaja belum masuk: `codebase-inspection` (butuh `pygount`), `obsidian` (butuh vault), `grounded-citations` dan `blocked-page-recovery` (skrip yang bergantung pada folder data Hermes; perlu peninjauan terpisah).

**Kebijakan batch 2.** Tool otomatis (tanpa kartu) hanya untuk yang murni komputasi atau membaca data milik server itu sendiri: `ref-time` (semua), `ref-sequential` (semua), `ref-memory` (`read_graph`, `search_nodes`, `open_nodes`), `ref-context7` (`resolve-library-id`, `query-docs`). `ref-git` dan `ref-fetch` **selalu kartu**: git bisa membaca repositori mana pun di komputer (melewati folder izin Works) dan fetch bisa menjangkau alamat mana pun termasuk jaringan lokal. **Filesystem tidak dimasukkan**: tool berkas Works sudah punya folder izin, kartu, dan checkpoint, sedangkan server filesystem MCP berjalan dengan hak penuh pengguna. **GitHub** ditunda (server resminya memakai token pribadi atau binary Go, belum didukung auth katalog selain OAuth).

**Lisensi paket npm `@modelcontextprotocol/*`.** Repo `modelcontextprotocol/servers` berada dalam transisi MIT ke Apache-2.0 (kontribusi baru Apache-2.0, yang lama tetap MIT); kedua lisensi diizinkan kebijakan ini, jadi `ref-sequential` dan `ref-memory` dicatat Apache-2.0 (yang lebih ketat). Metadata npm hanya berbunyi "SEE LICENSE IN LICENSE" tanpa berkas LICENSE di paket: bila pemilik ingin kepastian lebih, tinjau dan putuskan sebelum memasang.

## Daftar yang bisa diperbarui tanpa rilis (20.3a, permintaan pemilik 2026-10-30)
Daftar bawaan (`catalog/curated.json`) ikut installer, sehingga menambah item biasanya butuh rilis. Agar tidak begitu, Works dapat mengambil daftar yang lebih baru dari sumber pembaruan pemilik, **dengan jaminan yang sama**:
* **Bertanda tangan Ed25519** oleh kunci pribadi pemilik (`scripts/manual/sign_manifest.py`; tidak pernah di repo atau di tangan agent). Kunci publik tertanam di `catalog_manifest.PUBLIC_KEYS_B64` (dua slot untuk rotasi). Tanpa kunci terpasang, fitur mati.
* **Lebih baru:** `sequence` harus naik; manifes lama yang sah tidak bisa dipasang ulang (anti-rollback). Nomor bundel installer (`sequence` di `curated.json`, bawaan 0) ikut dibandingkan.
* **Valid seluruhnya:** tiap item lolos pemeriksaan yang sama seperti bundel (SHA 40 hex, `tree_hash`, lisensi yang diizinkan, MCP dengan versi persis, `read_tools`). Satu item salah = seluruh manifes ditolak.
* **Sumber:** `WORKS_UPDATE_FEED` (https), `<sumber>/catalog/manifest.json`, tanpa pengalihan, maks 1 MB. Cache diperiksa ulang tanda tangannya **setiap dimuat**, jadi berkas cache yang diubah tidak berlaku.
* Memasang tetap hanya mengantre, hash isi dicocokkan saat clone, dan pemilik menyetujui. Item yang dicabut dari daftar baru tidak menghapus yang sudah terpasang.

Langkah pemilik (sekali, SELESAI untuk 10.8: kunci dibuat dan kunci publik terpasang; lihat [status/p10-8-katalog-bertanda.md](../status/p10-8-katalog-bertanda.md)): Setiap perubahan daftar: `sign` (urutan naik), `verify`, unggah ke R2 (`wrangler r2 object put works-updates/catalog/manifest.json ... --remote`), lalu Refresh list di Catalog > Recommended.
