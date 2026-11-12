# Checkpoint 2026-10-30: lanjut ke gelombang 3 (pekerjaan dilanjutkan di akun Claude lain)

Dokumen serah-terima. Baca ini dulu, lalu [PLAN.md](PLAN.md) (status fase) dan [design/katalog-kurasi.md](design/katalog-kurasi.md) (kebijakan katalog). Aturan kerja proyek ada di `CLAUDE.md` akar repo. Jangan memakai `docs/history/` sebagai instruksi.

## 1. Posisi sekarang

* Versi terbit: **1.9.4** (`main` = `6fd7470`, tag `v1.9.4`). Pemilik sudah memasang 1.9.4 dan mengonfirmasi **"Semuanya aman"** (Learning otomatis, folder manifes, sinkronisasi, awalan nama, Reset).
* Cabang kerja: mulai dari `main` terbaru; satu pekerjaan per cabang (`gelombang-3-...`, atau `fase-14b-N-slug` untuk 14b). Commit memakai `git -c user.name="RAFI RAHARJA" commit`. Jangan push langsung ke `main`, jangan force push.
* Pemilik mengizinkan commit, push cabang, PR, dan merge (merge commit, bukan squash) tanpa bertanya setelah suite hijau (memori `auto-git-ops`). **Penerbitan ke R2 tetap dilakukan pemilik.**
* Yang diminta pemilik berikutnya: **gelombang 3** (bagian 4 di bawah). Sesudah itu rombakan UI **14b** (rilis **1.10.0**, bagian 5).

### Riwayat rilis sesi ini
| Rilis | PR | Isi |
|---|---|---|
| 1.8.2 | #126-#129 | Katalog cepat (fetch tanpa blob + sparse), antrean git terpisah (`_GIT_POOL`), tanpa batas impor harian (tag `v1.8.2` pada `9079ee1`; #129 ditutup karena konflik) |
| 1.9.0 | #130, #132, #133 | Learning otomatis tanpa batas (#130); fondasi injeksi katalog: folder manifes, verifikasi mesin, persetujuan otomatis, pencabutan, migrasi 0057 (#132). **Terbit dengan UI basi** (build UI terlewat): jangan dipakai |
| 1.9.1 | #135 | UI dibangun ulang + pagar `stage-app.mjs` |
| 1.9.2 | #137 | Plugin yang skill/servernya bentrok nama tidak lagi menggantung di antrean |
| 1.9.3 | #138 | Nama sama dari sumber lain dipasang dengan awalan (pemilik repo, atau nama plugin untuk skill di dalam plugin), `install_as` di manifes, migrasi 0058 |
| 1.9.4 | #139 | Tombol Reset untuk item katalog yang ditolak |

### Fitur yang sudah ada (jangan dibangun ulang)
* **Learning suggestions** (`learning.py`, `learning_habits.py`, `learning_quota.py`, kartu di Settings > Approvals & safety): menyala bawaan, kuota `-1` = tanpa batas, pemicu koreksi/pulih/gagal/menang/multi-langkah, tinjauan kebiasaan tiap 30 menit saat idle (>= 10 pesan baru), memori disimpan otomatis dengan Undo, skill hanya diajukan ke supervisor (tidak pernah aktif sendiri). Dokumen: `services/agent/docs/memory.md`.
* **Folder manifes pemilik** (`catalog_feed.py`; bawaan `%USERPROFILE%\Works\catalog`, env `WORKS_CATALOG_FEED_DIR`): `*.json` berformat `curated.json`, per berkas/item yang salah dilewati dan dilaporkan; folder dilindungi dari tulisan agent (`permissions.protected_paths`).
* **Verifikasi mesin** (`catalog_verify.py`, gerbang G1-G10) dan **persetujuan otomatis** (`auto_approve.py`): hanya lewat klik "Sync now" pemilik (tugas latar, maks 25 item per putaran), sakelar mati bawaan, pelaku audit `system`, server MCP didaftarkan tetapi tidak disambungkan, cadangan DB sebelum menyetujui, `revoke_all` hanya melepas item otomatis yang isinya belum berubah. Rute: `GET/PUT /api/catalog/auto-approve`, `GET/POST /api/catalog/sync`, `POST /api/catalog/revoke-auto` (tidak ada di akses jarak jauh).
* **Awalan nama** (1.9.3): `catalog_import.plan_install_name`, `skills_store.stage_as`, `plugin_store.skill_targets`. Skill pemilik tidak pernah ditimpa; sumber yang sama diperbarui di tempat. Server MCP tidak diberi alias (id manifes = id server).
* UI: kartu "Your manifest folder" di Knowledge > Catalog > Recommended; lencana Auto-approved, From your folder, Installed as; tombol Reset untuk item Rejected.

