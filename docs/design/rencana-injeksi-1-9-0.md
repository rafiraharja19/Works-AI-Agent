> Salinan arsip rencana yang disetujui pemilik (disalin dari folder rencana Claude pada 2026-10-30). Status terkini: lihat docs/checkpoint-2026-10-30-gelombang-3.md.

# Rilis 1.9.0: (1) injeksi katalog besar dengan verifikasi mesin dan auto-setujui, (2) Learning suggestions otomatis tanpa batas

Ringkas: satu rilis fitur (1.9.0; 14b bergeser ke 1.10.0) berisi dua pekerjaan. **Bagian 1** (A-F di bawah) = injeksi katalog. **Bagian 2** (G, di akhir) = perubahan kecil permintaan pemilik: Learning suggestions tanpa batas, menyala otomatis, belajar dari menang, gagal, dan kebiasaan. Urutan kerja: Bagian 2 dulu (kecil, tanpa migrasi), lalu Bagian 1.

# Bagian 1: Fase injeksi 2: katalog besar, verifikasi mesin, auto-setujui, tanpa rilis per batch

## Context
Pemilik (2026-10-30) ingin berhenti merilis patch tiap kali katalog bertambah. Keputusan: **satu rilis fitur sekarang, lalu setiap batch tanpa rilis**; item yang **lolos verifikasi mesin disetujui otomatis** (cakupan: semua jenis: skill, MCP, plugin); penambahan manual pemilik tetap lewat kartu/Catalog seperti biasa. Dasar yang sudah ada (1.8.2): manifes terkurasi `catalog/curated.json` (pin commit + `tree_hash`, lisensi MIT/Apache/BSD/ISC/CC0), `read_tools` MCP yang ditinjau, install cepat (sparse), antrean git sendiri, tanpa batas impor harian.

**Kendala yang menentukan desain:** (1) manifes hanya dibaca dari installer, jadi item baru butuh rilis; (2) menulis langsung ke SQLite ditolak: sandbox Claude memvirtualisasi `%APPDATA%` (WAL/SHM terpisah, risiko DB rusak, melewati cadangan/hash); (3) karena virtualisasi itu, berkas yang saya tulis di `%APPDATA%\Works` **tidak terlihat aplikasi**, jadi folder manifes harus di luar AppData.

## A. Hasil sortir berdasarkan kegunaan (sumber: repo yang pernah dikirim, disurvei ulang 2026-10-30)
Penanda: **A** = tanpa kunci/akun, bisa auto · **K** = butuh kunci/akun pemilik (sign-in tetap oleh pemilik) · **M** = hanya manual (risiko atau lisensi). Lisensi harus MIT/Apache-2.0/BSD/ISC/CC0.

1. **Pengembangan perangkat lunak (nilai tertinggi untuk pemilik)**
   - Skill A: obra/superpowers (MIT, 15: brainstorming, writing-plans, executing-plans, verification-before-completion, receiving/requesting-code-review, finishing-a-development-branch, dispatching-parallel-agents, subagent-driven-development, using-git-worktrees, writing-skills); addyosmani/agent-skills (MIT, 23: spec-driven-development, planning-and-task-breakdown, code-review-and-quality, security-and-hardening, debugging-and-error-recovery, git-workflow, ci-cd, performance, documentation-and-adrs, dst.); mattpocock/skills (MIT: engineering/ tdd, diagnosing-bugs, code-review, improve-codebase-architecture, to-spec, triage, retro; productivity/ grill-me, handoff, writing-for-agents); Hermes: spike, github, dogfood, codebase-inspection (pygount), simplify-code ✓.
   - MCP: GitHub (github-mcp-server, MIT, K), GitLab (oauth, K), Sentry (oauth, lisensi NOASSERTION → periksa), Semgrep (oauth), Playwright (sudah plugin).
   - Plugin (Apache-2.0, anthropics/claude-plugins-official): code-review, code-simplifier, feature-dev, commit-commands, pr-review-toolkit, security-guidance, mcp-server-dev, plugin-dev, claude-md-management, session-report, skill-creator, frontend-design. **Tidak:** LSP (*-lsp), hookify/ralph-loop (hooks; plugin hooks tidak pernah dijalankan Works).
