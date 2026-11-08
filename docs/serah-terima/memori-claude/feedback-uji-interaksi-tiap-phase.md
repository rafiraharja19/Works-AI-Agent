---
name: feedback-uji-interaksi-tiap-phase
description: "Setiap phase UI wajib diuji interaksi nyata di Electron (terang+gelap, beberapa ukuran, semua keadaan), bukan hanya vitest dan sapuan tata letak; phase lama yang belum teruji ikut diuji ulang"
metadata:
  node_type: memory
  type: feedback
  originSessionId: e213419e-0e30-4f14-b631-a29e0808f491
  modified: 2026-11-02T18:07:14.857Z
---

Pemilik (2026-11-03, setelah uji 14b.16): "lakukan pengetesan seperti ini untuk setiap phase, untuk phase yang akan datang atau sebelumnya yang belum di test."

Yang dimaksud "seperti ini" (14b.16): skrip CDP di Electron nyata yang **berinteraksi** (klik, papan ketik, kirim, gagal/coba ulang) di **tema terang dan gelap**, **beberapa ukuran** (1280x800, 720x800, 720x600), **semua jenis dan keadaan** (seed `seed_ui_audit.py`), ditambah sapuan `test:ui-sweep --tier full`, screenshot dibandingkan dengan mockup, dan cek alur gagal (galat, retry).

**Why:** vitest (jsdom) dan sapuan tata letak melewatkan bug nyata: tema "light" di sapuan ternyata gelap (alat hanya memanggil `setTheme` native, bukan `localStorage works.theme`; sudah diperbaiki di PR 14b.16), pengamat kartu yang tidak terpasang di thread panjang, fokus "Other" yang kalah oleh rAF, dan kartu hilang tanpa Retry saat jawaban gagal.

**How to apply:**
- Tiap sub-fase UI: tulis uji interaksi untuk permukaan yang disentuh (kerangka: skrip `interact-cards.mjs` 14b.16, rencana dipindah ke `apps/desktop/test/`), jalankan sebelum membuka PR, lampirkan hasil (jumlah lulus/gagal, temuan, screenshot terang+gelap) di deskripsi PR.
- Cek selalu bahwa tema yang diminta benar-benar terpasang (`data-theme`, warna latar) sebelum menarik kesimpulan dari screenshot.
- Phase yang sudah di-merge dan belum diuji interaksi (14b.2 sidebar, 14b.5 Session rail/Explain/menu, 14b.6 kontrol dasar; sapuan "light" mereka dulu sebenarnya gelap) diuji ulang; temuan jadi irisan perbaikan.
- Jangan menjalankan dua Electron berat bersamaan dengan sapuan penuh tanpa perlu; hentikan sapuan lama yang datanya tidak sah sebelum membangun ulang UI (sapuan membaca `apps/ui/dist` saat berjalan).
- Terkait [[status-kerja-di-repo]].
