# Checkpoint main chat 14b-L (2026-11-15)
- Status: menunggu pemilik
- Diperbarui: 2026-11-15 (main chat 14b, Opus 5.5 medium, sesi `60483b07`)
- Branch / worktree: main chat di `D:\VSCode\Works-AI-Agent\.claude\worktrees\works-phase-14b-main-554320`; dokumen ini di branch `fase-14b-l-checkpoint-2026-11-15` (PR dokumen)
- Langkah terakhir selesai: gelombang 1, 2a, 2b, 3a, 3b dan CI-1 merge (PR 532–568); tidak ada PR terbuka
- Langkah berikutnya: gelombang 3c (sisa L3–L7) setelah aba-aba pemilik; sisa gerbang P11 (demo ulang keempat, laporan 11.3)
- Menunggu: aba-aba pemilik untuk gelombang 3c
- Rencana disetujui: [rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md), urutan paralel [rencana-14b-l-paralel.md](../design/rencana-14b-l-paralel.md)
- Bahan: status alur [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (tabel sub-phase dengan PR + commit), brief [penugasan/README.md](penugasan/README.md) (256), laporan `docs/status/uji-14b-l/<id>/laporan.md`, skrip [../serah-terima/skrip-main-chat/](../serah-terima/skrip-main-chat/)
- Aturan khusus alur: §3 di bawah, ditambah serah-terima [11-14](serah-terima-2026-11-14.md), [11-11](serah-terima-2026-11-11.md), [11-08](serah-terima-2026-11-08.md)

## 1. Cara melanjutkan (sesi atau akun baru)
1. Baca `CLAUDE.md` di akar repo.
2. `bash scripts/status-kerja.sh` (papan kerja).
3. Baca dokumen ini, lalu tabel sub-phase di [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md) (status) dan bagian "Keadaan per 2026-11-15" + "Aturan gelombang" di [rencana-14b-l-paralel.md](../design/rencana-14b-l-paralel.md).
4. Cek git: `gh pr list --state open` (harus kosong per checkpoint ini) dan `gh run list --branch main --limit 3`.
5. Jangan mulai gelombang 3c sebelum pemilik menyuruh.

## 2. Yang selesai hari ini (PR merge, semua CI hijau)
| Kelompok | PR |
|---|---|
| Gerbang P11: P27 Tasku light, 11.2zb0, 11.2zb, 11.2zc | 532, 524, 527, 545 |
| L0 mockup L0.1–L0.8 | 521, 523, 526, 530, 534, 538, 543, 549 |
| L1 fondasi L1.1–L1.7 | 547, 546, 539, 556, 535, 544, 555 |
| L2 komponen L2.1–L2.10 | 536, 552, 553, 537, 541, 540, 558, 542, 554, 550 |
| Gelombang 3a/3b: L3.1, L3.4, L4.1, L5.3, L5.6, L7.1 | 559, 565, 560, 564, 566, 561 |
| Perbaikan `stage-app.mjs` (salin `subagent-icons.json`) | 563 |
| CI-1 percepat CI | 568 |
| Dokumen/brief | 533, 548, 551, 557, 562, 567 |

Keputusan pemilik per PR (visual/teks) tercatat di kolom "Beda tersisa" tabel status dan di laporan tiap sub-phase.

## 3. Aturan kerja terbaru (tambahan 2026-11-15)
1. **Gelombang:** gelombang berikutnya baru mulai setelah semua PR gelombang sebelumnya CI hijau dan merge, **dan** pemilik memberi aba-aba. Pemilik: "Sebelum lanjut ke phase berikutnya, tunggu hingga semua ci hijau dan merge dahulu" lalu "setelah semuanya hijau dan merge jangan mulai dulu CI-1".
2. **Izin merge per PR**, termasuk PR dokumen/brief. Classifier auto mode menolak `gh pr merge` tanpa izin eksplisit di giliran itu; jangan menggabungkan "buat PR + merge" dalam satu perintah.
3. **Keputusan visual/teks dari laporan sesi** (selisih radius/ukuran dari mockup, teks baru, elemen mockup yang tidak dibuat) ditanyakan ke pemilik sebelum PR itu masuk watcher (AskUserQuestion, rekomendasi pertama).
4. **`start_session` hanya di giliran yang diketik pemilik.** Giliran dari notifikasi latar atau pesan sesi lain ditolak aplikasi; jawaban AskUserQuestion di giliran otomatis juga tidak cukup. Siapkan brief, lalu minta pemilik mengetik "mulai".
5. **Brief sebelum sesi:** brief ditulis ke `docs/status/penugasan/p14bl-*.md` + baris indeks, PR dokumen. Bila PR brief belum merge, sesi membaca brief dengan `git show origin/<branch-brief>:<path>`.
6. **Maks. 3 sesi uji Electron bersamaan.** Sub-phase UI yang dipasang wajib uji Electron nyata terang + gelap; komponen yang belum dipasang (L2) cukup vitest.
7. **CI sejak CI-1 (PR 568):** path filter (PR UI saja tidak menjalankan backend, dan sebaliknya; berkas lintas lapisan memicu keduanya), job `ci-ok` sebagai satu-satunya sinyal, `cancel-in-progress` hanya untuk PR, push `main` menjalankan tes penuh. Di runner Windows jangan pakai `shell: bash` (memanggil stub WSL `C:\Windows\system32\bash.EXE`). Hook pre-push opsional: `cp .githooks/pre-push "$(git rev-parse --git-common-dir)/hooks/pre-push"`.
8. **Gagal CI:** rerun sekali; gagal kedua = baca log (`gh run view <run> --job <job> --log-failed`) dan kirim perbaikan ke sesi pemilik PR. Gagal nyata yang sering: aturan token UI (`text-sm`, radius arbitrer, `shadow-lg`, `bg-secondary`; `design-tokens.test.ts`) dan cincin fokus manual (`a11y-14-5-a.test.tsx`). Brief UI kini menyebut aturan ini.
9. **Bentrok PR:** sesi menjalankan `git merge origin/main` lalu push biasa; tanpa rebase dan force push (classifier menolak).
10. **Kuota sesi:** sesi bisa berhenti di "You've hit your 5-hour limit"; lanjutkan dengan pesan ke sesi setelah reset (minta cek `git status` + `git log origin/main..HEAD`).
11. **Proses sisa tes:** tes supervisor (`test_supervisor_host`) yang dijalankan sesi lokal bisa meninggalkan `python -m supervisor.process` dari venv checkout utama dan memicu bentrok port (`[Errno 10048]`) di CI (runner di mesin yang sama). Pemilik mengizinkan mematikannya (2026-11-15); jangan sentuh proses di `D:\actions-runner\...` (milik job CI berjalan).
12. **Batas API GitHub** 5.000/jam dibagi semua sesi; bila habis, `gh api rate_limit` lalu tunggu reset.

## 4. Lokal (di luar repo)
- Watcher merge: [skrip-main-chat/automerge.sh](../serah-terima/skrip-main-chat/automerge.sh) (salinan dari scratchpad sesi; cara pakai di README folder itu).
- Runner CI self-hosted: 4 runner online (`LENOVOLOQ15IRX9`, `-2`, `-3`, `-4`), `CI_RUNNER=self`. Hanya pemilik yang menyalakan/mematikan runner. Runner GitHub-hosted tidak tersedia (tagihan akun: "recent account payments have failed or your spending limit needs to be increased").
- Branch protection tidak terbaca (repo privat plan gratis, HTTP 403); tidak ada status check wajib.
- Worktree sesi 14b-L ada di `D:\VSCode\Works-AI-Agent\.claude\worktrees\` (satu per sub-phase); semua PR-nya sudah merge, aman dibersihkan dengan `git worktree remove` tanpa `--force` setelah dicek tidak ada perubahan belum di-commit (belum dilakukan).
- Memori Claude: `C:\Users\user\.claude\projects\D--VSCode-Works-AI-Agent\memory\` (aturan kerja pemilik saja; status kerja ada di repo).

## 5. Terbuka / menunggu pemilik
- Aba-aba gelombang 3c (daftar di rencana paralel).
- Teks deskripsi tool bawaan terkunci (26) dan tak ditawarkan (±22) untuk ToolList, sebelum L3.5.
- Demo ulang keempat P11 (temuan → L-G) dan laporan akhir 11.3.
- Median waktu CI sesudah CI-1 untuk PR satu lapisan belum terukur (isi di `docs/status/uji-14b-l/ci-1/laporan.md` setelah ada).
- L7.1: `npm run dist` (installer NSIS) belum dijalankan; dijalankan di L9.
