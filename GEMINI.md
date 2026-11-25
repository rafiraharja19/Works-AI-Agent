# Works — Aturan Kerja Antigravity / Gemini

Pelengkap [AGENTS.md](AGENTS.md) untuk orkestrasi, model, pengujian, dan kebiasaan operasional di Antigravity. Baca [docs/PLAN.md](docs/PLAN.md) (status, aturan kerja, tugas per fase) dan [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md); jangan memakai `docs/history/` sebagai instruksi.

## Papan kerja & orientasi sesi
- Hook `SessionStart` di `.agents/hooks.json` menjalankan `scripts/status-kerja.sh` di awal sesi. Bila keluarannya tidak terlihat, jalankan `D:\Git\bin\bash.exe scripts/status-kerja.sh` sendiri (Git Bash, bukan `bash` WSL) sebelum mulai bekerja.
- Kerjakan satu sub-fase per cabang `fase-N-M-slug`; baca hanya dokumen di baris **Baca** fase aktif.
- Melanjutkan alur: mulai dari papan kerja → berkas `docs/status/<slug>.md` → rencana dan bahan yang ditunjuk. Bila berkas status bertentangan dengan git (branch/commit), percayai git dan perbaiki berkas status.

## Kerja tahan putus (kuota, sesi, atau model bisa berganti kapan saja)
- Satu alur/sub-fase = satu workspace terisolasi (`swarm` dengan `workspace: "share"`). Checkout utama (`D:\VSCode\Works-AI-Agent`) hanya untuk baca dan `pull --ff-only`.
- Tulis rencana disetujui, laporan, temuan, keluaran subagen, dan foto rujukan pemilik langsung ke repo di cabang alur, lalu commit dan push sambil jalan. Scratchpad, Temp, dan transkrip bukan penyimpanan.
- Rencana yang disetujui pemilik disalin ke `docs/design/rencana-<slug>.md` pada commit pertama cabang.
- Perbarui `docs/status/<slug>.md` (konvensi: [docs/status/README.md](docs/status/README.md)) di setiap batas sub-fase, sebelum menunggu pemilik, dan begitu kuota hampir habis. Commit dan push saat itu juga.
- Sesudah compact (`/compact` atau auto-compact harness) maupun pergantian sesi/model, baca ulang `docs/status/<slug>.md` dan berkas rencana aktif—jangan mengandalkan memori chat. Catatan: `autoCompactWindow: 200000` di `.claude/settings.json` hanya berlaku untuk Claude Code (berkas Markdown seperti `GEMINI.md` tidak mengatur batas engine Antigravity, dan repo ini tidak membuat `.codex/config.toml` karena `codex-cli` memakai default `effective_context_window_percent = 95` per model).
- Stage selalu dengan path eksplisit; jangan pernah `git add -A`.

## Orkestrasi Antigravity & Pool Model
Pola hibrida:
- **Koordinator (main chat)**: merencanakan, memecah irisan besar menjadi tugas kecil spesifik, menulis brief berdiri sendiri, memantau, dan memeriksa/mengaudit hasil.
- **Implementasi & audit paralel (`swarm`)**: gunakan `swarm` dengan `workspace: "share"` untuk worker yang mengedit/build, dan `workspace: "inherit"` untuk worker baca/verifikasi.
- **Riset & tugas tunggal ringan (`invoke_subagent`)**: gunakan `invoke_subagent` (`research` / `self`) tanpa overhead board swarm.

| Peran | Pool Model | Effort & Fallback |
|---|---|---|
| Main chat / koordinator / audit hasil | Gemini 4 Argon, Gemini 4 Neon, Claude Opus 5.5 | Sesuaikan dengan beban pekerjaan. Bila kuota salah satu model habis, fallback ke model lain di pool ini. |
| Worker implementasi / audit hasil delegasi | Gemini 4 Neon, Gemini 4 Hydrogen, Claude Sonnet 5.5 | `medium` untuk beban ringan–sedang; `high` untuk beban berat (uji Electron, banyak kasus tepi, backend/migrasi, audit). Bila kuota habis, pindah ke model lain di pool ini via `swarm(action="model")` (jangan `kill` lalu `add`). |
| Worker mekanis (inventaris, grep, rapikan dokumen, cek CI) | Gemini 3.8 Flash | `low` atau `medium` (maksimal `medium`). |

