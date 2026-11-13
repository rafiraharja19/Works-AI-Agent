# 11.1h Activity chat ikut mockup: laporan

Tanggal 2026-11-13, Sonnet 5.5. Gerbang: `npm run gerbang:mockup -- --section chat-stream | chat-changes | activity-stream --state all` (1280/1712, terang+gelap, satu seksi per perintah; skrip tidak menerima daftar seksi). Konsol: 0 galat/crash di tiga seksi.

## Keputusan pemilik (2026-11-13, lewat main chat)
- **CS1:** ikuti `chat-stream` hanya selama giliran berjalan; sesudah selesai tetap grup + kartu accordion 7.1 (`activity-stream`). Catatan: seksi mockup `chat-stream` menandai dirinya usang (diganti `activity-stream`/K12), tetapi pemilik memilihnya untuk keadaan stream.
- **SG1:** dipindah ke 11.1i (rail; komponennya `inspector/subagents-card.tsx`, seksi mockup "Kartu subagen di Session rail"). Tidak disentuh di sini.
- **K3:** tidak dikerjakan; ikut `activity-stream`. Seksi `kartu-inline` keadaan `chatDiff` bertentangan dengan `activity-stream`, yang sendiri memuat kartu "Edited 1 file" dan baris "edited 1 file".
- **G5:** diselidiki, dicatat (di bawah). Seed tidak diubah.

## Beda → perubahan → bukti
| Beda | Perubahan | Bukti |
|---|---|---|
| CS1 | `ActivityGroup` dengan `streaming` merender `CompactActivity` (`activity-compact.tsx`): satu baris per tool (ikon, label progresif "Running a command…" lalu judul tool, chevron bila ada rincian; galat terbuka sendiri), tanpa grup dan kartu. Saat `streaming` berhenti, `ToolGroup` masuk tanpa animasi `activity-enter` agar tidak berkedip; grup mulai tertutup (satu langkah: baris-baris menyusut jadi satu header). | `chat-stream-awal-*-works.png` vs `*-mockup.png` (4 PNG pasang, 1280+1712 terang+gelap), `activity-stream-run-light-1280-works.png`, `chat-changes-done-light-1280-works.png` (giliran selesai tetap grup 7.1) |
| CC1 sisa | Judul tool `list_dir` = "Listed `<folder>` · N items" (N = baris `result_preview`; tanpa pratinjau, tanpa hitungan). Dipakai di baris ringkas dan kepala kartu grup (`listedCount` di `lib/activity/label.ts`, kunci i18n `act.title.listed`, `act.items.*`). Baris tampil di atas kartu Rencana selama giliran menunggu masih `streaming`. | vitest `activity-group.test.tsx` |
| K3 | Tidak dikerjakan (keputusan pemilik). | – |
| G5 | Lihat di bawah. | – |

## Beda tersisa
- Foto Works `awal` menampilkan "Listed D:\Docs · 1 item" (mockup 14 items) dan tanpa chevron: stream tiruan hanya memberi pratinjau 1 baris dan tool `read` tanpa isi tidak punya rincian (`hasCardBody`). Data, bukan UI. Mockup juga menampilkan "Loading skill pdf…" (tool skill tidak ada di stream tiruan).
- Seed tidak punya baris `list_dir` sebelum giliran Plan, jadi "Listed D:\Backup · 214 items" belum terlihat di `chat-changes-plan` (seed dilarang diubah di brief; 11.1e/11.2 bila perlu).
- Peralihan stream → selesai: baris-baris diganti header grup tertutup; tinggi berubah sekali (tidak ada kedip). Tidak diukur frame-per-frame; uji: vitest `peralihan stream → selesai` (tanpa `activity-enter`).

## G5: footer "Changed N files · View changes · Roll back" tidak tampil di `done`
Penyebab **data (seed)**, bukan UI. Footer (`ChatFileChanges variant="footer"`) hanya tampil bila checkpoint terbaru berstatus `changed`. `rollback._status` memberi `unavailable / folder_not_allowed` bila `permissions.resolve_path(path, "readwrite")` menolak. `seed_ui_audit.py` membuat berkas demo di `<data_dir>/demo-workspace` dan checkpoint-nya, tetapi tidak pernah mengizinkan folder itu, sehingga semua berkas `unavailable` dan `latestChanged` kosong. UI sendiri diuji `chat-file-changes-footer.test.tsx` (lulus). Catatan: ini kesimpulan dari kode; tidak dikonfirmasi dengan memanggil `/api/checkpoints` pada data gerbang. Perbaikan (bila diminta): seed mengizinkan `demo-workspace` (tidak dikerjakan; seed dilarang diubah).

## Uji
- vitest penuh: 177 file, 1335 lulus. `typecheck` dan `lint` @works/ui: 0 galat.
- Tes yang disesuaikan (kartu hanya sesudah giliran selesai): `activity-group.test.tsx`, `activity-gate.test.tsx`; baru: baris ringkas, chevron/galat terbuka, list_dir, peralihan tanpa animasi.
- Electron (`WORKS_DATA_DIR` sementara, terang+gelap oleh skripnya sendiri):
  - `chat-16-lanjut-interaksi`: 20/20 lulus tanpa perubahan.
  - `activity-interaksi`: sebelum perubahan tes **19/30 gagal** (regresi nyata dari CS1: tes memeriksa grup/kartu selama giliran masih berjalan, padahal pemilik memutuskan selama stream hanya baris ringkas). Setelah tes diselaraskan: **96/96 lulus**. Baseline `origin/main` tidak dijalankan karena penyebab kegagalan jelas dan disengaja (keputusan CS1), bukan bawaan.
  - Perubahan tes (`apps/desktop/test/activity-interaksi.mjs`): dua assert "grup berjalan..." dan "kartu shell terlihat" saat stream diganti assert baris ringkas (`[data-activity-compact]`, tanpa grup/kartu, baris galat terbuka dengan kode galat); frame `done` kini dikirim sebelum assert grup/kartu (label lampau, galat terbuka, kartu bertepi merah, Show all, narasi memutus grup TGTG, baris galat terbuka). Assert grup/kartu itu sendiri tidak dilonggarkan, hanya dipindah ke keadaan selesai; dua assert baru ditambah untuk keadaan stream. Dalam skenario narasi, token "Selesai." di akhir dihapus agar urutan akhir tetap TGTG.
- Pemeriksaan a11y: baris ringkas memakai `button aria-expanded` dan `ul aria-live=polite`; tidak diuji dengan pembaca layar.
