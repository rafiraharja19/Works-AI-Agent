# Fase 25b.21: Kartu aksi + pratinjau kode (irisan P8 audit 25b.13)
- Status: menunggu merge (PR ke `main`)
- Diperbarui: 2026-12-03 (sesi worktree, Sonnet 5.5)
- Branch / worktree: `fase-25b-21-aksi-pratinjau` di `D:/Works-AI-Agent/fase-25b-21-aksi-pratinjau`
- Keputusan pemilik (P-9, diteruskan main chat): opsi (a), dialog besar di dalam app dengan pratinjau yang sama. iframe `sandbox="allow-scripts"`, CSP sama, tanpa `allow-same-origin`, tanpa jaringan; SVG tetap `<img>`; komponen dialog rumah; hanya berkas UI; Esc menutup dan fokus kembali ke Open.
- Langkah terakhir selesai: P-6, P-7, P-9 diimplementasi dan diuji; bukti di `docs/status/komparasi/bukti/fase-25b-21/`.
- Langkah berikutnya: izin pemilik untuk merge setelah CI hijau.
- Menunggu: izin merge. Temuan skrip pratinjau (bawah) butuh keputusan pemilik bila mau diperbaiki.
- Rencana disetujui: `docs/design/rencana-fase-25-34.md` baris 25b.13; jawaban pemilik P-6, P-7, P-9 di laporan audit.
- Aturan khusus alur: pratinjau tetap sandbox tanpa `allow-same-origin` dan tanpa jaringan; berhenti di PR; jangan rilis.

## Hasil uji
- vitest `src/components`: 174 berkas / 1336 uji lulus. Sesudah perubahan terakhir: dua berkas uji yang disentuh + penjaga `design-tokens`, `controls-gate`, `primary-buttons` = 5 berkas / 164 lulus. Typecheck lulus.
- Electron `25b-8` (terang+gelap, 720/1280): 46 cek perilaku lulus.
- Electron `25b-12` (terang+gelap, 720/1280): semua cek perilaku dialog lulus.

## Selisih piksel yang masih ada (toleransi 0,5 px belum terpenuhi penuh)
- `25b-8`: warna kartu/badge/tombol Edit, `headH`, `row0Top`, `row0BadgeTop`, `row0StatusTop`, `sumLine`, `lblBottom`, `inpLeft`, `segItemPadL` sama dengan baseline audit 25b.13. Tinggi tombol 40 px di 720 (target sentuh) membuat `row0H` 58 vs 56,7 di 720 (baru terukur karena subjudul baru).
- `25b-12`: hanya warna bilah/tombol, tinggi tombol 40 px di 720, dan `chevW` 14 vs 10 (laporan audit: pertahankan app).

## Temuan dan keterbatasan
- Skrip di pratinjau HTML tidak jalan di app Electron: iframe `srcdoc` mewarisi CSP dokumen app (`script-src 'self' 'wasm-unsafe-eval'`, `apps/desktop/src/csp.mjs`). Bukti: dengan `Page.setBypassCSP` skrip jalan dan isolasi tetap utuh (origin `null`, jaringan diblokir, induk tak terbaca). Panel pratinjau di `main` memakai `srcdoc` yang sama, jadi bukan regresi dari irisan ini. Perbaikan yang mungkin: lewat `/webapp-frame.html` seperti artifact webapp; menyangkut pengiriman CSP, belum dikerjakan.
- Esc tidak sampai ke app selagi fokus berada di dalam iframe pratinjau. Tab keluar dari pratinjau lalu Esc menutup dialog; tombol X juga menutup; fokus kembali ke Open (diuji Electron).
- P-6: tanpa Approve/Reject per baris, keputusan per operasi tidak ada lagi. Konfirmasi hapus hanya lewat Approve all dengan satu hapus tertunda; Approve all dengan banyak operasi menerapkan hapus tanpa konfirmasi (perilaku lama).
