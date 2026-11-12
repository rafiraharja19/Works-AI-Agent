---
name: fase-injeksi-gelombang-3
description: "Riwayat rilis 1.9.0-1.9.4 dan serah-terima gelombang 3 (docs/checkpoint-2026-10-30-gelombang-3.md); status terkini: lihat docs/status dan PLAN"
metadata:
  node_type: memory
  type: project
  originSessionId: 46a53ec0-0585-4c9c-97fc-01c971d94d43
  modified: 2026-10-30T13:18:22.420Z
---

Rilis 1.9.0–1.9.4 terbit 2026-10-30 (Learning otomatis tanpa batas, folder manifes `C:\Users\user\Works\catalog` dengan 83 item gelombang 1–2, verifikasi mesin + persetujuan otomatis, awalan nama bentrok, tombol Reset). Pemilik: "Semuanya aman". Pekerjaan dilanjutkan di akun Claude lain.

**Why:** pemilik ingin katalog bertambah tanpa rilis per batch, dengan persetujuan otomatis yang aman (invarian: agent di dalam Works tidak boleh menyetujui apa pun).

**How to apply:** baca `docs/checkpoint-2026-10-30-gelombang-3.md` dan `docs/prompt-lanjut-gelombang-3.md` di repo. Berikutnya: gelombang 3 (analisis celah tool Hermes dulu, BERHENTI untuk tinjauan), lalu 14b = rilis 1.10.0 (lihat [[fase-14b-chatbot-redesign]]). Jebakan yang terjadi: build UI terlewat saat rilis (1.9.0 UI basi), hash CRLF (klon dengan `core.autocrlf=false`), jangan baca DB nyata, penerbitan oleh pemilik (lihat [[release-build-gotchas]], [[never-touch-live-db-from-scripts]]).