## 2. Isi katalog saat ini

* Bawaan installer (`services/agent/catalog/curated.json`, 19 item): openclaw-weather, openclaw-skill-creator, google-workspace, 10 skill hermes-*, 6 server `ref-*`.
* Folder manifes pemilik (`C:\Users\user\Works\catalog\*.json`, **83 item**; salinan arsip ada di [manifes-gelombang/](manifes-gelombang/)):
  * `wave1-skills.json`: 37 skill (obra/superpowers 10, addyosmani/agent-skills 17, mattpocock/skills 10; semuanya MIT).
  * `wave1-mcp.json`: 5 server jarak jauh tanpa akun (deepwiki, microsoft-learn, aws-knowledge, twilio-docs, wolfram).
  * `wave2-mcp-oauth.json`: 33 server jarak jauh OAuth atau tanpa auth dari Hermes `optional-mcps` (notion, todoist, linear, asana, clickup, atlassian, airtable, monday, miro, calendly, dropbox, craft, fireflies, sentry, semgrep, gitlab, hugging-face, figma, canva, gamma, grafana, datadog, betterstack, circleci, buildkite, postman, vercel, netlify, cloudflare, railway, neon, strava, alltrails).
  * `wave2-plugins.json`: 8 plugin resmi Anthropic (Apache-2.0): code-review, feature-dev, commit-commands, mcp-server-dev, plugin-dev, skill-creator, frontend-design, agent-sdk-dev.
* Sengaja tidak masuk: Supabase (aturan CLAUDE.md pemilik), pembayaran (PayPal, Stripe, Square, Plaid), Robinhood (eksekusi trading dilarang aturan keamanan), Filesystem MCP (melewati folder izin Works), skill macOS, skill sosial/posting massal, skill Anthropic docx/pdf/pptx/xlsx (proprietary), Composio/vercel-labs/instructa (lisensi tidak dinyatakan), plugin LSP dan plugin ber-hooks (hookify, ralph-loop).
* Plugin yang **gagal** masuk karena batas nama 15 karakter di `plugin_store.NAME_RE`: pr-review-toolkit, security-guidance, claude-md-management, claude-code-setup, code-modernization. `session-report` tidak punya manifes plugin, `code-simplifier` tidak punya komponen yang bisa dipasang. Mengangkat batas 15 karakter itu adalah kandidat pekerjaan gelombang 3.

## 3. Alat bantu penyusunan gelombang (di repo)

`services/agent/scripts/manual/gelombang/` (nama jalur di dalamnya masih menunjuk folder scratchpad sesi lama; **ubah konstanta `SP`/`REPOS` di awal tiap skrip**):
* `wave1.py`: dari klon repo lokal, hitung entri skill, jalankan gerbang isi, laporkan OK/FAIL/SKIP per skill.
* `wave1_build.py`, `wave2_build.py`: pilih item, tulis berkas manifes (skill, MCP jarak jauh, plugin).
* `wave1_sync.py`: sinkronisasi nyata ke GitHub pada **data sementara** (`WORKS_DATA_DIR` sementara), untuk membuktikan semua item lolos sebelum ditaruh di folder pemilik.
* `collide.py`: cari bentrok nama skill/server antar bawaan dan gelombang.
* Juga `scripts/manual/verify_manifest.py` (dry-run gerbang pra-unduh atas satu berkas) dan `curate_item.py`.

Prosedur satu gelombang: (1) pilih kandidat dan baca LICENSE (MIT/Apache-2.0/BSD/ISC/CC0/Unlicense saja); (2) klon dengan `git -c core.autocrlf=false clone --depth 1` (**wajib**: tanpa itu hash berbeda karena CRLF dan item gagal "hash isi tidak cocok"); (3) hitung entri dan jalankan gerbang; (4) jalankan `collide.py`; (5) uji sinkronisasi pada data sementara; (6) tulis berkas ke folder pemilik; (7) pemilik menekan Sync now dan melaporkan hasilnya.

## 4. Gelombang 3 (tugas berikutnya; belum dimulai)

Rencana asli (disetujui 2026-10-30, [design/rencana-injeksi-1-9-0.md](design/rencana-injeksi-1-9-0.md) bagian D): "tools buatan, analisis celah vs Hermes, dan item yang butuh adaptasi".