Aturan eksekusi worker:
- Satu worker = satu sub-fase kecil = satu cabang `fase-N-M-slug` = satu PR. Fase besar dipecah koordinator lebih dulu (berkas, kriteria selesai, batas jelas). Bila tugas ternyata terlalu besar, worker berhenti dan minta koordinator memecahnya lagi.
- Brief worker harus berdiri sendiri: lokasi rencana, berkas target, kriteria selesai, aturan `graphify`, dan titik berhenti di PR.
- Irisan yang menyentuh berkas sama berjalan berurutan. Irisan dengan berkas terpisah boleh berjalan paralel tanpa batas jumlah worker (kecuali uji Electron: maksimal 3 bersamaan).
- Begitu satu worker selesai, koordinator langsung membaca dan memproses hasilnya tanpa menunggu semua worker lain selesai (kecuali saling bergantung).
- Keputusan penting (arsitektur, migrasi data, keamanan, mengubah rencana yang sudah disetujui) diputuskan pemilik; worker berhenti dan bertanya.
- Setelah PR di-merge dan status tercatat di `docs/status/`, tutup worker dengan `swarm(action="kill")` agar workspace `share` bersih; jangan pakai ulang worker untuk sub-fase lain.

## Git, PR, Merge, Gelombang & Rilis R2
- Commit wajib memakai `git -c user.name="RAFI RAHARJA" commit`. Jangan push langsung ke `main`, jangan force push.
- Tiap worker berhenti di PR. Merge **hanya** dengan izin eksplisit pemilik per PR saat PR `OPEN` + `CLEAN` + check `ci-ok` hijau (`gh pr merge --merge`). PR dokumen saja tanpa CI tetap menunggu OK pemilik.
- Setelah koordinator me-merge PR mana pun, langsung jalankan `git -C D:/VSCode/Works-AI-Agent pull --ff-only` sebelum melapor agar checkout utama dan peta `graphify` ikut terbarui.
- Gelombang berikutnya mulai hanya setelah semua PR gelombang berjalan hijau + merge **dan** pemilik memberi aba-aba.
- **Izin tetap rilis R2**: setelah PR rilis di-merge dan tag terpush, agent boleh langsung menerbitkan ke R2 tanpa tanya izin lagi (`node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/` dari `apps/desktop`), lalu verifikasi `latest.yml` publik cocok dengan build lokal. (Kode keluar 9 + `UV_HANDLE_CLOSING` setelah baris OK adalah galat keluar Node, bukan gagal unggah; HTTP 502 Cloudflare bersifat sementara, ulangi.)

## Keputusan Visual, Mockup & Masukan Pemilik
- **Tanya setiap keputusan visual atau pilihan**: ajukan lewat `ask_question` pilihan ganda dengan opsi rekomendasi di urutan pertama bertanda `(Recommended)`. Worker juga berhenti dan bertanya.
- **Mockup = sumber kebenaran**: bila Works berbeda dari mockup (`docs/design/mockup-14b.html`, dll.), samakan visual dan perilakunya dengan mockup — kecuali dicabut pemilik atau bertentangan dengan [docs/design/works-design.md](docs/design/works-design.md). Butir yang belum digambar mockup dibuatkan mockup sisipan dulu untuk persetujuan pemilik sebelum implementasi.
- **Masukan bernomor + foto**: nomor `N` selalu menjelaskan foto ke-`N` sesuai urutan lampiran. Jangan memasangkan menurut isi gambar; ulangi pemetaan saat merangkum dan tanya bila jumlah nomor dan foto berbeda.

