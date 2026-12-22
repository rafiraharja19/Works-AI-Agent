# Status 35.8b: katalog templat Team dan Bot

Berhenti karena batas 2 kali compact. Cabang `fase-35-8b-templates`, PR **belum dibuka**.

## Selesai
- Backend (commit `11c468ba`): katalog `bot_templates/`, `GET /api/bot-templates`, `POST /api/bot-templates/{id}/use`, jadwal dibuat mati, validasi ulang di server.
- UI (commit `582ee264`): galeri, pintu "From a template" di New team dan New bot, kartu Template (ekspor `.md`), jarak kartu Settings.
- Commit serah terima ini: tab Settings aktif diukur ulang saat jendela diubah, tes ekspor, skrip Electron, screenshot.

## Hasil verifikasi
- Backend: 118 tes lulus (`test_docs_sync`, `test_route_inventory`, `test_repo_hygiene`, `test_logging_privacy`, semua `test_bot*`; `WORKS_DISABLE_LOCAL_ACCESS=1`).
- UI: Vitest terfokus 229/229, lalu 31/31 setelah perubahan akhir. Typecheck bersih. Lint 0 error, 86 warning (satu `react-refresh` di `team-draft-review.tsx:42`). Build OK.
- Electron (`apps/desktop/test/35-8b-templates-interaksi.mjs`): 20/20 pada run ke-4. Run 1-3 gagal; sebab di run 3 adalah frame jendela uji yang ditahan, skrip kini memaksa render. Listener `resize` di `settings.tsx` tidak dibuktikan terpisah setelah perbaikan itu.
- Screenshot `docs/design/screenshots/35-8b-templates/` sudah dilihat; tata letak tidak bermasalah.
- Tombol Export tidak diklik di Electron (membuka dialog simpan native); dicakup tes unit dan tes privasi backend.

## Perlu keputusan main chat / pemilik
- Tanpa folder yang diizinkan, templat membuang `read_file`, `list_dir`, `search_files`, `write_file`, `edit`, `web_extract` (semua `LOCAL_TOOL_NAMES`). Pratinjau menulis "is not installed", dan karena salin sekali, Bot tidak mendapat tool itu setelah folder ditambahkan. Perilaku ini berasal dari validasi 35.3; belum diubah.
- Persetujuan screenshot oleh pemilik wajib sebelum merge.

## Sisa pekerjaan
1. Buka PR ke `main` (jangan merge), dengan ceklis `works-design.md` §13 dan ringkasan banding mockup.
2. Kawal sampai `ci-ok` hijau; bila konflik, merge `origin/main`, tanpa force push.
3. Kirim `worker_done`.

## Simpangan dari mockup (cantumkan di PR)
- "Use template" (tombol sekunder) membuka pratinjau; tidak ada tombol "Preview" terpisah (aturan satu tombol primer).
- Klien hanya mengirim ID templat.
- Event yang ditawarkan ditambahkan ke SOUL; Bot dari templat tidak mendapat wawancara awal.
- "Save as template" = ekspor `.md` yang sudah ada; teks kartu berbeda dari mockup.
