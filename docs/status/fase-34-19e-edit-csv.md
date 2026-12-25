# Status 34.19e: edit CSV di tab

- Status: berjalan (serah terima, sesi mencapai 2 kali compact)
- Diperbarui: 2026-12-25 17:18 WIB (dispatch ctx_f861d7d696d3, claude-sonnet-5-6 effort high)
- Branch / worktree: fase-34-19e-edit-csv di D:/Works-AI-Agent/fase-34-19b-tampilan-asli
- Langkah terakhir selesai: kode dan tes unit selesai; bug fokus editor diperbaiki (belum diuji ulang di Electron)
- Langkah berikutnya: build apps/ui, jalankan ulang skrip Electron 34-19e sampai lulus semua, lalu PR
- Menunggu: koordinator memecah sisa pekerjaan
- Rencana disetujui: docs/design/rencana-office-asli-edit.md (baris 34.19e, OE-7)
- Aturan khusus alur: jangan npm ci/install; satu build/Vitest/Electron pada satu waktu; PR jangan di-merge

## Isi cabang

- `apps/ui/src/lib/csv-document.ts`: parse dan tulis CSV; byte yang tidak disentuh tetap sama.
- `apps/ui/src/components/file-preview/csv-edit-host.tsx`: tabel Works, virtualisasi, undo/redo.
- `docx-edit.ts` dipakai bersama (dipilih per ekstensi); `file-tab.tsx` menampilkan Edit untuk `.csv`.
- `file-preview-ipc.mjs`: CSV sampai 5 MB membawa byte asli; UTF-16 ber-BOM dibaca sebagai teks.

## Verifikasi

- `csv-document.test.ts` 21/21; tes CSV lib + UI 30/30 (sebelum tes fokus ditambahkan).
- Cek merah: tanpa kode baru, 2 berkas tes gagal (9 tes UI + impor lib).
- `apps/desktop/test/file-preview.test.mjs` 19/19 (tes baru gagal dulu).
- Sesudah perbaikan fokus: `file-tab-csv-edit` + `file-tab-edit` 23/23; tes fokus gagal tanpa perbaikan.
  Typecheck lulus; eslint berkas yang diubah 0 error, 1 warning (react-refresh di csv-edit-host).
- Vitest `file-preview` + `lib` + `design-tokens`: 1018/1020. Dua timeout di
  `chat-store-context-note.test.tsx`; lulus 2/2 dengan `--testTimeout=90000`.
- `npm run build` apps/ui lulus, tetapi SEBELUM perbaikan fokus.
- Electron 34-19e, satu kali jalan, SEBELUM perbaikan fokus: **50/62**. Gagal: mengetik di sel, Ctrl+Z, Ctrl+Y,
  bertahan sesudah pindah tab, Ctrl+S hanya sel itu, Cancel, suntingan saat bentrok, Overwrite,
  simpan Windows-1252, simpan UTF-16, simpan berkas besar, Quit without saving.
  Berkas 4,4 MiB (lulus): buka 538 ms, Ctrl+End 17 ms, ketik 393 ms.

## Akar kegagalan Electron

`EditorSlot` di `file-tab.tsx` memasang ulang elemen editor tiap render. Huruf pertama membuat tab
"belum disimpan", tab digambar ulang, fokus lepas ke `BODY`, dan editor sel tertutup. Sudah diperbaiki.
Dugaan (belum dibuktikan): sebagian besar dari 12 kegagalan adalah akibat lanjutannya.

## Sisa

1. `cd apps/ui && npm run build`.
2. `cd apps/desktop && WORKS_PYTHON=<worktree>/services/agent/.venv/Scripts/python.exe node test/34-19e-edit-csv-interaksi.mjs`
   (sekitar 5 menit). Harus lulus semua.
3. Screenshot di `docs/design/screenshots/34-19e/` dibuat ulang lalu di-commit (hasil jalan gagal tidak di-commit).
   Periksa paling banyak 2 gambar pada skala 0,5. Pemilik harus menyetujui sebelum merge.
4. Skrip Word `node test/34-19d-edit-word-interaksi.mjs` harus tetap lulus (sampel di
   `D:/Works-AI-Agent/_tmp-uji-office-34-19a/samples`; set `FP_OUT` ke folder sementara agar
   screenshot 34-19d tidak tertimpa). Perbaikan `EditorSlot` juga menyentuh Word.
5. Merge `origin/main` (sudah bergerak: #1145, #1146, #1148), buka PR (checklist works-design.md §13 dan
   ringkasan banding mockup di isi PR), kawal sampai `ci-ok` hijau pada SHA terakhir.

## Batas yang diketahui (tulis di PR)

- Encoding satu byte non-Barat (mis. Windows-1250) tidak bisa dibedakan dari 1252; baris tak disentuh tetap aman.
- IME yang dimulai langsung dari tabel tidak ditangani.
- Tidak ada tambah/hapus baris dan kolom (mockup tidak memintanya).
- Tanda "belum disimpan" tetap ada sesudah undo sampai isi asli (sama dengan Word).
- Ratusan ribu sampai jutaan baris hampir kosong bisa mentok batas tinggi gulir peramban (belum diuji).
