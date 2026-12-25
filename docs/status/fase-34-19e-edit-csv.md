# Status 34.19e: edit CSV di tab

- Status: PR terbuka (#1154), menunggu persetujuan pemilik; jangan merge
- Diperbarui: 2026-12-25 (dispatch ctx_dbbe04168d52, claude-sonnet-5-6 effort high)
- Branch / worktree: fase-34-19e-edit-csv di D:/Works-AI-Agent/fase-34-19b-tampilan-asli
- Langkah terakhir selesai: merge origin/main, gerbang lokal, Electron, screenshot, PR
- Langkah berikutnya: pemilik menyetujui screenshot; koordinator memutuskan soal cek Quit yang macet sesekali
- Rencana disetujui: docs/design/rencana-office-asli-edit.md (baris 34.19e, OE-7)
- Aturan khusus alur: jangan npm ci/install; satu build/Vitest/Electron pada satu waktu; PR jangan di-merge

## Isi cabang

- `apps/ui/src/lib/csv-document.ts`: parse dan tulis CSV; byte yang tidak disentuh tetap sama.
- `apps/ui/src/components/file-preview/csv-edit-host.tsx`: tabel Works, virtualisasi, undo/redo.
- `docx-edit.ts` dipakai bersama (dipilih per ekstensi); `file-tab.tsx` menampilkan Edit untuk `.csv`.
- `file-preview-ipc.mjs`: CSV sampai 5 MB membawa byte asli; UTF-16 ber-BOM dibaca sebagai teks.

## Verifikasi

- Typecheck lulus; lint 0 error (96 warning); text-sweep 4/4; build lulus.
- Vitest terfokus 338/338; tes desktop 110 lulus, 1 dilewati.
- Byte: `csv-document.test.ts` menguji berkas tak disentuh dan sesudah satu sel diubah
  (UTF-8 dengan/tanpa BOM, UTF-16 LE/BE, Windows-1252, CRLF, LF, campuran, titik koma, tab).
- Electron Word 34-19d: 44/44 (satu jalan).
- Electron CSV 34-19e sesudah merge, 7 jalan: 61, 62, 62, 61, lalu 62, 61, 62 (dari 62).
  **Belum tiga kali lulus berturut-turut.**

## Cek Quit yang macet sesekali

"Quit without saving: aplikasi keluar" adalah satu-satunya cek yang gagal.
`before-quit`, `will-quit`, `quit` terpancar dalam 1,1 detik, tetapi `electron.exe` tidak mati dalam 60 detik.
Juga terjadi tanpa membuka berkas apa pun (repro hanya Quit: 1 dari 5 putaran selesai, sebelumnya 3 dari 3),
dan pada app Electron minimal tanpa kode Works (`quit` dan `process exit` tercatat, proses tetap hidup).
Proses sisa punya 1 thread dan 0 handle. Jadi bukan akibat 34.19e; akar di Electron/mesin belum diketahui.
Belum diuji: sesudah restart komputer, dan apakah terjadi di app terpasang.

## Batas yang diketahui (tulis di PR)

- Encoding satu byte non-Barat (mis. Windows-1250) tidak bisa dibedakan dari 1252; baris tak disentuh tetap aman.
- IME yang dimulai langsung dari tabel tidak ditangani.
- Tidak ada tambah/hapus baris dan kolom (mockup tidak memintanya).
- Tanda "belum disimpan" tetap ada sesudah undo sampai isi asli (sama dengan Word).
- Ratusan ribu sampai jutaan baris hampir kosong bisa mentok batas tinggi gulir peramban (belum diuji).
