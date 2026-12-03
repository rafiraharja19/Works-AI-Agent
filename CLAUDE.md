# Works

Agent desktop pribadi (Electron + React + FastAPI + SQLite lokal). Satu pengguna, tanpa login.

- Mulai dari [docs/PLAN.md](docs/PLAN.md): status, aturan kerja, dan tugas per fase. Alasan keputusan: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Jangan memakai `docs/history/` sebagai instruksi.
- Papan kerja aktif: hook SessionStart menjalankan `scripts/status-kerja.sh` (berkas `docs/status/*.md` dari semua branch). Bila keluarannya tidak terlihat di awal sesi, jalankan `bash scripts/status-kerja.sh` sendiri sebelum bekerja.
- Kerjakan satu fase per branch `fase-N-slug`; baca hanya dokumen di baris **Baca** fase itu.
- Test backend: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (harus 0 gagal). `--shard I/N` menjalankan separuh suite (CI: job `backend` = matriks `--shard 1/2` dan `--shard 2/2`; gabungan = suite penuh).
- Commit: `git -c user.name="RAFI RAHARJA" commit`. Push/merge hanya sesuai aturan kerja di `docs/PLAN.md` (izin tetap D2 berlaku setelah PR 13.2 di-merge; sebelum itu hanya dengan izin pemilik). Jangan push ke `main` langsung, jangan force push.
- Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan jangan pakai Supabase MCP (terhubung ke database produksi TasKU).
- UI dan desain: ikuti [docs/design/works-design.md](docs/design/works-design.md) (acuan desain Works dari mockup 14b dan Fase 22; `apple-design.md` dipensiunkan 2026-11-24). Berlaku juga untuk `apps/desktop` (menu, jendela, tray).
- File Python memakai newline LF.

## Kerja tahan putus (kuota, sesi, akun bisa berganti kapan saja)
- Satu sesi = satu alur = satu worktree di luar checkout utama (sesi Orca: `D:\Works-AI-Agent\<slug>`, nama cabang persis `fase-N-M-slug` atau `fix-<slug>`; sesi Claude Code lama: `D:\VSCode\Works-<slug>`). Checkout utama hanya untuk membaca. Stage dengan path eksplisit; jangan `git add -A`.
- Hasil kerja (rencana yang disetujui, laporan, temuan, keluaran subagen, foto rujukan pemilik) langsung ditulis ke repo di branch alur, lalu di-commit dan di-push. Scratchpad, Temp, transkrip, dan folder `~/.claude/plans` bukan penyimpanan.
- Rencana yang disetujui pemilik disalin ke `docs/design/rencana-<slug>.md` di commit pertama branch.
- Perbarui `docs/status/<slug>.md` (konvensi: [docs/status/README.md](docs/status/README.md)) di setiap batas fase/sub-fase, sebelum menunggu pemilik, dan begitu pemilik menyebut kuota hampir habis. Commit dan push saat itu juga.
- Melanjutkan pekerjaan: mulai dari papan kerja, lalu berkas status alurnya, lalu rencana dan bahan yang ditunjuk. Bila berkas status bertentangan dengan git (branch/commit), percayai git dan perbaiki berkas status.
- Memori Claude hanya untuk preferensi dan aturan kerja pemilik. Status kerja tidak ditaruh di memori.

## Alur main chat dan sesi worktree
Main chat (Opus) hanya merencanakan, mengorkestrasi, dan menyusun rencana penyesuaian. Audit dan implementasi dikerjakan sesi worktree (`start_session`, konteks "fresh"). Siklus: main chat → worktree → main chat → worktree.

| Peran | Model | Effort |
|---|---|---|
| Main chat: rencana, pemecahan irisan, brief, pemeriksaan hasil | Opus | medium (selalu) |
| Worktree: audit, implementasi, perbaikan, tinjauan kode | Sonnet | medium untuk beban ringan–sedang; high untuk beban berat (uji Electron, banyak kasus tepi, backend/migrasi, audit) |
| Worktree: tugas mekanis berjawaban pasti (inventaris, grep, rapikan dokumen, cek CI) | Haiku | low atau medium (maksimal medium) |

