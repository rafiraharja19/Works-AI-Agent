# Fase 25b.20: Label dan saran (irisan P5)
- Status: menunggu pemilik
- Diperbarui: 2026-12-03 (sesi worktree, Sonnet 5.5)
- Branch / worktree: `fase-25b-20-label-saran` di `D:/Works-AI-Agent/fase-25b-20-label-saran`
- Langkah terakhir selesai: A8, A9, A15 diperbaiki dan diuji; PR ke `main` dibuka.
- Langkah berikutnya: izin merge dari pemilik.
- Menunggu: izin merge PR
- Rencana disetujui: laporan audit 25b.13 baris P5 (branch `fase-25b-13-audit`, PR #838)
- Bahan: `docs/status/komparasi/bukti/fase-25b-20/`
- Aturan khusus alur: tombol perluas tetap muncul saat hover (P-8); berhenti di PR.

## Hasil
- A8: lima label disamakan dengan mockup (Carousel, Featured, Options, KPI, Parametric chart). Label lain yang digambar mockup sudah cocok; `web-app`, `action`, `file` tidak punya label kepala di mockup sehingga tidak diubah.
- A9: judul saran "What would you like to do next?"; prop `fileName` yang jadi tak terpakai dihapus.
- A15: di bawah 768, selisih akibat target sentuh 40px dicatat sebagai `info` di `25b-11`.
- Uji: Electron `25b-11` 12/12, `25b-1` 33, `25b-2` 61, `25b-3` 39, `25b-6` 70 lulus. vitest `src/components` 1332/1333 lulus, satu gagal karena label lama; sesudah diperbarui berkas itu dan tes saran 14/14. Guard 153/153. `tsc --noEmit` bersih.
- Tindak lanjut (di luar irisan): `apps/desktop/test/mockup-ukur.mjs` melempar `EPERM` saat menghapus profil Temp sesudah `25b-11` selesai.