1. **Analisis celah vs Hermes (kerjakan pertama, dokumen dulu, BERHENTI untuk tinjauan pemilik).** Daftar tool bawaan Hermes (repo `NousResearch/hermes-agent`, folder `tools/` dan toolset) dibandingkan dengan registri tool Works (`tool_registry`, `docs/api-endpoints.md`, tool MCP, `create_tool`). Klasifikasi tiap tool: sudah ada di Works / bisa jadi **skill** / bisa jadi **server MCP** / butuh **tool buatan**. Hasil: tabel di `docs/design/` (pola `audit-ekosistem*.md`). Tool Python Hermes tidak bisa diimpor langsung (runtime berbeda).
2. **Tool buatan (`kind: tool` di manifes), hanya bila analisis menunjukkan perlu.** Di Works "tool" = tool MCP + tool buatan lewat `create_tool` yang dinilai supervisor (gerbang, penilai Claude di Docker, persetujuan pemilik; persetujuan berbasis hash). **Invarian: agent di dalam Works tidak boleh memasang atau menyetujui apa pun, dan tidak ada skill/tool aktif tanpa persetujuan hash.** Persetujuan otomatis untuk tool buatan hampir pasti TIDAK boleh melewati supervisor; rancang dulu (ADR singkat) sebelum kode, dan putuskan dengan pemilik apakah tool dari manifes masuk antrean supervisor saja (manual).
3. **Item yang butuh adaptasi** (sisa batch 3 lama): skill OpenClaw Tier 1 yang jalan di Windows (github, gh-issues, notion, obsidian, trello, summarize [butuh CLI], healthcheck, nano-pdf), skill Hermes yang butuh program tambahan (`codebase-inspection` butuh pygount, `obsidian` butuh vault, `github`, `spike`, `dogfood`), `grounded-citations` dan `blocked-page-recovery` (skrip bergantung folder data Hermes; perlu tinjauan/adaptasi), skill Anthropic yang lisensinya per skill (canvas-design, theme-factory, algorithmic-art, web-artifacts-builder; periksa `LICENSE.txt` masing-masing), MCP lokal (Brave Search, Exa, YouTube transcript; butuh kunci pemilik), Home Assistant (hass-mcp), OpenHue.
4. **Perbaikan yang sudah dikenali:** angkat batas nama plugin 15 karakter atau beri alias nama plugin (lalu tambahkan 5 plugin Anthropic yang tertolak); `install_as` untuk server MCP bila bentrok id.

Setiap gelombang: dry-run, laporan ke pemilik, tulis ke folder, uji sinkronisasi pada data sementara, pemilik menyinkronkan di aplikasi nyata. Perubahan kode bila ada = rilis kecil (bagian 6).

## 5. Rencana yang tertunda

* **Fase 14b: rombakan UI pola chatbot, rilis 1.10.0 (disetujui 2026-10-29, belum dikerjakan).** Rencana final, 12 sub-fase (14b.1-14b.12), tabel 9 mockup, skrip ekstraksi, dan prompt lanjutan: [design/rencana-14b-checkpoint.md](design/rencana-14b-checkpoint.md) (arsip rencana; bagian CHECKPOINT di awal). Mulai dari 14b.1 (hanya dokumen: PLAN.md, apple-design.md, `docs/design/mockup-14b.html`) lalu BERHENTI untuk tinjauan pemilik. Aturan UI wajib: `docs/design/apple-design.md` dan `apps/ui/CLAUDE.md` (teks UI bahasa Inggris, sentence case, hanya token desain, satu tombol primary per tampilan, `npm run typecheck && lint && test` di `@works/ui`).
* **Fase 20.3** (kasus uji sisa C19-24..28, profil subagen): ditunda atas keputusan pemilik.
* Kasus uji C20-01..07 di `docs/uji-kapabilitas.md`: pemilik menyatakan aman di 1.9.x; tandai ☑ hanya bila pemilik menegaskan per kasus.
* Kompresi bayangan 15.10: tinjau angka Usage mulai 2026-11-02 (memori `project_kompresi-bayangan`).

## 6. Prosedur rilis (jebakan yang sudah terjadi)

