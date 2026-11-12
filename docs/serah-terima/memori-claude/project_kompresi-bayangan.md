---
name: project_kompresi-bayangan
description: Mode bayangan kompresi hasil tool 15.10 dinyalakan pemilik 2026-10-26; keputusan ditinjau mulai 2026-11-02
metadata:
  node_type: memory
  type: project
  originSessionId: 30e22ac5-5c1c-44c6-abfb-3a8b4f86bf77
  modified: 2026-10-26T08:40:35.410Z
---

Pemilik menyalakan `tool_compression_mode=shadow` (Settings > Usage) pada 2026-10-26 dan memakai Works normal ≥ 7 hari. Tinjau angka kartu "Tool result compression (preview)" mulai 2026-11-02.

**Why:** gerbang keputusan 15.10: hemat < 10% token hasil tool atau < 3% total input = tidak dipakai (mode `on` ditolak 400 sampai ada keputusan). Pembanding benchmark offline: 24,8% hemat, hanya 1,3% tanpa memotong baris.

**How to apply:** setelah ≥ 2026-11-02 baca data Usage, siapkan rekomendasi (pakai / biarkan off + hapus kode bayangan) untuk pemilik. Urutan pemilik: keputusan kompresi dulu, baru uji Claude Code+token (C13-37, C13-44), Telegram (C11-04..06), gambar berkuota (C12-18). Bayangan hanya merekam setelah Works memigrasi works.db hasil perbaikan (v19→47).