- Satu worktree = satu sub-fase kecil = satu cabang = satu PR. Fase besar (mis. 10a, 9) tidak diberikan utuh ke worktree: main chat (Opus) memecahnya dulu menjadi tugas kecil dan spesifik (berkas, kriteria selesai, dan batas jelas) yang bisa dikerjakan model lebih lemah, lalu tiap tugas menjadi satu worktree. Bila sebuah tugas ternyata terlalu besar, sesi berhenti dan meminta main chat memecahnya lagi. Setelah PR di-merge (izin pemilik, CI hijau) dan hasilnya sudah tercatat di `docs/status/`, sesi dan worktree ditutup. Sesi tidak dipakai ulang untuk sub-fase lain.
- Eskalasi diputuskan Sonnet di worktree masing-masing (naik ke effort high, memecah pekerjaan, atau meminta main chat). Keputusan penting (arsitektur, migrasi data, keamanan, mengubah rencana yang sudah disetujui) diputuskan pemilik; sesi berhenti dan bertanya.
- Opus untuk sesi worktree hanya bila pemilik memintanya. `model` dan `effort` sesi tidak boleh melebihi main chat.
- Brief sesi harus berdiri sendiri: lokasi rencana, berkas, kriteria selesai, titik berhenti. Irisan yang menyentuh berkas sama berjalan berurutan, bukan paralel. Tiap sesi berhenti di PR; merge hanya dengan izin pemilik dan CI hijau.
- Pembersihan: bila main chat memakai sesi worktree untuk pekerjaan paralel, setelah semua pekerjaan di worktree itu selesai main chat menghapus worktree yang tidak terpakai dan aman dihapus. Aman berarti: PR sudah merge atau tidak ada komit di luar `main`, tidak ada perubahan yang belum di-commit, tidak ada komit berisi kerja yang belum di-push, dan tidak ada sesi yang masih berjalan di sana. Worktree dengan PR terbuka, kerja belum di-merge, atau tujuan yang tidak jelas disisakan dan dilaporkan ke pemilik. Pakai `git worktree remove` tanpa `--force`; cabang tidak ikut dihapus.
- Auto-compact: `autoCompactWindow` 200000 di `.claude/settings.json`, untuk main chat dan semua worktree. Tidak ada parameter per sesi di `start_session`. Karena itu tiap sesi menulis hasil ke berkas `.md` di repo (`docs/status/` atau laporan sub-fase) sambil jalan, dan sesudah compact membaca ulang berkas itu, bukan mengandalkan konteks.
- Panjang sesi: sesi worktree yang sudah 2 kali compact, atau melewati sekitar 400 panggilan, berhenti, menulis status ke `docs/status/<slug>.md`, commit + push, dan meminta main chat memecah sisa pekerjaan. Compact dihitung hook `scripts/compact-guard.sh`; jumlah panggilan tidak dihitung hook, sesi memperkirakannya sendiri.
- Screenshot UI untuk pemilik dibuat lewat skrip Playwright/Electron yang menyimpan PNG langsung ke `docs/design/screenshots/<slug>/`, bukan lewat tool screenshot browser. Harness yang ada: skrip `apps/desktop/test/*-interaksi.mjs` di atas `apps/desktop/test/cdp.mjs` (CDP `Page.captureScreenshot` lalu `writeFileSync`; di Playwright: `page.screenshot({ path })`). Agen paling banyak melihat 2 gambar, dengan `scale` 0,5. Verifikasi teks dan struktur memakai `read_page` atau `get_page_text`.
- Bila kerja via Orca (bukan `start_session`), ikuti [docs/design/orca-workflow.md](docs/design/orca-workflow.md) dan [docs/design/orca-bot-profiles.md](docs/design/orca-bot-profiles.md).

## graphify

Peta kode ada di `graphify-out/` (AST lokal, tanpa LLM, tidak di-commit; dibangun ulang otomatis saat commit/checkout bila git hook terpasang (`graphify hook install`)).

- Pertanyaan struktur kode (di mana didefinisikan, siapa memanggil, peta modul): jalankan `graphify query "<pertanyaan>"`, `graphify path "<A>" "<B>"`, atau `graphify explain "<konsep>"` sebelum grep atau membaca file sumber. Baca file mentah hanya untuk baris yang sudah ditemukan.
- Di worktree (tanpa `graphify-out/` sendiri): tambahkan `--graph D:/VSCode/Works-AI-Agent/graphify-out/graph.json` ke `query`/`path`/`explain`. Peta itu mencerminkan checkout utama (`main`), jadi kode yang baru diubah di branch worktree diverifikasi dengan grep/Read.
- Pencarian konsep atau isi (termasuk dokumen): `zvec_grep_search`. Teks persis: Grep/rg.
- Baca `graphify-out/GRAPH_REPORT.md` hanya untuk tinjauan arsitektur luas.
- Jangan jalankan `/graphify` (memakai model sesi). Bila graph basi atau belum ada: `graphify update .`.
- Setelah main chat me-merge PR: `git -C D:/VSCode/Works-AI-Agent pull --ff-only`. Hook graphify lalu membangun ulang peta; tanpa ini checkout utama dan peta tertinggal (pernah 863 commit).
- Peta repo Ponytail dimatikan di project ini (`PONYTAIL_MAP=0`) karena tumpang tindih dengan graphify.
- Brief subagent yang menjelajah kode menyertakan aturan ini.