1. Cabang dari `main` terbaru, ubah kode + tes, **suite penuh hijau**: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (0 gagal) dan `npm run typecheck -w @works/ui && npm run lint -w @works/ui && npm run test -w @works/ui`. Backend hanya lewat `run_offline_tests.py`.
2. Naikkan versi di `apps/desktop/package.json` dan **hanya** entri `apps/desktop` di `package-lock.json`; tulis `docs/releases/<versi>.md`; perbarui baris Injeksi di `docs/PLAN.md`.
3. **Bangun UI dulu**: `npm run build -w @works/ui`, lalu `npm run stage -w @works/desktop`, `npm run bundle:python -w @works/desktop`, `npm run dist -w @works/desktop` (jalankan tanpa pipa yang menelan kode keluar). `stage-app.mjs` kini menolak bila `apps/ui/dist` lebih lama daripada sumber (1.9.0 terbit dengan UI basi karena ini terlewat).
4. Periksa isi installer: `apps/desktop/dist-installer/win-unpacked/resources/ui/assets/*.js` memuat teks fitur baru, `resources/agent` memuat kode/migrasi baru, `latest.yml` berversi benar.
5. Uji asap: `WORKS_APP_EXE=<jalur>\apps\desktop\dist-installer\win-unpacked\Works.exe`, lalu `npm run test:packaged -w @works/desktop` dan `npm run test:update-feed -w @works/desktop`. **Jangan** `test:installed`.
6. PR ke `main`. CI = runner self-hosted (satu runner manual; `run.cmd` harus menyala; lihat memori `ci-self-hosted-runner`), sekitar 10-12 menit. `mergeStateStatus: DIRTY` = konflik dengan main, tidak ada CI yang jalan; selesaikan dengan `git merge origin/main` di cabang. PR hanya-dokumen tidak memicu CI.
7. Merge commit (tanpa squash), tag `vX.Y.Z` pada commit merge, push tag. Beri pemilik perintah penerbitan (PowerShell 5.1: **tanpa `&&`**, dua perintah terpisah):
   `cd D:\VSCode\Works-AI-Agent\apps\desktop` lalu `node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/`. Pengaman otomatis menolak penerbitan oleh agent; pemilik yang menjalankan.
8. Setelah pemilik menyatakan terbit: `curl https://updates.test48957390457093.sbs/latest.yml` harus sama dengan `apps/desktop/dist-installer/latest.yml` (versi, sha512, ukuran).

## 7. Jebakan teknis lain

* **Database nyata pemilik: jangan disentuh.** `import main` atau skrip tanpa `WORKS_DATA_DIR` pernah menaikkan skema ke 0056 pada DB nyata dan memblokir 1.7.0. `store/db.py::under_test_runner` kini mengalihkan pelari tes ke folder sementara; tetap beri `WORKS_DATA_DIR` sementara pada skrip apa pun. Jangan membaca DB nyata dari luar aplikasi (virtualisasi MSIX membuat berkas di `%APPDATA%\Works` yang dilihat proses Claude berbeda dari yang dilihat aplikasi). Pemeriksaan keadaan = lewat UI atau permintaan GET ke API lokal atas izin pemilik.
* Folder manifes **tidak boleh di dalam AppData** (alasan yang sama) dan dilindungi dari tool tulis agent Works; sesi Claude Code boleh menulisnya.
* Windows/Git: klon dengan `core.autocrlf=false` saat menghitung `tree_hash` (lihat bagian 3). Hash isi dihitung atas salinan tanpa `.git`.
* Skrip Python panjang: tulis ke berkas dengan alat Write lalu jalankan, jangan lewat heredoc bash (urutan `\n`, `\c` dan kutip bisa rusak; sudah terjadi berkali-kali). Setelah edit dengan skrip, periksa hasilnya benar-benar berubah.
* Tes yang menyentuh katalog: `run_offline_tests.py` mengisi `WORKS_CATALOG_FEED_DIR` sementara supaya tes tidak membaca folder manifes nyata pemilik (CI pernah gagal karena itu). Env var baru wajib dicatat di `services/agent/docs/environment.md`; modul baru di `docs/code-map.md`; rute baru di `docs/api-endpoints.md` dan `test_route_inventory.py` (operasi + hash kontrak).
* Satu pekerjaan per cabang; PR melawan `main`; jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan jangan pakai Supabase MCP (terhubung ke database produksi TasKU).

## 8. Aturan keamanan yang tidak boleh dilanggar

Agent di dalam Works tidak punya tool untuk memasang, menyetujui, atau mengubah sakelar persetujuan otomatis; sakelar hanya milik pemilik di UI (mati bawaan). Tidak ada skill/MCP/plugin/tool aktif tanpa persetujuan (manual, atau kebijakan otomatis yang diaktifkan pemilik dengan semua gerbang lolos). Persetujuan otomatis tidak pernah menyambungkan server MCP dan tidak pernah menyetujui plugin ber-hooks. Skill hasil Learning hanya diajukan ke supervisor. Item yang ditolak pemilik tidak disetujui ulang oleh sinkronisasi (hanya setelah Reset).

## 9. Perintah menjalankan ulang

```text
cd D:\VSCode\Works-AI-Agent
git checkout main && git pull
git checkout -b gelombang-3-analisis-celah
```
Rencana lengkap sesi ini: [design/rencana-injeksi-1-9-0.md](design/rencana-injeksi-1-9-0.md). Memori Claude pemilik (aturan kerja, jebakan rilis, runner CI) ada di `C:\Users\user\.claude\projects\D--VSCode-Works-AI-Agent\memory\`; bila akun lain tidak melihatnya, isi pentingnya sudah diringkas di dokumen ini.
