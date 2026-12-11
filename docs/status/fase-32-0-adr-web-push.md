# Fase 32.0: ADR Web Push + spike
- Status: menunggu pemilik (spike di HP + persetujuan)
- Diperbarui: 2026-12-11 (sesi worker 32.0, Sonnet)
- Branch / worktree: claude/fase-27-0-adr-web-push-d833b7 (PR #854; dikerjakan dari cabang lokal fase-32-0-adr-web-push di D:\Works-AI-Agent\lanternfish)
- Langkah terakhir selesai: ADR diperiksa ulang terhadap kode dan PyPI 2026-12-11, penomoran 32.0, petunjuk spike diperjelas; merge origin/main; menunggu CI
- Langkah berikutnya: pemilik menjalankan spike di HP; PR jangan di-merge sebelum itu; 32.2/32.3 menunggu spike lulus dan Fase 26–31 merge
- Menunggu: spike di HP pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md Fase 32 (baris 32.0)
- Bahan: docs/ARCHITECTURE.md §11, scripts/manual/spike_web_push.py
- Aturan khusus alur: docs dan spike saja, tanpa kode produksi; jangan merge tanpa izin pemilik

## Catatan
- 2026-12-11: `--selftest` lulus termasuk kripto (pywebpush 2.5.0 + http-ece 1.2.2). Pengiriman nyata belum dijalankan (butuh HP pemilik).
- 2026-12-11 pemeriksaan ulang: `http-ece` 1.2.2 (rilis hari ini) sudah punya wheel, jadi 32.2 mengunci 1.2.2 (bukan 1.2.1 sdist). `remote_access.py` sesudah K7a tidak punya rute secrets; ADR mengusulkan tiga rute push eksplisit dan tidak mengubah `ALLOWED` di PR ini. Titik kait pengirim di `add_notification`, bukan `notifier` (beda dari teks baris 32.2 di rencana).
- Keputusan pemilik 2026-12-03 (lewat sesi induk): semua rekomendasi diterima. D-1 lanjut 32.2/32.3 bila spike di HP lulus; D-2 `pywebpush` 2.5.0 (dependensi disetujui); D-3 satu item buka percakapannya, selain itu Inbox; D-4 kode 8 karakter + kolom isian di `/pair`; D-5 `mailto:` generik bila Apple menerima; D-6 menunggu (latar dan chat) + latar selesai/gagal.
- Penomoran: §11 dipertahankan; §12 tidak dipakai di main; §13 dan §14 dari PR lain tetap.
