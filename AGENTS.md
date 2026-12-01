# Works: petunjuk untuk agent

Agent desktop pribadi (Electron + React + FastAPI + SQLite lokal). Satu pengguna, tanpa login. Mulai dari [docs/PLAN.md](docs/PLAN.md) (status, aturan kerja, tugas per fase); alasan keputusan di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Jangan memakai `docs/history/` sebagai instruksi.

**Kerja tahan putus:** status alur aktif ada di `docs/status/*.md` (papan: `bash scripts/status-kerja.sh`). Satu sesi = satu worktree; hasil kerja langsung di-commit ke repo, bukan scratchpad; stage dengan path eksplisit, jangan `git add -A`. Semua agen (Claude Code, Codex, Antigravity, OpenCode, Hermes) wajib menulis progres/temuan ke `docs/status/<slug>.md` atau `docs/design/*.md` sambil jalan, commit & push sebelum menunggu pemilik atau saat kuota tipis, dan sesudah compact atau pergantian sesi wajib membaca ulang berkas tersebut (jangan mengandalkan memori chat). Pengaturan kompaksi dikendalikan di level mesin (bukan Markdown): `autoCompactWindow: 200000` di `.claude/settings.json` berlaku untuk Claude Code; Antigravity memakai kompaksi `/compact` harness; dan `codex-cli` (`0.171.0`) mendukung `.codex/config.toml` hanya di folder `trusted`, sehingga repo ini sengaja tidak membuatnya dan memakai default `effective_context_window_percent = 95` per model (karena `model_auto_compact_token_limit = 500000` melampaui `context_window` 272k/372k di 11/14 model maupun batas efektif 475k pada model 500k, serta terabaikan di worktree baru yang belum `trusted`). Aturan lengkap: bagian "Kerja tahan putus" di [CLAUDE.md](CLAUDE.md). Orkestrasi multi-agen via Orca: [docs/design/orca-workflow.md](docs/design/orca-workflow.md) (matriks routing agen, `orca.yaml`, Decision Gate).

## Aturan proyek
- Test backend: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (harus 0 gagal; loopback HTTP butuh `NO_PROXY=127.0.0.1,localhost`). `--shard I/N` menjalankan separuh suite (selang-seling atas modul terurut); CI memecah job `backend` jadi dua shard (`node scripts/test-all.mjs backend --shard 1/2`, `2/2`).
- Test UI: `npm run typecheck -w @works/ui && npm run lint -w @works/ui && npm run test -w @works/ui`. Seluruhnya (sama dengan CI): `npm run test:all`.
- Commit: `git -c user.name="RAFI RAHARJA" commit`. Jangan push atau merge di luar aturan `docs/PLAN.md`; jangan push ke `main` langsung, jangan force push.
- Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan jangan pakai Supabase MCP (terhubung ke database produksi TasKU).
- File Python memakai newline LF.
- RTK: awali `gh pr ...` dan `git fetch` dengan `rtk` (termasuk di dalam `$(...)`, yang tidak ditulis ulang hook; `--json` tetap valid). Jangan awali `grep`, `rg`, `find`, `ls -R`; pencarian harus lengkap. Untuk review diff besar atau audit pakai `rtk bypass`.
- Satu irisan = satu commit, satu sub-fase = satu cabang `fase-N-M-slug` dan satu PR; kerjakan hanya isi irisan.

## Invariant penting (ringkas; Codex hanya membaca berkas ini)
- **Isolasi DB:** skrip, REPL, atau `unittest` yang mengimpor `main`/`store.db`/`curated_catalog.install` atau migrasi wajib menyetel `WORKS_DATA_DIR=<worktree>\.tmp-works-data` dan `NO_PROXY=127.0.0.1,localhost` di perintah yang sama. Jangan menulis atau memigrasi `%APPDATA%\Works\works.db`; baca hanya dengan SQLite `mode=ro`.
- **Windows:** Git Bash `D:\Git\bin\bash.exe` (bukan `bash` WSL) untuk `scripts/status-kerja.sh`. Jangan sentuh `D:\actions-runner\...`.
- **Peta kode:** di worktree pakai `graphify query "<pertanyaan>" --graph D:/VSCode/Works-AI-Agent/graphify-out/graph.json`, lalu verifikasi kode cabang dengan grep/Read. Jangan menjalankan `/graphify`.
- **CI dan merge:** `ci-ok` satu-satunya sinyal lulus (mencakup kedua shard `backend`). Setelah PR di-merge: `git -C D:/VSCode/Works-AI-Agent pull --ff-only`.
- **Orca:** worktree di `D:\Works-AI-Agent\<slug>`; nama cabang persis `fase-N-M-slug` atau `fix-<slug>`. Profil bot: [docs/design/orca-bot-profiles.md](docs/design/orca-bot-profiles.md).

## Desain UI (ringkasan; sumber penuh: [docs/design/works-design.md](docs/design/works-design.md); `apple-design.md` dipensiunkan 2026-11-24)
Apple HIG desktop adalah sumber kebenaran; bila rencana bertentangan, HIG menang.
- Prinsip: clarity, deference (konten di depan, tanpa dekorasi), depth lewat elevasi.
- Hanya token (`apps/ui/src/styles.css`). Dilarang: hex, `text-[Npx]`, `rounded-[`, warna palet mentah, `transition-all`.
- Satu warna aksen systemBlue. Isi tombol primary dan teks tautan memakai varian di §2 / Lampiran A A2.2 agar lolos kontras 4.5:1.
- Paling banyak satu tombol primary per tampilan. Light dan dark wajib; periksa keduanya.
- Teks UI bahasa Inggris, sentence case. Konfirmasi destruktif: judul pertanyaan, tombol kata kerja, default Cancel.
- Shortcut: `Ctrl+N` (chat baru), `Ctrl+,` (Settings), `Ctrl+1…4` (Chat, Inbox, Knowledge, Tasks), `Ctrl+\` (sidebar). Windows saja.
- Sebelum selesai: checklist di §13 dokumen sumber.