2. **Riset dan pengetahuan**
   - Skill: arxiv ✓, huggingface-papers (Apache), grounded-citations, youtube-content, blocked-page-recovery (skrip bergantung folder Hermes: tinjau/adaptasi).
   - MCP A (jarak jauh, tanpa auth): deepwiki, microsoft-learn, aws-knowledge, wolfram, context7 (varian jarak jauh); lokal: Brave Search (MIT, K), Exa (MIT, K), YouTube transcript (MIT).
3. **Produktivitas dan manajemen kerja**
   - Skill: Hermes meeting/doc-to-action/weekly ✓, notion, obsidian; OpenClaw github, gh-issues, notion, obsidian, trello, summarize (butuh CLI), healthcheck.
   - MCP K (OAuth jarak jauh, sign-in oleh pemilik): Notion, Todoist (MIT, ai.todoist.net), Linear, Asana, ClickUp, monday, Airtable, Atlassian, Miro, Calendly, Dropbox, Craft, Fireflies.
4. **Dokumen dan kantor**: Hermes pdf, microsoft-office (A, periksa skrip); OpenClaw nano-pdf. **M/ditolak:** Anthropic docx/pdf/pptx/xlsx (proprietary), skill Composio (repo tanpa LICENSE), vercel-labs dan instructa (lisensi tidak dinyatakan).
5. **Kreatif dan desain**: architecture-diagram ✓, humanizer ✓, Anthropic canvas-design/theme-factory/algorithmic-art/web-artifacts-builder (periksa LICENSE.txt per skill), Figma/Canva/Gamma (OAuth, K).
6. **Infra/DevOps (tulis berdampak, K, selalu kartu per aksi)**: Cloudflare, Vercel, Netlify, Railway, Neon, Supabase, Grafana, Datadog, Betterstack, CircleCI, Buildkite.
7. **Data, perjalanan, rumah, lain-lain**: twelve-data, strava, alltrails, trivago, kiwi (A/K); Home Assistant (hass-mcp, stdio, token HA); OpenHue (OpenClaw).
8. **Dikecualikan atau manual saja:** Robinhood (eksekusi trading dilarang aturan keamanan), PayPal/Stripe/Square/Plaid (pembayaran: hanya manual), Filesystem MCP (melewati folder izin Works), skill sosial/posting massal, semua skill macOS (apple-*, bear, things, peekaboo), tmux, himalaya (IMAP), Discord, SSE.
9. **"Tools":** di Works tool = tool MCP + tool buatan (`create_tool`). Tool Python Hermes tidak bisa diimpor (runtime berbeda). Tahap lanjut: analisis celah (daftar tool Hermes vs bawaan Works), lalu `kind: tool` di manifes dengan definisi yang diverifikasi di sandbox (gelombang 3, dirinci terpisah).

## B. Pengecekan otomatis (gerbang; satu gagal = item tetap antre manual)
G0 skema manifes (loader yang ada) · G1 sumber: repo `https://github.com`, SHA 40-hex ada di riwayat repo · G2 lisensi dalam daftar izin (frontmatter, LICENSE repo, atau metadata paket; "SEE LICENSE"/proprietary = gagal) · G3 `tree_hash` dihitung ulang dari hasil unduh = nilai manifes (skill/plugin); `manifest_hash` untuk MCP · G4 `static_scan` (risiko ≤ sedang, tanpa `exec`/`secret_env`, host jaringan hanya yang dideklarasikan) · G5 `injection_scan` pada SKILL.md dan deskripsi = 0 baris · G6 pemindai rahasia (`secret_patterns`) bersih · G7 skill: nama = folder, tanpa symlink, ukuran dalam batas · G8 **MCP:** versi dipin persis; paket npm/PyPI ada, umur rilis ≥ 14 hari, **tanpa skrip `install`/`postinstall` (npx menjalankannya)**, PyPI hanya wheel; nama env tidak melanggar `denied_ref_reason`; `read_tools` berasal dari kode paket yang dipin (daftar kosong = semua kartu); jarak jauh: https, auth none/oauth, endpoint metadata OAuth terjangkau · G9 plugin: `inspect_plugin` bersih, **tanpa hooks**, MCP di dalamnya juga lolos G8 · G10 tabrakan nama: item dengan nama sama tetapi hash beda tidak menimpa (jadi baris `new`, manual) · G11 batas per sinkronisasi (25 item) dan `MAX_QUEUED`.
Pascapersetujuan: skill dapat `load`, MCP terdaftar **tanpa langsung tersambung** (lihat C4), entri audit `source: auto_policy` (aktor sistem).

