# Status: saran pesan berikutnya (38.2q, 38.2r)

- Status: 38.2q dan 38.2r merge (PR #1241, #1246, #1250); PR #1253 merge (saran mati secara bawaan)

- **Tahap:** audit, mockup, dan draf rencana selesai 2026-12-30. **Disetujui pemilik** 2026-12-30 dan dimasukkan ke PLAN.
- **Rencana:** [rencana-saran-pesan.md](../design/rencana-saran-pesan.md)
- **Mockup:** [mockup-saran-pesan.html](../design/mockup-saran-pesan.html)
- **38.2q 🔒 (backend):** selesai dan di-merge (#1241). `next_prompt.py`, rute `POST /api/conversations/{id}/next-prompt`, setelan `suggest_next_message`, izin web remote.
- **Uji mutu §7: LULUS** (2026-12-30): saran masuk akal 28/29 menurut juri (24/29 pada bacaan ulang), percakapan selesai yang tetap diberi saran 1/11; biaya nyata US$0,0037. Rincian: [hasil-uji-saran-pesan.md](../design/hasil-uji-saran-pesan.md).
- **Uji karangan (lanjutan 38.2q): TIDAK LULUS** (2026-12-30): karangan 13/31 pada contoh baru dan 17/60 gabungan (batas 5%); perubahan prompt tidak mengurangi karangan. Tidak ada saran berguna hilang, 0/19 percakapan selesai bocor. Branch `saran-tanpa-karangan`. Rincian dan usul: [hasil-uji-saran-karangan.md](../design/hasil-uji-saran-karangan.md).
- **Aturan "Works sedang bertanya" (kode): putar ulang TIDAK LULUS** (2026-12-30): karangan 1/12 pada contoh baru, 2/36 gabungan (batas 5%), turun dari 17/60; 9 saran tanpa karangan ikut hilang. Aturan tetap dipasang.
- **Balasan terstruktur: uji ulang TIDAK LULUS** (2026-12-30): karangan 4/36 pada 60 contoh baru, 10/64 gabungan; 16 dari 75 saran benar hilang; lebih buruk daripada prompt sebelumnya. 
- **Model lebih kuat: selesai diuji** (2026-12-31): karangan jelas 1/41 untuk `gemini-3.5-flash-lite` (tetapi hanya 41/105 saran tampil) lawan 6/80 untuk 3.1; `gemini-3.6-flash` 17 dari 18 lewat 8 detik. Saran agen: kirim fitur mati secara bawaan.
- **Untuk 38.2r:**
  - Panggil rute sesudah stream ditutup, bukan saat frame `done`: run masih terhitung aktif sampai judul selesai, dan selama itu hasilnya `null`.
  - Antrean pesan lanjutan chat non-Bot ada di browser; server tidak melihatnya. Jangan minta saran bila antrean itu berisi.
  - Buang hasil bila jawaban terakhir sudah berganti atau kolom tulis sudah diisi.
  - Jangan pernah mengirim saran otomatis: isinya bisa dipengaruhi konten luar di jawaban sebelumnya.
- **38.2r (UI):** selesai dan di-merge (#1246). Logika di `composer-suggestion.tsx`; bukti Electron `apps/desktop/test/38-2r-saran-interaksi.mjs` (51 cek lolos, model tiruan), gambar di `docs/design/screenshots/saran-composer/`.
- **Batas yang diketahui:** pemeriksaan bahasa di saringan hanya membedakan Indonesia dan Inggris. Web remote tidak boleh membaca `ui-settings`, jadi tetap mengirim permintaan saat sakelar mati; server menjawab `null` tanpa memanggil model. Saran hanya muncul untuk giliran yang selesai selama aplikasi berjalan (muat ulang menghilangkannya).

## Keadaan akhir (2026-12-31, PR #1253)

- Keputusan pemilik: saran pesan **mati** secara bawaan di 1.13.2, bisa dinyalakan di Settings › Chat. Saran bawaan agen untuk chat Claude Code dan Codex menjadi 38.2z (setelah 37.7).
- Isi PR: aturan "Works sedang bertanya", prompt dan uji karangan, bawaan mati. Web remote tidak berubah: tidak boleh membaca `ui-settings`, jadi tetap meminta saran; server menjawab `null` tanpa memanggil model saat sakelar mati.
- Bukti Electron di build baru: `38-2r-saran-interaksi.mjs` 51 cek, 0 gagal (model tiruan).
