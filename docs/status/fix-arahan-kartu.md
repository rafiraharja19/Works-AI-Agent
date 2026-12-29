# fix-arahan-kartu: teks yang diketik pada kartu izin

Task `task_366a0c62d90b` (PR 2 dari 2). PR 1 selesai: #1192.

## Selesai
- UI saja (keputusan koordinator: opsi A). Teks pada kartu izin: `deny`, lalu dikirim sebagai pesan biasa.
- Tes ditulis lebih dulu (`594d1cc2b`), perbaikan (`2c3dfa54e`).
- Vitest terfokus 143/143, typecheck bersih, eslint berkas terkait 0 error.
- Electron model palsu: chat terang dan gelap, Bot terang. Screenshot di `docs/design/screenshots/fix-arahan-kartu/`.

## Sisa
- Buka PR ke `main`, kawal `ci-ok` hijau. Jangan merge.
- Kirim `worker_done`.

## Belum diuji di Electron
Deny gagal atau koneksi putus (hanya tes unit 409), pindah chat saat pengiriman, Bot tema gelap.