## Keamanan DB Nyata (Kritis)
- Semua skrip, REPL, atau `python -m unittest` yang mengimpor `main`, `store.db`, `curated_catalog.install`, atau memanggil migrasi **WAJIB** dijalankan dengan `WORKS_DATA_DIR=<folder sementara>` di perintah yang sama. (Hanya `run_offline_tests.py` yang otomatis membuat folder sementara.)
- Jangan pernah menulis ke `%APPDATA%\Works\works.db` nyata atau menjalankan migrasi cabang baru terhadap data nyata. Untuk membaca data nyata, buka SQLite `mode=ro` atau tanya lewat GET API lokal.

## Pengujian Bertahap Ringan & Uji Interaksi Electron
- **Pecah uji jadi fase kecil berurutan** (mencegah crash `VIDEO_TDR_FAILURE` akibat beban tinggi): jalankan tes yang diubah dulu (per berkas), lalu vitest per folder dengan `--maxWorkers=2`; suite penuh diserahkan ke CI.
- **Uji Electron**: per skenario, satu jendela sekali jalan, maksimal 3 sesi uji Electron bersamaan antar-worker. Hentikan proses lama sebelum build ulang `apps/ui/dist`.
- **Wajib uji interaksi nyata tiap sub-fase UI**: jalankan interaksi nyata (klik, keyboard, kirim, gagal/retry) di Electron pada tema terang dan gelap (verifikasi `data-theme` dan warna latar benar-benar berubah), multi-ukuran (`1280x800`, `720x800`, `720x600`), dan semua keadaan. Lampirkan ringkasan hasil serta screenshot berdampingan dengan mockup di deskripsi PR.

## CI Self-Hosted Runner & Release Build Gotchas
- CI berjalan di 4 runner Windows lokal (`CI_RUNNER=self`). Job `ci-ok` adalah satu-satunya sinyal kelulusan (`skipped` karena path filter bukan gagal). Jangan pakai `shell: bash` di workflow runner Windows.
- Bila tes supervisor lokal meninggalkan proses `python -m supervisor.process` (menyebabkan `[Errno 10048]`), boleh matikan proses dari `.venv` checkout (jangan sentuh `D:\actions-runner\...`).
- **Build rilis dari workspace `share`/worktree**: tautkan (junction) `services/agent/.venv` dan `node_modules` dari checkout utama sebelum build; jalankan tiap langkah tanpa pipa yang menelan exit code; pastikan `apps/desktop/build/python` ada dan log dist tidak berisi `file source doesn't exist`. Uji asap wajib pakai `WORKS_APP_EXE=<...>\dist-installer\win-unpacked\Works.exe` untuk `test:packaged` dan `test:update-feed` (jangan `test:installed`).

## graphify & Pencarian Kode
- Peta kode AST lokal ada di `graphify-out/` (tidak di-commit, dibangun ulang oleh git hook saat commit/pull).
- Pertanyaan struktur kode (definisi, pemanggil, peta modul): jalankan `graphify query "<pertanyaan>"`, `graphify path "<A>" "<B>"`, atau `graphify explain "<konsep>"` sebelum grep/baca file mentah. Baca file mentah hanya pada baris yang ditemukan.
- Di workspace `share`/worktree tanpa `graphify-out/` sendiri: tambahkan `--graph D:/VSCode/Works-AI-Agent/graphify-out/graph.json`. Karena peta mencerminkan `main`, verifikasi kode yang baru diubah di cabang aktif dengan grep/read.
- Pencarian konsep/isi lintas dokumen: `zvec_grep_search` bila MCP aktif, selain itu grep/`rg`. Teks persis: grep/`rg`.
- Baca `graphify-out/GRAPH_REPORT.md` hanya untuk tinjauan arsitektur luas. Jangan jalankan `/graphify`; bila peta basi jalankan `graphify update .`. Peta repo Ponytail dimatikan (`PONYTAIL_MAP=0`).
