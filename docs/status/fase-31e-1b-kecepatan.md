# 31e.1b: backend tidak diperlambat Windows (T6)

Cabang `fase-31e-1b-kecepatan`. Sumber: `docs/design/rencana-agent-context.md` §2.2 (T6), §6.

## Yang dibuat

- `services/agent/full_speed.py`: hitungan pekerjaan aktif. Di atas nol meminta `ProcessPowerThrottling` mati untuk proses sendiri; nol mengembalikan ke pengaturan Windows. Gagal atau bukan Windows: satu catatan log, Works tetap jalan.
- Titik pakai: sebelum impor `main.py` sampai lifespan siap; `RunManager.start` (semua giliran, jadwal, webhook, `/bg`); persiapan Send di `routers/chat_stream.py`; `ChannelLayer.receive_message`; thread `delegate` latar; `process_one` worker skill (di proses `supervisor.process`, proses itu sendiri); pengawas coding agent.
- Persiapan giliran lanjutan (jawaban kartu) tidak dibungkus; Run-nya tetap dibungkus.

## Ukur di Electron (2026-12-26, listrik AC, skema Balanced)

Data dan profil sementara, model palsu lokal. "Sebelum" = kode yang sama dengan `full_speed` diganti stub lewat `sitecustomize`. Urutan bergantian.

| Keadaan | Peluncuran | Mulai, median (rentang) ms: sebelum → sesudah | Send sampai model, median (rentang) ms: sebelum → sesudah |
|---|---|---|---|
| Jendela di depan | 6 + 6 | 4756 (4149–6554) → 3274 (3015–4256) | 31 (11–109) → 31 (12–103), n=18 |
| Latar | 5 + 5 | 4545 (3901–6350) → 3117 (3011–3351) | 20 (11–88) → 17 (9–68), n=15 |

- Mulai = dari Electron dijalankan sampai log backend siap. Keadaan latar untuk mulai memakai `--hidden` (jendela tidak pernah tampil); untuk Send jendela ditampilkan lalu diminimalkan (`IsIconic` = True).
- Send = `POST /api/chat/stream` dari halaman aplikasi (bukan klik tombol) sampai model palsu menerima permintaan.
- Mulai sekitar 31% lebih cepat. Send **tidak berubah secara berarti**: selisihnya di dalam rentang.
- Status dibaca dari luar proses lewat `GetProcessInformation` (ControlMask, StateMask), di setiap peluncuran: menganggur `0,0` (Windows memutuskan), giliran berjalan `1,0` pada "sesudah" dan `0,0` pada "sebelum", sesudah giliran `0,0` lagi.
- Baterai: **belum diukur** (komputer memakai listrik).

## Verifikasi

- `test_full_speed` 6/6 (gagal dulu karena modul belum ada).
- `test_docs_sync test_full_speed test_route_inventory`: 13/13.
- 11 modul terfokus (299 tes): 16 gagal/galat lokal (`test_full_access`, `test_channel_screening`, `test_background`; antara lain `403 host_not_allowed`), daftar namanya sama dengan `origin/main` bersih di mesin ini. Satu gagal tambahan (`code-map.md`) sudah diperbaiki.
- Suite penuh: diserahkan ke CI.

## Catatan uji

Percobaan harness pertama belum mematikan provider bawaan: satu permintaan "hello MARK1X" terkirim ke Gemini dan ditolak (`auth`). Sesudahnya variabel `*_API_KEY` dibuang dan provider bawaan dimatikan.
