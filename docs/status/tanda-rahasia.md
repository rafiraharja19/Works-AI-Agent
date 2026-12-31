# Irisan 38.8a/38.8b: peringatan rahasia
- Status: berjalan
- Diperbarui: 2026-12-31
- Branch / worktree: `tanda-rahasia-rusak` (38.8a), lalu `banner-rahasia` (38.8b) di atasnya; worktree ikon-activity
- Rencana: `docs/design/rencana-masukan-1132.md` §1 dan Keputusan 1
- Langkah terakhir selesai: 38.8a (PR #1289) dan 38.8b (PR #1290), tinjauan securitymaxxing:diff (tanpa temuan penghalang), Electron 21 cek lulus, tangkapan di `docs/design/screenshots/tanda-rahasia/`.
- Langkah berikut: pemilik menyetujui; #1289 sudah di-squash ke main. #1290 berdasar main, tinggal `ci-ok` lalu merge.
- Tindak lanjut di luar irisan: `text-warning-text` tidak punya token di `styles.css` (dipakai agent-banner, access-section, subagents-section, dll.), jadi teksnya tidak berwarna.
