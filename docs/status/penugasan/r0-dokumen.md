# R0: dokumen keputusan revisi audit 14b

- Nama sesi: `r0-dokumen`
- Id sesi: `local_044113d2-e19f-42bb-a7db-eb7044944459`
- Dimulai: 2026-11-04T16:57:16.144Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-r0-dokumen-16afce`
- PR: [#250](https://github.com/rafiraharja19/Works-AI-Agent/pull/250) (MERGED)
- Aktivitas terakhir: 2026-11-04T17:02:56.368Z
- Diarsipkan: tidak

## Brief

Kerjakan irisan **R0** (hanya dokumen). Cabang `fase-14b-r0-dokumen`, dari `origin/main` terbaru.

Butir:
1. **Salin rencana** `rencana-revisi-audit-14b.md` dari cabang `origin/claude/fase-14b-works-lanjutan-15334e` ke `docs/design/rencana-revisi-audit-14b.md` di cabang ini, tanpa diubah.
2. **Kolom "Koreksi pemilik"** di 12 laporan: isi tiap baris yang punya temuan dengan keputusan pemilik dari rencana. Bila temuan dipindah, tulis "Dipindah ke <sub-fase>". Tambahkan juga ringkasan keputusan di bagian "Temuan terbuka" tiap laporan.
3. **`docs/design/apple-design.md`:**
   - §2.5: ukuran teks baris aktivitas memakai `--chat-body-size`, sans, abu-abu.
   - K12 dan mockup acuan: accordion per aksi, narasi memutus grup.
   - K1: "Reconnecting…" pindah ke kolom chat sebagai baris aktivitas.
   - Satu token lebar kolom chat (`--chat-column-width`).
   - Urutan toolbar chat: Session Rail · Side chat · ⋯. Globe, Terminal, dan Folder menyusul lewat sub-fase Folder kerja.
   - Tanpa cincin fokus (N14b-53, keputusan pemilik).
   - Catat semua perubahan di log §11.
4. **Tabel komparasi** (bagian B rencana) di `docs/design/rencana-14b.md`, di bawah rincian tiap sub-fase tujuan: 14b.12, 14b.3, 10c PR 3 (di bagian 14b.10c), 14b.15, 14b.8, 14b.19, 14b.R, 14b.18, dan sub-fase baru **"Folder kerja per percakapan"**.
   - Sub-fase baru ditambahkan di §7 dan §5 sebagai tertahan, menunggu keputusan arsitektur pemilik.
   - Kolom tabel: `ID | Rencana tertulis | Keputusan pemilik 2026-11-04 | Usulan gabungan | Keputusan akhir`. Kolom terakhir dikosongkan.
   - "Rencana tertulis" dikutip dari rencana sub-fase itu. "Usulan gabungan" adalah usulan Anda yang paling sedikit kerja ulang.
   - Wajib memuat konflik yang disebut di bagian B. Bila Anda menemukan konflik lain, tambahkan dan tandai "(temuan R0)".
5. **Baris "ikuti keputusan revisi R-x, jangan buat ulang"** (bagian C) di sub-fase: 14b.8, 14b.11, 14b.4 4h, 10c PR 2, 14b.15 15b, 14b.12 12e, 14b.19 19a, dan 14b.3 3a.
6. **N14b-52:** rujukan `chat-composer-spec.md` di judul 14b.10a-R diganti rujukan yang benar (foto/keputusan pemilik di laporan `14b-10a-R.md`), atau ditandai "berkas tidak ada".
7. Log §8 `rencana-14b.md`: satu baris untuk revisi audit 2026-11-04.

Batas:
- Jangan mengubah kode.
- Jangan mengubah `docs/status/fase-14b.md`.
- Jangan mengubah isi keputusan pemilik. Bila ada yang ambigu, tulis "(perlu konfirmasi pemilik)", jangan menebak.

Penutup:
- `cd services/agent && WORKS_DATA_DIR="$(mktemp -d)" .venv/Scripts/python.exe run_offline_tests.py -k docs_sync` harus lulus. Bila venv belum ada: `python scripts/ci_prepare.py venv`.
- Commit dengan `git -c user.name="RAFI RAHARJA" commit` (path eksplisit), lalu push.
- Buka PR ke `main` (`--body-file`), berisi daftar sub-fase yang mendapat tabel komparasi dan daftar temuan R0. Laporkan, lalu berhenti. Jangan merge.
- Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan jangan pakai Supabase MCP.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Audit retroaktif urutan 11–22 sudah masuk main (PR 247, 248, 249): laporan di `docs/status/komparasi/` (14b-qf, 14b-10a, S2-7, 14b-10a-R, 14b-10e, 14b-10b, 14b-10c, 14b-9-pr1, 9a, 9c, 9d, 9e), temuan N14b-40 s.d. 94. Pemilik sudah memutuskan semuanya pada 2026-11-04. Rencana revisi yang disetujui, dengan tabel keputusan, pemilahan A/B/C/D, dan daftar irisan: `git show origin/claude/fase-14b-works-lanjutan-15334e:docs/design/rencana-revisi-audit-14b.md`. Baca seluruhnya. Irisan ini, R0, hanya mengubah dokumen. Aturan repo ada di `CLAUDE.md` dan `docs/PLAN.md`. Jawab dalam Bahasa Indonesia.
