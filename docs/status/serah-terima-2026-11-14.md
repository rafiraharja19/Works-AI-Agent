# Serah-terima ke akun Claude lain (2026-11-14)
- Status: menunggu pemilik
- Diperbarui: 2026-11-14 (main chat 14b, Opus 5.5 medium, sesi `f3f9c984`)
- Branch / worktree: main chat di `D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-14b-works-lanjutan-15334e`. Dokumen ini ada di branch `fase-14b-serah-terima-2026-11-14` (PR dokumen; perlu OK pemilik untuk merge)
- Langkah terakhir selesai: gelombang 1 masukan demo ulang merge (11.2o #496, 11.2s #497, 11.2p #498); brief gelombang 2 merge (#499)
- Langkah berikutnya: selesaikan gelombang 2 (PR 500, 501, 502), lalu gelombang 3 (11.2t0 → 11.2t1 ∥ 11.2t2), demo ulang ketiga 11.2u, laporan akhir 11.3
- Menunggu: izin merge pemilik untuk PR 500–502 (lihat §3 untuk celah yang harus ditutup dulu)
- Rencana disetujui: [rencana-p11-2-perbaikan.md](../design/rencana-p11-2-perbaikan.md) (P1–P16, sub-phase 11.2b–11.2u), induk [rencana-perbaikan-pasca-audit-14b.md](../design/rencana-perbaikan-pasca-audit-14b.md)
- Bahan: [penugasan/README.md](penugasan/README.md) (209 brief), [../serah-terima/skrip-main-chat/](../serah-terima/skrip-main-chat/) (skrip), [../serah-terima/memori-claude/](../serah-terima/memori-claude/) (salinan memori 2026-11-14)
- Aturan khusus alur: §6 di bawah, ditambah serah-terima [11-11](serah-terima-2026-11-11.md) dan [11-08](serah-terima-2026-11-08.md)

## 1. Cara melanjutkan (akun baru, urutan wajib)
1. Baca `CLAUDE.md` di akar repo: aturan main chat vs worktree, model/effort, commit, larangan.
2. Jalankan `bash scripts/status-kerja.sh` (papan kerja dari semua branch).
3. Baca dokumen ini sampai habis. Prosedur dasar ada di [serah-terima-2026-11-08.md](serah-terima-2026-11-08.md) ("Prosedur kerja main chat", "Perintah penting", "Jebakan") dan perubahannya di [serah-terima-2026-11-11.md](serah-terima-2026-11-11.md).
4. Baca baris 11.1–11.3 di tabel [perbaikan-pasca-audit-14b.md](perbaikan-pasca-audit-14b.md). Bila bertentangan dengan git, percayai git: `gh pr list --state all --limit 15`.
5. Baca [rencana-p11-2-perbaikan.md](../design/rencana-p11-2-perbaikan.md) bagian "Masukan demo ulang (11.2m–11.2u)": keputusan P10–P16 dan tabel sub-phase.
6. Memori Claude lokal: `C:\Users\user\.claude\projects\D--VSCode-Works-AI-Agent\memory\` (terbaca dari akun lain di komputer yang sama). Salinannya ada di [../serah-terima/memori-claude/](../serah-terima/memori-claude/).

## 2. Peta progres P11 (per 2026-11-14)
| Bagian | Keadaan | Bukti |
|---|---|---|
| 11.1 gerbang mockup (11.1–11.1o) | merge | PR 445–469 |
| 11.2 demo pertama + audit 11.2a + perbaikan 11.2b–11.2l (P1–P9) | merge | PR 470–491 |
| 11.2k demo ulang + daftar uji | merge | PR 492; [daftar-uji.md](uji-14b/p11-2/daftar-uji.md) |
| Masukan demo ulang (7 butir, 6 foto) + audit 11.2m | merge | PR 493, 494; [masukan](../design/foto-11-2-pemilik-b/masukan.md), [laporan](uji-14b/p11-2m/laporan.md) |
| Keputusan P10–P16 + rencana 11.2n–11.2u | merge | PR 495 |
| Gelombang 1: 11.2o terminal, 11.2s toggle sidebar, 11.2p kolom rail | merge | PR 496 `30210ab9`, 497 `be6d3b12`, 498 `eab5ca4c` |
| Gelombang 2: brief | merge | PR 499 `cbe45904` |
| Gelombang 2: 11.2q tombol Settings `sm` | **PR terbuka**, CI hijau | [PR 500](https://github.com/rafiraharja19/Works-AI-Agent/pull/500) |
| Gelombang 2: 11.2n teks kosong Sources | **PR terbuka**, CI berjalan saat ditulis | [PR 501](https://github.com/rafiraharja19/Works-AI-Agent/pull/501) |
| Gelombang 2: 11.2r tombol jendela redup | **PR terbuka**, CI berjalan saat ditulis | [PR 502](https://github.com/rafiraharja19/Works-AI-Agent/pull/502) |
| Gelombang 3: 11.2t0, 11.2t1, 11.2t2 (Tasks/Knowledge bergaya Settings) | belum; brief belum ditulis | rencana P12, P13; audit 11.2m butir 4 |
| 11.2u demo ulang ketiga | belum; brief belum ditulis | rencana |
| 11.3 laporan akhir, lalu gerbang §3.6 / [rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md) | belum | rencana induk |

## 3. Celah yang harus ditutup sebelum merge gelombang 2
Semua dilaporkan sesi; main chat belum memverifikasinya sendiri.
- **PR 501 (11.2n):** 2 cek di `apps/desktop/test/p6-5-sources-interaksi.mjs` gagal (latar hover/terpilih pada pemilih jawaban). Sesi menyebutnya tidak terkait dan belum membandingkannya dengan `main`. **Dugaan main chat:** tes basi sejak 11.2b (P1 menghapus semua sorotan kotak jawaban). Bandingkan dengan `main`; bila memang basi, perbarui tes sesuai P1, jangan dilonggarkan. Kalimat teks kosong dan bentuk aksi sudah dipilih pemilik lewat sesi (opsi 1 di kedua pertanyaan): "Web search is off…" + tautan "Add Tavily key".
- **PR 502 (11.2r):** foto `PrintWindow` untuk pratinjau layar penuh (diagram/berkas) dan lightbox belum diambil (hanya uji unit); brief memintanya. Lapisan `bg-(--overlay)` di `routes/chat.tsx:926` (overlay sidebar sempit) tidak ikut dihitung karena tidak menutupi strip. Tidak ada pertanyaan pemilik untuk ini.
- **PR 500 (11.2q):** 53 tombol jadi `size="sm"`, tes pengunci `size-buttons.test.ts`. CI hijau. Berkas status sub-phase belum diperbarui sesi (tidak wajib).
- Sesi gelombang 2 (Claude Desktop lokal di akun lama): 11.2n `local_788d6d65-7c1e-4df0-b4e9-bf2fd5492a72`, 11.2q `local_1903c9d7-de6e-4c9a-b4af-5b85b3e56928`, 11.2r `local_b6b71fbb-ac1e-4cca-a80f-00d5733a079c`. Bila akun baru tidak bisa memakai sesi itu, mulai sesi worktree baru di branch PR yang sama (`fase-14b-p11-2n-sources-kosong`, `fase-14b-p11-2r-tombol-jendela-redup`) dengan brief "tutup celah §3".

## 4. Urutan berikutnya
1. Tutup celah §3. Minta izin merge pemilik untuk 500, 501, 502 (berkas tidak beririsan; boleh merge urut tanpa `update-branch`, kecuali GitHub menyatakan konflik).
2. Tulis brief **11.2t0** (Sonnet high): pembungkus halaman Tasks/Knowledge, tab toolbar memakai segmented varian `pane`, skala teks P12, pemetaan `Card` → `PaneCard`/`Row`/`FormRow` P13 dengan contoh Reminders. Berkas: `routes/tasks.tsx`, `routes/knowledge.tsx`, `app-toolbar.tsx`, `ui/segmented-control.tsx`, `kit.tsx`, `reminders-tab.tsx`. Inventaris lengkap ada di laporan 11.2m butir 4. 11.2s (toolbar) sudah merge, jadi tidak ada lagi penghalang.
   - P12: skala sendiri, lebih besar dari Settings. Label/isi baris 14, deskripsi dan metadata 13, tombol baris 13, label tab 13, badge 12, judul kelompok 13/500. Tidak ada teks di bawah 12 px. **Settings tidak berubah.** Karena itu kit butuh varian/ukuran untuk halaman, bukan mengubah nilai bawaan `Row`.
   - P13: semua `Card` jadi `PaneCard` + `Row`/`FormRow`, judul kelompok di luar kartu, kartu tanpa latar 0,5 px, form berat `FormRow` selebar kartu, lebar isi tetap 768.
   - "Schedule" pemilik = tab **Scheduled** di halaman Tasks, bukan halaman tersendiri.
3. Setelah 11.2t0 merge: brief **11.2t1** (`components/tasks/*`) dan **11.2t2** (`components/knowledge/*`), Sonnet high, paralel.
4. Brief **11.2u** demo ulang ketiga: perbarui [daftar-uji.md](uji-14b/p11-2/daftar-uji.md) dengan butir P10–P16. Demo pemilik memakai `D:\VSCode\Works-demo-data` (`npm run demo:semua`). Sesi lain memakai `WORKS_DEMO_DIR` sendiri.
5. Masukan pemilik dari demo → audit (pola 11.2a/11.2m) → keputusan pilihan ganda → rencana → gelombang. Bila tidak ada masukan: 11.3 laporan akhir.

## 5. Keputusan pemilik periode ini (2026-11-14)
- P8 progres update di Settings › Desktop; teks diam "Works <versi> is up to date" setelah cek tanpa versi baru, "Works <versi>" bila belum pernah dicek.
- P9 ukuran Settings Small 760×520 / Medium 900×600 / Big 1100×760 di Appearance › General.
- Tooltip folder/terminal: "Open home folder" / "Open terminal in home".
- Penomoran: demo ulang = 11.2k (11.2j = progres update).
- P10–P16 (jawaban Q1–Q7 audit 11.2m) di rencana. Kata kunci: Sources hanya web search; kolom geser seperlunya; Tasks/Knowledge skala sendiri lebih besar; semua tombol Settings `sm`; tombol jendela redup di semua modal + pratinjau + lightbox; toggle sidebar dihapus ≥900 px, tetap <900 px.
- Pemilik akan melanjutkan dengan akun Claude lain (2026-11-14).

## 6. Prosedur yang berubah atau ditegaskan sejak 11-11
- **Setiap keputusan visual atau pilihan ditanyakan ke pemilik** ("TANYA KEPADA SAYA UNTUK SETIAP KEPUTUSAN VISUAL ATAU KEPUTUSAN MEMILIH PILIHAN"): `AskUserQuestion` pilihan ganda, maksimal 4 pertanyaan per panggilan, opsi rekomendasi pertama bertanda "(Rekomendasi)". Sesi worktree juga berhenti dan bertanya.
- **Merge hanya dengan izin eksplisit pemilik per PR** (mis. "Ya, merge 497"), saat PR OPEN + CLEAN + semua check SUCCESS, `gh pr merge --merge`. Mode otomatis pernah menolak merge yang tidak diminta. PR dokumen saja tidak punya check CI (paths-ignore); merge setelah OK pemilik.
- **`main` lokal di checkout utama basi** (`D:\VSCode\Works-AI-Agent` ada di `main` lama). Worktree sesi baru terpotong dari situ. Tiap prompt sesi menyertakan: "`git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri". Brief yang belum merge dibaca dengan `git show origin/<branch-brief>:docs/status/penugasan/<nama>.md`.
- **Pesan ke sesi** (`mcp__ccd_session_mgmt__send_message`) sering melapor "not delivered within 20s", tetapi tetap diproses kemudian. Jangan kirim ulang; tunggu catatan sesi.
- **Menunggu CI tanpa merge:** `gh pr checks N --watch --interval 30` sebagai perintah latar.
- **Laporan sesi = klaim, bukan bukti.** Baca `docs/status/uji-14b/<id>/laporan.md` di branch PR (`git show origin/<branch>:…`) sebelum melapor ke pemilik. Cari bagian "Belum", "Tidak dicek", "gagal".
- **Tes Electron harus membuktikan hasil, bukan keberadaan.** 11.2i lolos walau terminal tertutup sendiri karena tes hanya memeriksa proses muncul. 11.2o menambah cek "masih hidup 8 detik".
- Masukan bernomor + foto: nomor N = foto ke-N; bila jumlah foto ≠ jumlah butir, susun pemetaan dan minta konfirmasi pemilik dulu (contoh: [foto-11-2-pemilik-b/masukan.md](../design/foto-11-2-pemilik-b/masukan.md)).

## 7. Yang perlu dicek akun baru
- Branch dokumen main chat yang belum merge: `fase-14b-serah-terima-2026-11-14` (dokumen ini + tabel status + skrip). Branch lama `fase-14b-p11-2m-masukan`, `fase-14b-p11-2n-rencana`, `fase-14b-p11-2-gel2-brief` sudah merge.
- Worktree sesi selesai menumpuk di `D:\VSCode\Works-AI-Agent\.claude\worktrees\` (±220). Bersihkan hanya yang aman (PR merge, bersih, tanpa kerja belum di-push, tanpa sesi berjalan) dengan `git worktree remove` tanpa `--force`; laporkan sisanya ke pemilik.
- Folder demo: `D:\VSCode\Works-demo-data` (milik pemilik), `D:\VSCode\Works-demo-data-p11-2m` (audit 11.2m). Jangan dihapus tanpa izin.
- Runner CI self-hosted (`CI_RUNNER=self`) hanya dinyalakan/dimatikan pemilik. Kegagalan "runner has received a shutdown signal" bukan tes.
- Item pemilik lama yang masih terbuka: penilaian toast OS 9.15; unggah manifes katalog bertanda (10.8); T-n untuk `test_pdf_isolation` bila gagal lagi; R1 ruang kosong bawah viewport.

## 8. Aturan pemilik (ringkas)
- Tanya pemilik untuk setiap keputusan visual atau pilihan (pilihan ganda, rekomendasi pertama). Mockup `docs/design/mockup-14b.html` sumber kebenaran, kecuali pemilik memutuskan lain (P1, P4, P11 mencabut bagian mockup).
- Merge hanya dengan izin pemilik + CI hijau. Jangan push ke `main` langsung, jangan force push.
- DB nyata tidak disentuh (`WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sementara). Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`; jangan pakai Supabase MCP. Jangan hapus berkas di C: tanpa izin. Kunci pribadi 10.8 tidak dicetak/di-commit.
- Tes goyah diperbaiki lewat T-n, tidak pernah dilonggarkan.
- Main chat Opus medium hanya merencanakan, menulis brief, memeriksa, dan merge atas izin. Implementasi/audit di sesi worktree Sonnet (`claude-sonnet-5-5`, medium; high untuk Electron/IPC/audit), konteks fresh, satu sub-phase = satu branch = satu PR.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF. Balas pemilik dalam bahasa Indonesia, ringkas.
