# 14b T8 Tes timing test_stream_offload
- Status: selesai (sebelumnya: berjalan (PR dibuka, menunggu CI dan merge pemilik); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-10 (sesi t8-stream-offload, Sonnet 5.5)
- Branch / worktree: fase-14b-t8-stream-offload di .claude/worktrees/fase-14b-t8-stream-offload-b5e741
- Langkah terakhir selesai: tes `test_stream_offload` diubah dari ambang waktu dinding ke bukti urutan
- Langkah berikutnya: CI hijau, merge oleh pemilik
- Menunggu: pemilik (merge)

## Akar
- Tes mengukur waktu dinding (`/health` < 0,2 dtk; penjadwalan < 0,8 dtk), jadi mengukur penjadwal OS, bukan event loop. Direproduksi tanpa mengubah kode produksi: 40 proses Python sibuk (2x inti) membuat 4 dari 17 tes modul gagal (`/health` 1,3 dtk, penjadwalan 0,95 dan 2,28 dtk). Tanpa beban `/health` ~3 ms. Tidak ada kerja sinkron di loop pada kode produksi (mutasi di bawah membuktikan tes memang menangkapnya).
- `Errno 10048` bukan terkait: berasal dari `test_remote_server` yang sengaja mengikat port yang sudah dipakai (`busy.bind(("127.0.0.1", 0))`) untuk menguji pesan "port tidak dapat dipakai". Muncul juga di run hijau. `test_stream_offload` memakai `ASGITransport`, tanpa soket.

## Perbaikan (hanya `services/agent/test_stream_offload.py`)
- Penahan I/O lambat (`time.sleep(1.0)`) diganti `threading.Event` (`gate`) milik tes. `_responsive_responses` melepas `gate` hanya setelah `/health` terjawab >= 5 kali selagi semua worker tertahan; batas 0,2/0,8 dtk dihapus. Pengaman `gate` 10 dtk hanya habis bila loop benar-benar terblokir; lalu sampel < 5 dan tes gagal.
- Tes cancel: ambang `/health` < 0,2 dtk diganti `assertFalse(idle_finished.is_set())` (health terjawab sebelum penulisan idle selesai).
- Tidak ada retry/skip; batas tidak dinaikkan.

## Bukti
- Mutasi: `asyncio.to_thread(_prepare_chat_stream)` diganti panggilan sinkron di loop (sementara, dikembalikan): `test_preparation_and_readability...` gagal di kedua subtes ("0 not greater than or equal to 5"), plus tes cancel temp-path gagal.
- 20x berturut-turut `run_offline_tests.py -k stream_offload`: 20 lulus (17 tes, 0 gagal).
- Beban 40 proses Python sibuk (2x 20 inti): 4 run berturut-turut, 4 lulus (sebelum perbaikan, beban setara: 4 tes gagal dalam satu run).
- Belum diubah (di luar brief): ambang 1,0 dtk lain di berkas yang sama (`wait_for(task, 0.8)`, `< 1.0` pada cancel); tidak gagal di percobaan beban.
