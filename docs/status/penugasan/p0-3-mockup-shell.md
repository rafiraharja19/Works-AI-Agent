# P0.3 Mockup toolbar, menu ⋯, Environment

- Nama sesi: `p0-3-mockup-shell`
- Id sesi: `local_0c062d63-0062-4882-854d-54915ab3f910`
- Dimulai: 2026-11-06T23:47:32.529Z
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `claude/fase-14b-p0-3-mockup-shell-397da2`
- PR: [#303](https://github.com/rafiraharja19/Works-AI-Agent/pull/303) (MERGED)
- Aktivitas terakhir: 2026-11-07T00:02:27.159Z
- Diarsipkan: tidak

## Brief

Kerjakan sub-phase **0.3 Mockup toolbar, menu ⋯, dan Environment** dari `docs/design/rencana-perbaikan-pasca-audit-14b.md` (baca "Aturan kerja tiap sub-phase", keputusan K6, K12, K13, K16, dan "### 0.3"; nilai di sana mengikat). Hanya dokumen.

Langkah:
1. `git fetch origin && git checkout -B fase-14b-p0-3-mockup-shell origin/main`.
2. Edit HANYA seksi `side-chat` di `docs/design/mockup-14b.html` (srcdoc ter-escape). Gambar: toolbar `.tb` (judul + badge Mode Ask/Plan/Auto; kanan: Globe `ti-world`, Folder `ti-folder`, Terminal `ti-terminal-2`, ⋯ `ti-dots`, toggle rail `ti-layout-sidebar-right` dengan titik aktivitas 6px), menu ⋯ 250px berisi item K13 dengan ikon dan `kbd`/switch sesuai rencana, kartu Environment dengan baris folder + "Change…", baris Git (branch, pill "worktree", owner/repo, `#123` + titik CI), popover branch/worktree, dan keadaan "Connect GitHub". Tambah tombol `.ctl` untuk tiap keadaan (menu terbuka, popover Git terbuka, Git terhubung/belum, bukan repo, Mode Ask/Plan/Auto).
3. Render tiap keadaan terang + gelap dengan Playwright (node_modules di `D:\VSCode\Works-AI-Agent\apps\desktop` bila worktree belum install) ke `docs/status/uji-14b/p0-3/`.
4. Perbarui baris 0.3 di `docs/status/perbaikan-pasca-audit-14b.md` (hanya baris itu). Stage path eksplisit, commit `git -c user.name="RAFI RAHARJA" commit`, push, PR ke main dengan screenshot di body.
5. **Titik berhenti:** JANGAN merge; lapor ke main chat dengan nomor PR dan daftar PNG. Keputusan visual yang tidak tercakup rencana: tanya dulu (lewat laporan), jangan menebak.

## Latar (background)

Proyek Works (Electron + React + FastAPI + SQLite). Rencana perbaikan pasca-audit 14b disetujui pemilik 2026-11-06: `docs/design/rencana-perbaikan-pasca-audit-14b.md` di main (keputusan K1–K17, amandemen A1–A6). Mockup `docs/design/mockup-14b.html` = sumber kebenaran UI. Sub-phase 0.2 (kartu inline) sudah merge; pola revisi pemilik di sana: opsi bergaris terpisah, tanpa separator, kode bergaya editor. Sub-phase ini menggambar toolbar, menu ⋯, dan kartu Environment (termasuk baris Git K16) di seksi `side-chat` v3 sebelum implementasi P5/P6. Pemilik harus menyetujui screenshot sebelum merge. Bahasa Indonesia.
