# 22U tes rapuh (irisan susulan GU2)

- Branch: `claude/fase-22u-tes-rapuh-f083d6`. Hanya berkas tes/helper tes yang berubah; kode aplikasi tidak disentuh.
- Status: selesai
- Langkah terakhir selesai: PR #710 merge ke main (2026-11-19)

## Akar dan perbaikan
- `chat-side-chat` (strip "Working…"): akar NYATA, bukan kecepatan semata. `ActivityStreamHeader` berganti label menjadi "responding slowly" setelah 15 dtk sejak `createdAt` pesan, sedangkan tes memakai `NOW` yang dihitung saat berkas dimuat. Pada runner padat jarak muat berkas ke tes bisa >15 dtk. Perbaikan: waktu mulai dibuat di dalam tes. Dibuktikan: dengan `createdAt` 20 dtk lalu tes gagal persis "Unable to find ... Working…".
- `code-theme-picker`, `chat-store-learned` (dan tes lain yang gagal di ~5,5 dtk pada log CI 2026-11-18/19: chat-mode-picker, pages, log-tabs, settings-panes, activity-stream-header): `findBy*`/`waitFor` memakai `asyncUtilTimeout` 5000 ms, terlewati saat runner padat. `apps/ui/src/test/setup.ts` naik ke 15 000 ms (di bawah testTimeout 30 dtk). Tanpa retry buta.
- `chat-16-lanjut-interaksi` (timeout CDP): `waitFor` UI 4-5 dtk jadi 20 dtk; jeda tetap `sleep(500)` sebelum mengukur kartu izin diganti menunggu `[data-detail]`; batas bawaan `send` CDP di `cdp.mjs` 30 dtk jadi 60 dtk (juga untuk tes Electron lain). Jeda 6,5 dtk "tanpa polling" tetap (itu pernyataan negatif, memang harus menunggu).

## Bukti (2026-11-19, laptop dengan vitest folder `src/components/settings` + `src/routes` maxWorkers=2 berjalan bersamaan)
- vitest `chat-side-chat`, `code-theme-picker`, `chat-store-learned` (maxWorkers=2), 5 kali berturut-turut: 5/5 hijau, 27 tes tiap putaran.
- Electron `chat-16-lanjut-interaksi` (slot-2, build UI baru, terang+gelap), 5 kali berturut-turut: 5/5 `20/20 OK`.
- Catatan jujur: `code-theme-picker` dan `chat-store-learned` tidak ditemukan gagal di log CI yang bisa dijangkau; tidak ada akar spesifik selain batas 5 dtk di atas, jadi penguatannya hanya batas tunggu.
- Putaran CI pertama PR 710: vitest 1770/1770 hijau, tetapi Electron gagal `timeout CDP Page.enable` (renderer belum menjawab 60 dtk saat start di runner padat). Perbaikan: sambungan awal + `Page.enable` diulang (15 dtk per percobaan, maks 150 dtk) sampai menjawab; 3 putaran lokal tambahan `20/20 OK`.
