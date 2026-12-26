# Fase 31e.1: pustaka ekspor dimuat saat dipakai (T1)

Cabang: `fase-31e-1-ekspor` dari `origin/main`. Rencana: [design/rencana-agent-context.md](../design/rencana-agent-context.md) §6 (31e.1) dan §2.2 (T1).

## Yang diubah

- `document_export.py`: `xhtml2pdf` (+ `ResourceAccessPolicy`), `docx`, dan `htmldocx` dipindah ke dalam `markdown_to_pdf_bytes` dan `markdown_to_docx_bytes`. `markdown` tetap di level modul (ringan).
- `table_export.py`: `openpyxl` (`Workbook`, `Font`) dipindah ke dalam `table_to_xlsx_bytes`.
- `test_document_title.py`: spy PDF sekarang memasang patch pada `xhtml2pdf.pisa.CreatePDF`, bukan `document_export.pisa` (atribut itu tidak ada lagi di level modul). Perilaku tes sama.
- `test_export_lazy_import.py` (baru): proses anak untuk `import main` memeriksa `sys.modules` (xhtml2pdf, openpyxl, docx, htmldocx, reportlab, pypdf); ekspor PDF, Word, Excel tetap lulus dan memuat pustaka saat dipakai; empat panggilan ekspor pertama yang bersamaan aman; pustaka yang hilang menghasilkan `ImportError` yang menyebut nama paket.
- `apps/desktop/scripts/bundle-python.mjs`: uji asap bundel sekarang juga mengimpor `xhtml2pdf`, `openpyxl`, `docx`, `htmldocx`. Bundel dibuat dari `requirements.lock` lewat `uv --target` (bukan PyInstaller), jadi tidak perlu hidden import; pemeriksaan ini memastikan paket benar-benar ikut terpasang.

Sumber yang memuat pustaka saat `import main` (dilacak lewat hook `find_spec`): `main.py` → `routers/exports.py` → `document_export.py` dan `table_export.py`. `pdf_isolation.py` mengimpor `document_export` di level modul, tetapi modul itu sekarang ringan; `pdf_worker.py` hanya dijalankan di proses pekerja.

## Bukti

- Tes dulu: `test_export_lazy_import` gagal sebelum perbaikan (tiga dari empat gagal; `import main` memuat `docx`, `openpyxl`, `htmldocx`, `xhtml2pdf`, `reportlab`, `pypdf`).
- Setelah perbaikan, lewat runner offline (`run_offline_tests.py -k`):
  - `export`: 32 tes, 0 gagal, 0 galat.
  - `pdf_isolation`: 15 tes, OK.
  - `title`: 6 tes, OK.
  - `tool_email_sisa`: 28 tes, OK.
- Tes terfokus saja. Suite penuh diserahkan ke CI.
- Catatan: menjalankan `unittest` langsung tanpa runner offline menghasilkan 403 di tes HTTP (sama seperti peringatan di tugas). Hasil di atas memakai `run_offline_tests.py`.

## Waktu (kecepatan penuh 31e.1b aktif di kedua sisi, 6 putaran bergantian)

Lingkungan: Windows 11, Python `.venv` proyek, `full_speed` sudah ada di `main.py`.

| | `import main` (s) | ekspor PDF pertama (s) | ekspor Word pertama (s) | ekspor Excel pertama (s) |
|---|---|---|---|---|
| Sebelum (origin/main) | 4,31–4,63, median ≈ 4,46 | 0,055–0,067 | 0,021–0,030 | 0,008–0,015 |
| Sesudah (cabang ini) | 3,15–3,76, median ≈ 3,19 | 0,814–0,945 | 0,169–0,241 | 0,217–0,387 |

- `import main` turun sekitar 1,2 detik (±28%).
- Biaya pindah ke ekspor pertama: ±0,8 detik untuk PDF (memuat xhtml2pdf dan reportlab), ±0,2 detik untuk Word, ±0,2 detik untuk Excel. Ekspor berikutnya dalam proses yang sama tidak berubah.
- Skrip ukur ada di folder sementara pekerja (`fase-31e-1-ekspor`), bukan di repo.

## Perilaku

Keluaran ekspor tidak berubah: isi PDF, DOCX, dan XLSX dibentuk oleh kode yang sama. Pesan galat bila pustaka tidak ada tetap `ImportError` dengan nama paket (mis. `No module named 'openpyxl'`); endpoint memetakannya ke 502 `export_failed` seperti sebelumnya.

## Belum / batas

- Uji Electron dan paket terpasang (`npm run test:installed`) tidak dijalankan di sesi ini. Perubahan bundel hanya menambah tiga impor ke uji asap.
- Ukuran `import main` di mesin lain bisa berbeda; angka di atas dari satu PC.
