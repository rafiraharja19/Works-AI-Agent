# 14b 10.3 Kartu download dan submit (15.7e)
- Status: selesai (sebelumnya: menunggu pemilik (PR dibuka, belum merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-11 (sesi p10-3-kartu-download-submit, Sonnet 5.5)
- Branch / worktree: fase-14b-p10-3-kartu-download-submit di .claude/worktrees/clever-heyrovsky-d4c32e
- Langkah terakhir selesai: `browser_control.risk_of/risk_card` + `plan()` wajib kartu untuk unduhan dan submit di semua mode; tes `test_browser_risk.py`
- Langkah berikutnya: tinjau dan merge PR (izin pemilik, CI hijau)
- Menunggu: pemilik
- Rencana disetujui: docs/design/rencana-perbaikan-pasca-audit-14b.md §10.3

## Catatan
- Deteksi konservatif dari argumen aksi (kata di `element`, ekstensi URL, `submit=true`, tombol Enter). Unduhan yang dipicu klik tanpa kata kunci tidak terdeteksi sebelum jalan.
- Kartu memakai komponen 7.3 apa adanya (tanpa keadaan baru), tanpa tombol izin sesi.
