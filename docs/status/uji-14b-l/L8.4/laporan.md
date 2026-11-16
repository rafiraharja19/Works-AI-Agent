# L8.4 Penutup dokumen (19d)

Dokumen saja. Berubah:
- `docs/status/laporan-uji-14b-16-2-5-6.md`: T6-6 selesai (chip 21 → 28 px, PR `fase-14b-qf-kontras-esc`); T6-7 dipindah ke 14b.17 irisan 17f; T6-8 dikerjakan di L8.2.
- `docs/status/komparasi/14b-6.md` N14b-23: baris (d) dikoreksi menjadi "tidak terdefinisi, kelas tidak berefek"; angka z 20 → 22 baris di 16 berkas (dicek ulang: kini 0 `z-<angka>` di `apps/ui/src` non-tes); N14b-23 ditandai ditutup.
- `docs/design/rencana-14b.md` (14b.19) dan `docs/status/fase-14b.md`: N14b-23 ditutup; N14b-35 selesai di L8.3.

Uji: `cd services/agent && .venv/Scripts/python.exe -m unittest test_docs_sync`: 4 tes OK.
