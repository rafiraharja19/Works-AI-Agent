# Fase 27.0: ADR Web Push + spike
- Status: menunggu pemilik
- Diperbarui: 2026-12-03 16:28 WIB (sesi f9152e7e, Sonnet)
- Branch / worktree: claude/fase-27-0-adr-web-push-d833b7 di D:\VSCode\Works-AI-Agent\.claude\worktrees\magical-cohen-4ab7a3
- Langkah terakhir selesai: keputusan pemilik D-1..D-6 dicatat di ARCHITECTURE.md §11.9; PR #854 CI hijau
- Langkah berikutnya: pemilik menjalankan spike di HP; PR jangan di-merge sebelum itu; 27.2/27.3 menunggu spike lulus dan Fase 26 selesai
- Menunggu: spike di HP pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 Fase 27
- Bahan: docs/ARCHITECTURE.md §11, scripts/manual/spike_web_push.py
- Aturan khusus alur: docs dan spike saja, tanpa kode produksi; jangan merge tanpa izin pemilik

## Catatan
- `--selftest` lulus tanpa bagian kripto. Enkripsi dan pengiriman nyata belum dijalankan: `pywebpush` belum diunduh.
- Keputusan pemilik 2026-12-03 (lewat sesi induk): semua rekomendasi diterima. D-1 lanjut 27.2/27.3 bila spike di HP lulus; D-2 `pywebpush` 2.5.0 (dependensi disetujui); D-3 satu item buka percakapannya, selain itu Inbox; D-4 kode 8 karakter + kolom isian di `/pair`; D-5 `mailto:` generik bila Apple menerima; D-6 menunggu (latar dan chat) + latar selesai/gagal.
- PR #855 juga menambah §11 di ARCHITECTURE.md. Nomor jangan diubah sekarang; dirapikan saat merge kedua: pertahankan keduanya, beri nomor ulang yang masuk belakangan (juga rujukan "§11" di skrip spike dan berkas ini).
