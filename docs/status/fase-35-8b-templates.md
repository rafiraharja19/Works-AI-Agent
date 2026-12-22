# Status 35.8b: katalog templat Team dan Bot

Cabang `fase-35-8b-templates`, PR ke `main` dibuka.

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

## Keputusan pemilik (tool file lokal)
- Tanpa folder yang diizinkan, tool lokal tetap dibuang; validasi tidak diubah. Pratinjau kini menyebut alasannya (kode `needs_folder`) dan cara menambahkannya lagi di Settings.
- Verifikasi sesudahnya: backend 119 tes lulus, Electron 20/20. Satu cek "tab aktif saat dibuka di 720" sempat gagal karena skrip mengukur sebelum timer 300 ms jalan di jendela uji tersembunyi; skrip kini menunggu.

## Sisa pekerjaan
- CI PR sampai `ci-ok` hijau. Jangan merge; screenshot menunggu persetujuan pemilik.

## Simpangan dari mockup (cantumkan di PR)
- "Use template" (tombol sekunder) membuka pratinjau; tidak ada tombol "Preview" terpisah (aturan satu tombol primer).
- Klien hanya mengirim ID templat.
- Event yang ditawarkan ditambahkan ke SOUL; Bot dari templat tidak mendapat wawancara awal.
- "Save as template" = ekspor `.md` yang sudah ada; teks kartu berbeda dari mockup.
