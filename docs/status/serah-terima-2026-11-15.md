# Checkpoint main chat 14b-L (2026-11-15)
- Status: selesai (sebelumnya: menunggu pemilik (batch 3c-1 selesai; pindah akun Claude); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-15 sore (main chat 14b, Opus 5.5 medium, sesi `60483b07`; serah-terima akun, lihat §6)
- Branch / worktree: main chat di `D:\VSCode\Works-AI-Agent\.claude\worktrees\works-phase-14b-main-554320`; pembaruan ini di branch `fase-14b-l-checkpoint-2026-11-15b` (PR dokumen)
- Langkah terakhir selesai: gelombang 1–3b, CI-1, dan batch 3c-1 (L6.4 571, L4.3 572, L3.2 573) merge; tidak ada PR terbuka
- Langkah berikutnya: cek CI `main` merge 572/573; sisa 3c hanya setelah aba-aba pemilik
- Menunggu: aba-aba pemilik untuk sisa 3c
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
13. **Uji bertahap (pemilik, 2026-11-15, setelah laptop mati `VIDEO_TDR_FAILURE`):** semua pengujian dipecah menjadi fase kecil berurutan, tidak paralel. Urutan: tes yang diubah per berkas, lalu vitest per folder (`src/lib`, `src/components`, `src/routes`, ...) dengan `--maxWorkers=2`; suite penuh diserahkan ke CI. Uji Electron per skenario, satu jendela sekali jalan. Hasil tiap fase dicatat di laporan dan di-commit+push. Brief sesi wajib menulis fase uji ini.
14. **Watcher `automerge.sh`** sejak 2026-11-15 hanya merge bila `ci-ok` pass atau PR tanpa cek sama sekali. Versi lama ("tanpa pending") me-merge PR 586 saat merah karena job `ci-ok` belum terdaftar.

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

## 6. Sesi kedua 2026-11-15 (batch 3c-1) dan pindah akun
Pemilik: "Lanjutkan semua pekerjaan", lalu memilih batch kecil 3c-1 (3 sesi, Sonnet medium) untuk menguji CI-1, lalu "setelah tiga pekerjaan ini selesai stop dulu".

| Sub-phase | PR | Keadaan | Keputusan pemilik |
|---|---|---|---|
| Brief 3c-1 | 570 | ☑ merge `9236b835` | |
| Checkpoint pagi | 569 | ☑ merge `2e6102e9` | |
| L6.4 Peringatan Auto ke `app_settings` | 571 | ☑ merge `5ec93301` | merge saat hijau (tanpa keputusan visual) |
| L4.3 Keadaan kosong `#/pair` | 572 | ☑ merge `cb5c7581` | ikuti mockup: h3 "Pair this device" + Back 12 px ber-ikon panah; `EmptyState` (L2.6) mendapat prop `title` opsional supaya urutan ikon, h3, teks; h3 15 px (`text-headline`, mockup 17 px, skala token hanya 15/20) |
| L3.2 Alias section Settings | 573 | ☑ merge `5dfe7b69` (13 tes Electron diganti ke `Ctrl+N`) | fallback section tak dikenal = pane pertama (Chat); baris `Ctrl+Shift+O` di `apple-design.md` dihapus; **izin merge sudah diberikan** ("Ya, merge 573") |

### PR 573: yang harus dilakukan akun baru
- CI gagal dua kali (run 43684738505, job `ui-desktop`) di `npm run test:activity-interaksi` (apps/desktop): 90/96; tiga uji sama di kedua percobaan: "narasi memutus grup: teks, grup, teks, grup", "setelah selesai urutan narasi dan grup tetap", "baris reasoning ada di posisinya (di atas teks, offset 0)". Diff 573 hanya menghapus `useShortcut("mod+shift+o")` dan alias `section=keys`, jadi hubungannya belum jelas.
- Sesi [L3.2](#local_3b74dd02-59e1-44ff-8079-0458b19863d5) (`local_3b74dd02-59e1-44ff-8079-0458b19863d5`, branch `fase-14b-l3-2-alias-section`) diminta: `git merge origin/main`, jalankan `test:activity-interaksi` lokal di branch-nya dan di `origin/main`, lalu lapor (goyah / akibat 573 / sudah rusak di main). Head PR terakhir terlihat `8c11c752` (3 commit). Sesi ini terikat akun lama; di akun baru, buka sesi baru dengan brief `docs/status/penugasan/p14bl-l3-2-alias-section.md` + catatan ini bila sesi lama tidak bisa dipakai.
- Bila hasilnya "goyah" atau "sudah rusak di main": jangan ubah 573; rusak di main = sub-phase perbaikan terpisah (tanya pemilik). Bila "akibat 573": perbaiki di 573.
- Merge 573 hanya bila `ci-ok` hijau; watcher: `bash docs/serah-terima/skrip-main-chat/automerge.sh 573` (latar) **setelah** cek CI terdaftar.

**Diagnosis (sesi L3.2, sore):** akar = 13 tes `apps/desktop/test/*.mjs` membuka chat baru dengan `Ctrl+Shift+O` (`code: "KeyO"`), shortcut yang dihapus 573 (mis. `activity-interaksi.mjs:218` `newChat()`). `origin/main` 96/96 lulus; branch 573 90/96. Keputusan pemilik: perbaiki di PR 573 (ganti ke `Ctrl+N`/`mod+n`, atau klik New chat bila CDP tidak memicu `Ctrl+N`). Sesi L3.2 sedang mengerjakan; setelah push, cek `ci-ok` lalu merge (izin sudah ada).

### CI `main`
- Run merge 568 (43677207166) merah dua kali: percobaan 1 job backend dibatalkan di menit ±10 (kemungkinan proses dimatikan saat pembersihan `supervisor.process`); percobaan 2 gagal `test_pdf_isolation ... test_pdf_endpoint_returns_a_real_pdf_and_docx_is_unaffected` (`AssertionError: 504 != 200`, backend 32 menit di mesin sibuk). Dugaan goyah karena beban; belum terbukti.
- Run merge 571 (43685894761) **hijau** dengan tes penuh, jadi kegagalan run 568 dianggap goyah. Run merge 572 (43686118191) masih berjalan saat serah-terima; akun baru memeriksanya.

### Aturan tambahan sesi ini
- `automerge.sh` me-merge PR "no checks reported" seketika. Setelah push baru ke PR, cek CI bisa belum terdaftar beberapa detik: jalankan watcher hanya setelah `gh pr checks N` menampilkan `changes`.
- Tes goyah di CI saat mesin dibebani sesi + Electron: `eslint-rules.test.ts` "raw palette colors are errors" (timeout 30 dtk; lulus saat rerun), `test_pdf_isolation` (504). Rerun sekali dulu sebelum menyalahkan PR.
- Sesi yang mengakhiri giliran sebelum push ("menunggu vitest selesai"): kirim pesan "lanjutkan sampai push dalam satu giliran".
- Pesan ke sesi bisa "not delivered within 20s"; pesan tetap antre dan diambil saat sesi aktif.
- Penyimpangan visual kecil yang dilaporkan sesi tetap ditanyakan ke pemilik, dengan tangkapan layar (pemilik memilih "Tambah slot judul" setelah melihat opsi).

### Sisa 3c (belum dimulai; tunggu aba-aba pemilik)
L3.3, L3.5–L3.15, L4.2, L4.4–L4.8, L5.1/L5.2/L5.4/L5.5/L5.7, L6.1–L6.3, L6.5, L7.2–L7.4. Usulan batch berikut (belum disetujui): L3.3 nama ramah, L5.1 ringkasan giliran (Electron), L5.7 buka berkas dari kartu Output (Electron, tinjauan keamanan). `routes/chat.tsx` dipegang bergantian: L4.2, L6.1, L6.2 tidak paralel satu sama lain. Keputusan teks deskripsi tool (sisa L2.2) dibutuhkan sebelum L3.5.

### Lokal
- Worktree sesi 3c-1: `D:\VSCode\Works-AI-Agent\.claude\worktrees\` (cabang `claude/fase-14b-l3-2-alias-section-*`, `claude/fase-14b-l4-3-pair-kosong-*`, `claude/fase-14b-l6-4-auto-warning-*`). 571/572 merge: worktree-nya aman dihapus (`git worktree remove`, tanpa `--force`) setelah dicek bersih. 573 disisakan.
- Memori Claude disalin ke `docs/serah-terima/memori-claude/` (versi 2026-11-15). Akun baru: salin isi folder itu ke `C:\Users\<user>\.claude\projects\D--VSCode-Works-AI-Agent\memory\` bila memori kosong.
- Skrip watcher: `docs/serah-terima/skrip-main-chat/automerge.sh`.

## 7. Akun baru 2026-11-15 sore–malam (batch 3c-2, 3c-3)
PR 573 merge dan CI main 571–573 hijau. Pemilik: "Lanjutkan Sisa gelombang 3c".

| Batch | PR merge | Catatan |
|---|---|---|
| Brief 3c-2 | 577 `0441e557` | |
| 3c-2 | 578 L4.2, 579 L3.3, 580 L7.4, 581 L6.5, 582 L5.1 | keputusan pemilik tercatat di tabel `rencana-14b-lanjutan.md` |
| Brief 3c-3 | 583 `d95f6816` | |
| 3c-3 | 584 L3.8, 585 L3.6, 586 L6.1, 587 L6.3, 588 L4.7a | izin pemilik "merge semua yang hijau", kecuali keputusan desain UI (tetap ditanyakan dengan tangkapan layar) |
| Perbaikan | 590 L6.1b `9650a846` | 586 ter-merge saat CI merah oleh watcher lama; muat ulang `?c=` membersihkan parameter sebelum percakapan dimuat (`activity-interaksi.mjs` 93/100 di main) |
| Dokumen | 589 | aturan §3 no. 13 (uji bertahap) dan no. 14 (watcher wajib `ci-ok` pass) |

- T-11 (`chat-slash-hint.test.tsx` gagal di CI 584–587): lulus sendiri 4/4, waktu tidak berubah sebelum/sesudah 584/586, tanpa impor eager baru. Kesimpulan: goyah karena beban mesin (runner CI di laptop yang sama). Tanpa perubahan kode; laporan di branch `claude/fase-14b-t11-slash-hint-169bad` (tidak di-merge).
- Laptop pemilik mati (`VIDEO_TDR_FAILURE`) sekitar 10:00 UTC saat beberapa sesi + 4 runner CI berjalan; run main 588 terputus lalu di-rerun. Sejak itu berlaku aturan §3 no. 13.
- Pemilik membuka batas jumlah sesi worktree paralel; batas uji Electron bersamaan tetap 3.
- Batch 3c-4 (L3.7a 592, L3.11 593, L5.4 594, L3.15 595, L5.2 596) merge, CI main hijau. Keputusan pemilik: semua rekomendasi; PDF Export ditunda. Berikutnya: brief batch berikutnya atas aba-aba pemilik.
