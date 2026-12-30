# Status: saran pesan berikutnya (38.2q, 38.2r)

- **Tahap:** audit, mockup, dan draf rencana selesai 2026-12-30. **Disetujui pemilik** 2026-12-30 dan dimasukkan ke PLAN.
- **Rencana:** [rencana-saran-pesan.md](../design/rencana-saran-pesan.md)
- **Mockup:** [mockup-saran-pesan.html](../design/mockup-saran-pesan.html)
- **38.2q 🔒 (backend):** selesai di branch `saran-pesan`, menunggu persetujuan pemilik. `next_prompt.py`, rute `POST /api/conversations/{id}/next-prompt`, setelan `suggest_next_message` (bawaan menyala), izin web remote.
- **Uji mutu §7: BELUM dijalankan** (model berbayar, perlu izin pemilik). Perkiraan dari `python evaluation/next_prompt_eval.py`: paling banyak 80 panggilan, biaya terburuk US$0,41; satu saran dalam pemakaian nyata paling banyak US$0,0007. Perintah: `--run --max-calls 80 --max-usd 0.5` (butuh `GEMINI_API_KEY`). Bila tidak lulus, ubah bawaan setelan menjadi mati.
- **Untuk 38.2r:**
  - Panggil rute sesudah stream ditutup, bukan saat frame `done`: run masih terhitung aktif sampai judul selesai, dan selama itu hasilnya `null`.
  - Antrean pesan lanjutan chat non-Bot ada di browser; server tidak melihatnya. Jangan minta saran bila antrean itu berisi.
  - Buang hasil bila jawaban terakhir sudah berganti atau kolom tulis sudah diisi.
  - Jangan pernah mengirim saran otomatis: isinya bisa dipengaruhi konten luar di jawaban sebelumnya.
- **38.2r (UI):** kode dan bukti selesai di branch `saran-composer`; menunggu pemilik menyetujui gambar, lalu merge. Logika di `composer-suggestion.tsx`; bukti Electron `apps/desktop/test/38-2r-saran-interaksi.mjs` (51 cek lolos, model tiruan), gambar di `docs/design/screenshots/saran-composer/`. Bawaan sakelar tidak diubah di sini (ditentukan uji mutu).
- **Batas yang diketahui:** pemeriksaan bahasa di saringan hanya membedakan Indonesia dan Inggris. Web remote tidak boleh membaca `ui-settings`, jadi tetap mengirim permintaan saat sakelar mati; server menjawab `null` tanpa memanggil model. Saran hanya muncul untuk giliran yang selesai selama aplikasi berjalan (muat ulang menghilangkannya).