## C. Rancangan injeksi (rilis fitur sekali, mis. 1.9.0; 14b bergeser ke 1.10.0)
1. **Folder manifes pemilik** (bawaan `%USERPROFILE%\Works\catalog\*.json`, bisa diubah di Settings; di luar AppData agar terlihat aplikasi dan saya): `catalog_feed.py` (baru) memuat dan memvalidasi berkas dengan loader yang sama, digabung dengan `curated.json` (id tabrakan ditolak). `curated_catalog.load()/listing()` menandai sumber `bundled` atau `folder`.
2. **`catalog_verify.py` (baru):** gerbang B sebagai fungsi murni + pemeriksaan jaringan yang dapat disuntik (uji tanpa internet). Menghasilkan laporan per item.
3. **`auto_approve.py` (baru):** `sync()` = muat folder → verifikasi → `curated_catalog.install` (antre) → bila sakelar aktif dan lolos semua gerbang, setujui lewat jalur yang sama (`catalog_import.approve`, `plugin_store.stage/approve`), tandai `auto_approved`; `revoke_all()` mencabut semuanya.
4. **Cegah badai proses:** `_approve_mcp` kini langsung `manager.connect` (menjalankan uvx/npx). Untuk jalur auto: daftarkan `approved` tetapi **tidak tersambung otomatis** (sambung saat dipakai/diaktifkan di Catalog), agar puluhan server tidak berjalan saat start dan tidak membanjiri 40-tool limit.
5. **Migrasi 0057:** `catalog_items.auto_approved INTEGER DEFAULT 0`, `catalog_items.verification TEXT` (ringkasan gerbang).
6. **Rute desktop baru (bukan di allowlist remote; inventaris rute + docs diperbarui):** `GET/PUT /api/catalog/auto-approve` (sakelar, folder), `POST /api/catalog/sync`, `POST /api/catalog/revoke-auto`. Agent di dalam Works **tidak** mendapat tool untuk ini; sakelar hanya bisa dinyalakan pemilik di UI (invarian 3 tetap).
7. **UI:** Settings > Plugins & skills: sakelar "Auto-approve verified items" (mati bawaan, konfirmasi satu kali), folder manifes, tombol "Sync now". Catalog: lencana "Auto-approved", tombol "Revoke auto-approved", status per item (lolos/gagal gerbang mana).
8. **Cadangan dan batas:** cadangan DB otomatis sebelum tiap sinkronisasi (pola `pre_migration_backup`); setiap batch dipecah ≤ 25 item; item tools MCP tetap **kartu per panggilan** kecuali `read_tools` yang ditinjau dan server ditandai tepercaya (tidak otomatis).
9. **Tooling untuk saya:** `scripts/manual/verify_manifest.py` (dry-run semua gerbang pada berkas manifes, laporan tabel) dan `curate_item.py` yang diperluas (skill/MCP/plugin → entri manifes lengkap dengan `read_tools` dari sumber).

## D. Gelombang (setelah fitur ada)
- **Gelombang 1 (±40 item, tanpa kunci):** skill superpowers + addyosmani + mattpocock terpilih + Hermes sisanya; MCP jarak jauh tanpa auth (deepwiki, microsoft-learn, aws-knowledge, wolfram, context7 jarak jauh).
- **Gelombang 2:** MCP OAuth/kunci (Notion, Todoist, Linear, GitHub, Brave, Exa, Sentry, ...), sign-in oleh pemilik; plugin resmi Anthropic terpilih.
- **Gelombang 3:** "tools" buatan, analisis celah vs Hermes, dan item yang butuh adaptasi.
Tiap gelombang: dry-run → laporan → saya menulis manifes ke folder → sinkronisasi di data uji → pemilik menyinkronkan di aplikasi nyata.

