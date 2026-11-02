# Sesi pra-eksekusi untuk semua rencana 14b yang belum dikerjakan

Status: **hanya rencana, tanpa kode.** Dibuat 2026-11-03 atas permintaan pemilik. Berlaku untuk setiap sub-fase 14b yang belum punya kode, ditambah 14b.17 (Appearance dan Notifications) dan 14b.QF (tindak lanjut laporan uji).

Sumber isi sub-fase tetap [rencana-14b.md](rencana-14b.md) (§7) dan [rencana-14b-17.md](rencana-14b-17.md). Dokumen ini hanya menambahkan **tiga sesi wajib sebelum eksekusi** dan daftar apa yang diperiksa di tiap sub-fase. Temuan sumbernya: [laporan-uji-14b-16-2-5-6](../status/laporan-uji-14b-16-2-5-6.md).

## 1. Tiga sesi wajib sebelum eksekusi

Urutan tetap: **Sesi A (audit) → Sesi B (pengujian dasar) → Sesi C (plan pengerjaan) → eksekusi.** Eksekusi tidak boleh dimulai bila salah satu sesi belum selesai. Ketiganya tidak mengubah kode produk; hasilnya hanya dokumen dan skrip uji di cabang `fase-14b-<id>-pra`.

| Sesi | Tujuan | Masukan | Pekerjaan | Keluaran (di repo) | Selesai bila |
|---|---|---|---|---|---|
| **A. Audit** | Pastikan rencana masih cocok dengan kode `main` sekarang | `origin/main` terbaru, bagian sub-fase di rencana, laporan uji | Grep ulang semua berkas dan lokasi yang disebut irisan (aturan kerja §2.8); cocokkan klaim "ada/belum ada"; cek dampak PR yang sudah di-merge sejak rencana ditulis; cek konflik dengan sub-fase lain yang menyentuh berkas sama; cek dependensi (kolom Butuh) dan keputusan pemilik yang berubah; catat ID baru `N14b-<n>` untuk temuan | `docs/status/pra-<id>-audit.md`: tabel klaim (VALID / BERUBAH / SUDAH / SALAH) + bukti `file:line`, daftar perubahan rencana yang diusulkan | Setiap irisan berstatus valid atau sudah diusulkan perbaikannya; pemilik menyetujui perubahan rencana bila tujuan atau dampak berubah (§8 kontrol perubahan) |
| **B. Pengujian dasar** | Dapatkan bukti "merah" dan baseline sebelum kode berubah | Hasil Sesi A, seed `seed_ui_audit.py`, alat `test:ui-sweep`, harness uji interaksi | Jalankan suite yang ada (vitest UI, offline backend, `test:ui-sweep --tier quick`) dan catat angka dasar; tulis atau perluas skenario uji interaksi Electron (terang dan gelap, 1280x800, 720x800, 720x600, semua keadaan seed) dan sapuan untuk **perilaku yang akan dibangun**, lalu buktikan skenario itu gagal di kode sekarang; tambahkan data seed yang kurang (lihat kolom "Data seed" §3); verifikasi tema terang benar-benar terpasang | `docs/status/pra-<id>-uji.md` (angka dasar, daftar skenario, bukti merah) dan skenario di `apps/desktop/test/` hanya bila rencana mengizinkan perubahan alat | Skenario merah terbukti dan bisa diulang; baseline vitest/offline/sapuan tercatat; tidak ada kegagalan baru yang tak dikenal di `ui-sweep-known.json` |
| **C. Plan pengerjaan** | Pecah sub-fase menjadi irisan yang bisa dikerjakan Sonnet tanpa menebak | Hasil Sesi A dan B | Tetapkan urutan irisan, berkas per irisan, tes per irisan (tes merah dulu), perintah gerbang, risiko dan titik BERHENTI, dokumen yang wajib diperbarui (PLAN §0.4), cabang dan worktree, perkiraan durasi sapuan; tentukan apa yang **tidak** dikerjakan; cantumkan pertanyaan terbuka untuk pemilik | `docs/status/pra-<id>-plan.md` dan baris sub-fase di `docs/PLAN.md` diperbarui | Pemilik menyetujui plan; setiap irisan punya tes merah, "selesai bila", dan batas berkas; status kerja `docs/status/fase-14b.md` menunjuk plan itu |

