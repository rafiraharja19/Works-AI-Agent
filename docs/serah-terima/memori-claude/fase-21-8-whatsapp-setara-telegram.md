---
name: fase-21-8-whatsapp-setara-telegram
description: "Keputusan pemilik 2026-11-01 untuk sub-fase kecil SETELAH 21.7 - persetujuan WhatsApp cukup angka (masa berlaku), shell boleh tanpa Auto"
metadata:
  node_type: memory
  type: project
  originSessionId: 9142a71b-d6a2-4afa-bb1f-9e7cb02a8a50
  modified: 2026-11-01T07:09:25.803Z
---

Sub-fase kecil baru setelah 21.7 selesai (belum dikerjakan, belum ada di tabel rencana): menyamakan kemampuan WhatsApp dengan Telegram.

Keputusan pemilik (2026-11-01):
- Hanya DUA opsi persetujuan di WhatsApp: 1 Setuju, 2 Tolak. Tidak ada "Setujui sesi ini" di WhatsApp.
- WhatsApp boleh menjalankan shell (lewat kartu persetujuan per aksi), tetapi TIDAK ada mode Auto.
- Balasan cukup angka (tanpa kode nonce 4 karakter), dengan masa berlaku pendek (usul 2 menit); angka hanya berlaku untuk persetujuan terakhir yang masih menunggu, balasan lain membatalkan.

**Why:** pemilik ingin menyetujui dari ponsel dengan membalas angka saja; kode nonce `1 K7QX` dinilai merepotkan.
**How to apply:** saat mengerjakan, ubah `whatsapp_gateway.py` (menu persetujuan, `_answer_pending`, pending berumur) dan pelonggaran shell untuk kanal WhatsApp di `work_mode`/envelope; tambahkan tes (angka kedaluwarsa ditolak, hanya satu pending, tanpa Auto). Catat sebagai pengecualian atas keputusan C-F10 21.6 (Telegram "Setujui sesi ini" dipertahankan, WhatsApp tidak punya). Tambahkan baris ke tabel rencana-perbaikan-fase-21.md saat PR 21.7 berikutnya.