## E. Verifikasi
- Uji unit per gerbang dengan fixture jahat: teks injeksi di SKILL.md, kunci API tertanam, lisensi proprietary, `npx` tanpa versi, paket dengan `postinstall`, hash berbeda, symlink, nama bentrok, plugin ber-hooks, MCP stdio dengan env terlarang.
- Uji sinkronisasi ujung ke ujung pada **data sementara** (`WORKS_DATA_DIR`), termasuk revoke dan sakelar mati = tidak ada yang disetujui otomatis.
- Dry-run gelombang 1 penuh (waktu, jumlah lolos/gagal, alasan gagal) sebelum satu item pun masuk.
- Kasus uji baru C20 di `docs/uji-kapabilitas.md`; suite backend + UI hijau; tes route inventory/docs.
- Uji live oleh pemilik: sinkronisasi gelombang 1, cek lencana, coba beberapa skill/MCP, "Revoke auto-approved".

## F. Risiko dan hal yang perlu keputusan
- Cakupan "semua yang lolos" (termasuk MCP stdio dan plugin) berarti kode pihak ketiga terpasang tanpa tinjauan manusia; mitigasi: gerbang ketat B, tanpa auto-connect, cadangan, revoke satu klik, sakelar mati bawaan, tool MCP tetap kartu.
- Kepercayaan folder manifes = kepercayaan pada penulisnya (saya). Folder harus hanya dapat ditulis pemilik/sesi ini.
- Nomor rilis: usul fitur ini jadi **1.9.0** dan 14b menjadi 1.10.0 (perlu persetujuan karena menggeser rencana).
- Langkah pertama setelah persetujuan: cabang `injeksi-3-fondasi`, migrasi 0057 + `catalog_feed.py` + `catalog_verify.py` dengan tes, lalu `auto_approve.py` dan UI, sebelum menyentuh data apa pun.

---

# Bagian 2 (G): Learning suggestions tanpa batas, otomatis, belajar dari menang, gagal, dan kebiasaan

## Context
Sekarang (`learning.py`, `learning_quota.py`): mati bawaan; jatah **20 panggilan model per hari** (0 = mati); maksimal **20 saran menunggu** (`MAX_PENDING`); hanya tiga pemicu (koreksi pengguna, galat yang akhirnya pulih, tugas ≥ 5 langkah); semua saran menunggu setuju/tolak; calon skill dua kali menunggu (kartu lalu supervisor). Permintaan pemilik: **tanpa limit, berjalan otomatis, mempelajari pola kerja dan kebiasaan, belajar dari pengalaman berhasil maupun gagal**. Keputusan pemilik: **memori auto-simpan; calon skill tetap lewat supervisor**; cakupan **menang + gagal + kebiasaan**.

