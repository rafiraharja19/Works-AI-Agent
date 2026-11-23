# Works: petunjuk untuk agent

Agent desktop pribadi (Electron + React + FastAPI + SQLite lokal). Satu pengguna, tanpa login. Mulai dari [docs/PLAN.md](docs/PLAN.md) (status, aturan kerja, tugas per fase); alasan keputusan di [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Jangan memakai `docs/history/` sebagai instruksi.

**Kerja tahan putus:** status alur aktif ada di `docs/status/*.md` (papan: `bash scripts/status-kerja.sh`). Satu sesi = satu worktree; hasil kerja langsung di-commit ke repo, bukan scratchpad; stage dengan path eksplisit, jangan `git add -A`. Aturan lengkap: bagian "Kerja tahan putus" di [CLAUDE.md](CLAUDE.md). Orkestrasi multi-agen via Orca: [docs/design/orca-workflow.md](docs/design/orca-workflow.md) (matriks routing agen, `orca.yaml`, Decision Gate).

## Aturan proyek
- Test backend: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (harus 0 gagal; loopback HTTP butuh `NO_PROXY=127.0.0.1,localhost`).
- Test UI: `npm run typecheck -w @works/ui && npm run lint -w @works/ui && npm run test -w @works/ui`. Seluruhnya (sama dengan CI): `npm run test:all`.
- Commit: `git -c user.name="RAFI RAHARJA" commit`. Jangan push atau merge di luar aturan `docs/PLAN.md`; jangan push ke `main` langsung, jangan force push.
- Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan jangan pakai Supabase MCP (terhubung ke database produksi TasKU).
- File Python memakai newline LF.
- Satu irisan = satu commit, satu sub-fase = satu cabang `fase-N-M-slug` dan satu PR; kerjakan hanya isi irisan.

## Desain UI (ringkasan; sumber penuh: [docs/design/apple-design.md](docs/design/apple-design.md))
Apple HIG desktop adalah sumber kebenaran; bila rencana bertentangan, HIG menang.
- Prinsip: clarity, deference (konten di depan, tanpa dekorasi), depth lewat elevasi.
- Hanya token (`apps/ui/src/styles.css`). Dilarang: hex, `text-[Npx]`, `rounded-[`, warna palet mentah, `transition-all`.
- Satu warna aksen systemBlue. Isi tombol primary dan teks tautan memakai varian di §2.2 agar lolos kontras 4.5:1.
- Paling banyak satu tombol primary per tampilan. Light dan dark wajib; periksa keduanya.
- Teks UI bahasa Inggris, sentence case. Konfirmasi destruktif: judul pertanyaan, tombol kata kerja, default Cancel.
- Shortcut: `Ctrl+N` (chat baru), `Ctrl+,` (Settings), `Ctrl+1…4` (Chat, Inbox, Knowledge, Tasks), `Ctrl+\` (sidebar). Windows saja.
- Sebelum selesai: checklist di §10 dokumen sumber.
