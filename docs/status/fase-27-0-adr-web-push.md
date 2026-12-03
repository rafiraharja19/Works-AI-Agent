# Fase 27.0: ADR Web Push + spike
- Status: menunggu pemilik
- Diperbarui: 2026-12-03 14:20 WIB (sesi f9152e7e, Sonnet)
- Branch / worktree: claude/fase-27-0-adr-web-push-d833b7 di D:\VSCode\Works-AI-Agent\.claude\worktrees\magical-cohen-4ab7a3
- Langkah terakhir selesai: ADR (ARCHITECTURE.md §11) dan skrip spike ditulis; PR docs-only ke main
- Langkah berikutnya: pemilik menjawab D-1..D-6 (§11.9) dan menjalankan spike di HP; 27.2/27.3 menunggu itu dan Fase 26 selesai
- Menunggu: keputusan pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 Fase 27
- Bahan: docs/ARCHITECTURE.md §11, scripts/manual/spike_web_push.py
- Aturan khusus alur: docs dan spike saja, tanpa kode produksi; jangan merge tanpa izin pemilik

## Catatan
- `--selftest` lulus tanpa bagian kripto. Enkripsi dan pengiriman nyata belum dijalankan: `pywebpush` belum diunduh.
- ADR 28.0 dikerjakan paralel dan bisa menambah bagian di akhir ARCHITECTURE.md. Bila bentrok saat merge: pertahankan keduanya, beri nomor ulang yang masuk belakangan (juga rujukan "§11" di skrip spike dan berkas ini).