## Perubahan (kecil, tanpa migrasi)
1. **Tanpa batas harian** (`learning_quota.py`): nilai khusus `UNLIMITED = -1` (bawaan baru); `try_consume()` tetap mencatat pemakaian ke `learning_usage` (supaya Usage tetap menampilkan angka) tetapi tidak pernah menolak; `0` tetap berarti mati; `set_limit` menerima -1; `status()` menambah `unlimited`. `routers/learning.py` (`SettingsBody.daily_limit` ge=-1) dan `routers/usage.py` menampilkan "No limit".
2. **Menyala otomatis**: `learning.enabled()` bawaan **true** bila belum ada pengaturan (opt-out; `AGENT_LEARNING_REVIEW=off` dan sakelar UI tetap mematikan). Pengecualian privasi yang sudah ada tetap: incognito, side chat, percakapan yang membaca browser harian (`browser_control.is_private`), dan jawaban gagal disimpan.
3. **Tanpa batas antrean**: `MAX_PENDING` tidak lagi memblokir (hanya calon skill yang masih menunggu).
4. **Pemicu baru** di `detect_trigger` (bobot: correction > recovered > failure > success > multi_step): `success` (giliran selesai tanpa galat tool, ≥ 2 langkah tool atau memakai skill), `failure` (galat tool terakhir tidak pulih, atau status giliran gagal), dan hasil skill (`use_skill` dan `report_skill_outcome`) ikut masuk ringkasan agar model melihat skill mana yang membantu atau gagal. Transkrip yang dikirim tetap hanya pesan, jawaban, NAMA tool dan ok/galat (disamarkan, ditandai tidak tepercaya).
5. **Tinjauan kebiasaan berkala** (`learning_habits.py` baru; pola `_curator_loop`/`_proactive_loop` di `main.py`): tiap 30 menit, bila aplikasi idle dan ada ≥ 10 pesan pengguna baru sejak tinjauan terakhir, kirim potongan pesan pengguna terbaru (redaksi rahasia, tanpa incognito/pribadi, tanpa isi tool) ke model `light` untuk menemukan **pola stabil**: preferensi kerja, proyek dan alat yang sering dipakai, gaya jawaban yang disukai, jam kerja. Hasilnya memori `preference`/`fact` (maks 3 per tinjauan, dedup sudah ada). Penanda posisi terakhir di `app_settings` (tanpa migrasi).
6. **Hasil otomatis**: `_store_review` menyimpan memori **langsung** lewat `agent_memory.add(..., source="extraction")` setelah pemeriksaan yang sudah ada (`redact_secrets`, `injection_scan`, dedup), mencatat baris `learning_proposals` berstatus `approved` dengan `result.memory_id` (riwayat untuk UI) dan entri audit. Calon skill tetap diajukan ke antrean supervisor (`skill_requests.create`) tanpa kartu persetujuan tambahan; **persetujuan akhir skill tetap di supervisor** (invarian: tidak ada skill aktif tanpa persetujuan hash).
7. **UI** (`components/settings/learning-card.tsx`, bahasa Inggris, token desain): "Background learning" **on** bawaan, baris "No daily limit" dengan sakelar yang bisa diisi angka, daftar "Learned recently" (memori, sumbernya, tombol **Undo** = hapus memori), jumlah calon skill di supervisor. Tanpa tombol primary baru.
8. **Berkas utama**: `learning.py`, `learning_quota.py`, `learning_habits.py` (baru), `main.py` (loop), `routers/learning.py`, `routers/usage.py`, `learning-card.tsx`, `lib/settings-api.ts`, docs `services/agent/docs/*` (pembelajaran), `docs/PLAN.md`. Tes: `test_learning.py` dan `test_learning_quota.py` diperbarui; tes baru untuk bawaan menyala, tanpa batas, pemicu success/failure, auto-simpan dengan pengaman (injeksi, rahasia, duplikat, incognito/pribadi), tinjauan kebiasaan (ambang 10 pesan, idle, tanpa data pribadi), skill tetap tidak aktif langsung; UI: `learning-card.test.tsx`.

## Risiko Bagian 2
- Biaya token tak terbatas (model `light`, ringkasan kecil): terlihat di Usage; sakelar mati menghentikan semuanya.
- Memori yang salah ikut tersimpan otomatis: mitigasi = Undo di kartu, kurasi memori mingguan yang sudah ada, dedup, dan tidak menyimpan rahasia/injeksi.
- Privasi: hanya potongan pesan yang sudah ada di riwayat, disamarkan, tidak keluar dari Works kecuali ke penyedia model yang Anda pakai.

## Verifikasi Bagian 2
Tes unit di atas; uji ujung ke ujung di data sementara (`WORKS_DATA_DIR`): simulasi giliran menang/gagal/pulih menghasilkan memori otomatis dan baris riwayat; kuota -1 tidak pernah menolak; sakelar mati = tidak ada panggilan; calon skill hanya menjadi permintaan supervisor. Pemilik mengamati kartu "Learned recently" beberapa hari dan memakai Undo.
