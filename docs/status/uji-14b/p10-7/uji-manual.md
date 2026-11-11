# 10.7 Uji manual profil subagen (C19-26, C19-27, C19-28)

Bagian otomatis sudah lulus (lihat `docs/uji-kapabilitas.md`). Yang di bawah hanya yang butuh pemilik, Electron nyata, dan model sungguhan.

Persiapan: pakai salinan data (`WORKS_DATA_DIR` sementara), bukan data harian. Impor `docs/design/profil-subagen-final.json` lewat Settings > Subagents > Import profiles. Izinkan satu folder uji (readwrite) di Settings > Folders. Uji di terang dan gelap.

## C19-26 Ubah dan nonaktifkan profil bawaan

Sudah otomatis: perubahan tersimpan di DB, profil mati tidak ada di deskripsi `delegate` dan tidak bisa dipanggil (`test_c19_26_*`), sakelar per profil di UI (vitest `subagents-section.test.tsx`). Yang perlu dilihat manual:

1. Settings > Subagents. Buka profil "Researcher", ubah nama dan `max_steps`, Save. Tutup Settings, buka lagi, restart aplikasi: perubahan masih ada.
2. Matikan satu profil (mis. `peneliti-api`) lewat sakelar. Barisnya meredup; filter Active menyembunyikannya.
3. Di chat minta: "Delegasikan ke subagen peneliti-api: cari dokumentasi X." Hasil: profil itu tidak dipakai (gagal karena dimatikan atau memakai profil lain), tidak diminta pemilik menyalakannya.
4. Profil default tidak bisa dimatikan sampai default diganti.
5. Nyalakan lagi: profil muncul di daftar dan bisa dipakai.

## C19-27 Kartu pendelegasian (tanpa pemilih profil baru)

Keputusan pemilik 2026-11-11: tidak ada pemilih profil di kartu. Yang diuji: profil yang dipilih model tampil dan dipakai.

Sudah otomatis: profil pilihan model dipakai (instruksi, tool, model, catatan run) dan frame `subagent_activity` membawa id profil (`test_c19_27_*`); UI menampilkan id profil di baris subagen (vitest `delegation-rows.test.tsx`).

Manual:

1. Chat: "Delegasikan dua sub-tugas: (a) triase pesan ini dengan profil triase-inbox, (b) tulis balasan dengan profil penulis-email."
2. Panel Activity: baris "Started 2 subagents" terbuka. Tiap anak baris menampilkan nama profil yang benar (triase-inbox, penulis-email) dan status.
3. Klik anak baris: rincian run (Settings atau Inspector > Subagents) menunjukkan profil yang sama, tool sesuai daftar profil.

Catatan beda: baris di mockup berbunyi "Delegated to <profil> · <tugas>". Aplikasi kini menampilkan "Started N subagents" dengan nama profil di anak baris, tanpa teks tugas. Belum diubah (butuh keputusan pemilik: ikuti mockup atau biarkan).

## C19-28 Pemilik mencoba tiap profil lewat chat

Sudah otomatis dengan model palsu: tiap dari 30 profil hanya bisa memakai tool dalam daftarnya (`test_c19_20_*`) dan aksi yang mengubah dikembalikan ke induk (`test_c19_22_*`).

Manual, per profil (model sungguhan; boleh dicicil, catat hasil di tabel):

1. Beri tugas contoh sesuai peran profil (mis. `analis-kode`: "jelaskan fungsi X di folder uji"; `penulis-dokumen`: "buat ringkasan jadi file catatan.md").
2. Periksa: hasil sesuai peran; Activity hanya menampilkan tool dalam daftar profil; aksi tulis (`write_file`, `edit`) muncul sebagai kartu persetujuan di induk, bukan langsung jalan.
3. Profil yang menunjuk skill/tool yang tidak ada menampilkan peringatan di Settings > Subagents (C19-24).

| Profil | Tugas contoh | Hasil sesuai peran | Tidak ada tool di luar daftar | Catatan |
|---|---|---|---|---|
| peneliti | | | | |
| analis-kode | | | | |
| penulis-dokumen | | | | |
| triase-inbox | | | | |
| (lanjutkan untuk profil lain) | | | | |