Aturan bersama:
- Satu sesi = satu sesi kerja dan satu commit dokumen. Sesi A dan B boleh digabung dalam satu cabang bila sub-fasenya kecil, tetapi keluarannya tetap dua berkas.
- Opus mengerjakan Sesi A dan C (audit dan perencanaan); Sesi B boleh Sonnet. Implementasi tetap Sonnet.
- Kirim PushNotification di akhir tiap sesi; **BERHENTI** di akhir Sesi C untuk persetujuan pemilik.
- DB nyata (`%APPDATA%\Works`) tidak pernah dibuka; seluruh uji memakai `WORKS_DATA_DIR` sementara. Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment` dan Supabase MCP.
- Uji Electron wajib memverifikasi tema terang dan gelap benar-benar terpasang (lihat T16-1 di laporan uji) dan tidak boleh memakai data produksi.
- Bila Sesi A menemukan bahwa rencana salah pada tujuan atau dampak (bukan hanya lokasi), BERHENTI dan minta keputusan sebelum Sesi B.

## 2. Gerbang tambahan setelah eksekusi

Tidak diganti: gerbang sub-fase di rencana-14b §3.2 tetap berlaku. Tambahan dari laporan uji:
1. Uji interaksi Electron nyata untuk sub-fase UI (klik, papan ketik, alur gagal), bukan hanya sapuan geometri.
2. Audit DOM global (berat huruf 500/700, radius, `var(--x)` tak terdefinisi, kontras teks ≥ 4,5:1 termasuk tema gelap, target klik ≥ 24 px, `<select>` mentah) dijalankan pada semua halaman dan pane yang disentuh. Audit kontras tema gelap harus memakai normalisasi warna lewat canvas (alat lama gagal membaca `oklab()`).
3. Bandingkan screenshot terang dan gelap dengan bagian mockup yang sesuai dan tulis tabel selisih di PR.

## 3. Daftar sub-fase yang belum berkode dan fokus tiap sesi

Kolom "Data seed" adalah data yang harus ditambahkan ke `seed_ui_audit.py` pada Sesi B bila belum ada. Urutan baris mengikuti kolom Langkah rencana-14b §5.

| Sub-fase | Fokus Sesi A (audit) | Fokus Sesi B (pengujian dasar) | Data seed | Catatan untuk Sesi C |
|---|---|---|---|---|
| **14b.QF** tindak lanjut laporan uji | Verifikasi tiap temuan T6-1…T6-8, S2-1…S2-6, R5-1…R5-6 masih berlaku di `main`; kelompokkan menurut sub-fase penutup | Skenario merah: kontras tombol primer/pil destruktif terang, Esc popover Explain, tinggi chip filter, kontras tema gelap (alat canvas) | checkpoint, tugas latar, sumber web, `origin_channel` non-desktop | Temuan yang bukan perbaikan cepat dipetakan ke sub-fase di bawah (T6-3 → 4/14, T6-5 → 4g/13d, S2-2 → 12e, R5-3/R5-4 → 14b.T) |
| **14b.10a** composer dan pesan | Cek `chat-composer.tsx`, `chat-user-message.tsx`, `chat-actions.tsx`, penghapusan like/dislike (endpoint, migrasi, telemetri); T6-4 (serif belum dipakai) | Interaksi composer (kirim, stop, antre, model picker, suara), aksi hover pesan, serif terpasang; bukti merah: jawaban masih Inter, like/dislike masih ada | pesan panjang, lampiran, cabang/versi | Migrasi drop feedback butuh nomor migrasi berikutnya (periksa saat itu) |
| **14b.10b** blok konten | 10 artifact di `chat-artifact-*`, `WebAppFrame`, `B3f source`; audit sandbox iframe | Snapshot dan sapuan `w3`/widgets; web-app timeout; tinjauan keamanan iframe | seed widgets W1–W6 (ada), web-app galat/lambat | Tinjauan keamanan wajib sebelum merge (iframe) |
| **14b.10c** side chat dan Chapters | Pin tunggal vs daftar tab (B3b), kolom < 860 px, ekspor | Interaksi tab, Ctrl+;, Ctrl+W, Esc; bukti merah: hanya satu pin | beberapa side chat, chapter | Endpoint lama dihapus: cek konsumen |
| **14b.9** activity stream | B4a/B4d frame sudah ada di backend? cek `tool_activity` konsumsi di `chat-sse.ts`; `ChatActivityStrip` dihapus | Sapuan `activity-stream`; reconnect, stop, izin, ringkasan giliran | giliran 12 tool campuran, gagal shell, izin terjawab | Salah satu sub-fase terbesar: pecah per irisan 9a–9g |
| **14b.3** landing dan onboarding | `setup-page.tsx`, `lib/setup-flag.ts`, banner, `#/pair` | Alur tanpa kunci, tema terang/gelap | data dir tanpa kunci | — |
| **14b.4** Settings modal | `routes/settings.tsx` deep link, fokus modal, < 900 px; adopsi Switch/Select (T6-3) | Interaksi tiap pane (buka/tutup/Esc/fokus kembali), 720 px per pane | semua pane berisi data | Tinjau pane Remote/Desktop di Electron |
| **14b.13** pencarian dan filter | `ToolList`, `ListToolbar`, Catalog 143 item | Skenario 113 tool, 143 katalog; bukti merah S7.1/S7.3/P3.2 | `fake_mcp_server.py`, katalog 143 | — |
| **14b.14** Settings yang mudah | IPC `dialog.showOpenDialog` (keamanan), `Switch`/`Select` adopsi, reorder, `PromptDialog` (T6-7) | Uji PathPicker di Electron, reorder keyboard, Undo | MCP berenv, kunci, model | Tinjauan keamanan IPC wajib |
| **14b.11** Skills & tools, Inbox, Knowledge, Tasks | Peta halaman; duplikasi form MCP | Interaksi tiap halaman; memori ratusan; workflow editor | memori ratusan, workflow berlangkah | — |
| **14b.15** identitas dan kartu subagen | B4b event subagen, B3e ikon/tint | Dua run paralel, stop satu, reduced motion | dua subagen paralel | — |
| **14b.12** state, galat, notifikasi | `describeError`, skeleton riwayat (S2-2), Toaster, jalur notifikasi OS | Alur galat 422/jaringan, backend offline, toast terang/gelap | respons galat tersimulasi | Tumpang tindih dengan 14b.17 (notifikasi): tentukan kepemilikan di Sesi C |
| **14b.7** loader logo dan splash | Path W di `icon.svg`, splash `theme.mjs`/`csp.mjs` | Build `win-unpacked`, tanpa kilatan, reduced motion | — | Uji manual build |
| **14b.8** motion dan kinerja | Token motion, framer, virtualisasi M7.1 | Skenario `long-300` (< 5.000 node), frame/long task | seed 300 pesan (ada) | Ukur di build produksi |
| **14b.17** Appearance dan Notifications | Semua klaim di [rencana-14b-17.md](rencana-14b-17.md) §2 (kode sekarang: `lib/theme.ts`, `lib/text-size.ts`, `chat-composer.tsx`); keputusan K-a…K-i, terutama K-h (Shiki: ukuran paket, CSP, streaming) dan K-i (skala UI) | Skenario merah `chat-width`, `text-size`, `ui-size`, `code-size`, `reduced-motion`; benchmark ukuran paket Shiki | pesan dengan kode 32 bahasa, notifikasi tertunda | Pengecualian dependensi `shiki` dicatat di PLAN; urutan 17a–17l dan K-i = irisan 17b2 |
| **14b.R** rilis 1.10.0 | Daftar uji manual gabungan semua sub-fase; nomor versi dan CHANGELOG | Sapuan penuh `--scope all` (terang+gelap, skala 1 dan 1,25, `--fullscreen`) | — | Prosedur PLAN §7.2; penerbitan oleh pemilik/izin tetap R2 |

## 4. Cara memakai dokumen ini

1. Pilih sub-fase berikutnya sesuai urutan rencana-14b §5.
2. Jalankan Sesi A, lalu B, lalu C untuk sub-fase itu (satu cabang `fase-14b-<id>-pra`, satu PR dokumen bila diminta).
3. Setelah pemilik menyetujui Sesi C, eksekusi mengikuti siklus rencana-14b §3 dan plan dari Sesi C.
4. Setelah merge, perbarui `docs/status/fase-14b.md` dan baris 14b di `docs/PLAN.md`.

Sesi pra-eksekusi boleh dikerjakan untuk beberapa sub-fase sekaligus selama sub-fase yang bergantung tidak dieksekusi lebih dulu, tetapi Sesi A wajib diulang bila `main` berubah pada berkas yang sama sejak audit.
