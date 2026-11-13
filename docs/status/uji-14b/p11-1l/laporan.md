# 11.1l Status "Waiting for <profil>" subagen: laporan

Dasar usulan: [usulan.md](usulan.md) (Opsi A, disetujui pemilik 2026-11-13). PR 462.

## Yang berubah
- **Migrasi** `0072_subagent_waiting.sql`: `subagent_runs` dibangun ulang (status `waiting`, kolom `waiting_for_run_id`); `subagent_run_events` ikut dibangun ulang supaya FK-nya tidak menunjuk tabel `_v1` yang di-DROP.
- **Tool `delegate`**: `tasks[].after` (satu ketergantungan, indeks sub-tugas lain, tanpa siklus, tidak boleh menunjuk sub-tugas yang ditolak). `after` tidak valid menolak seluruh panggilan (`invalid_after`) sebelum apa pun jalan.
- **Eksekusi** (`subagents.run_batch`, dipakai foreground dan `background.start_delegate`): semua baris dibuat dulu (dependen berstatus `waiting`, sumber dibuat lebih dulu); dependen dijalankan saat sumber `completed` dengan hasil sumber ditambahkan ke instruksi (`<subagent_result>`, `untrusted.NOTICE`, tag di-escape, dibatasi `max_result_chars` sumber). Sumber gagal/batal/budget/needs_approval membuat dependen `failed` (`dependency_failed`), berantai. Induk batal membatalkan dependen.
- **Stop** pada run `waiting`: `request_stop` langsung `cancelled`; Stop terdaftar saat baris dibuat; router `POST /api/subagents/runs/{id}/stop` menerima `waiting`.
- **Dampak**: `mark_interrupted_runs` ikut membatalkan `waiting`; `retention` tidak menghapus `waiting`; `seen_at` tidak menandai `waiting`; Activity memetakan `waiting` ke `running` (alasan `dependency`), jadi tidak masuk Inbox; ringkasan latar menulis "Skipped" untuk `dependency_failed`. `GET /api/subagents/runs` menambah `waiting_for_run_id` dan `waiting_for_profile`.
- **UI** `subagents-card.tsx`: label "Waiting for {profil}", run `waiting` tetap kartu aktif dengan Stop, polling mencakup `waiting`, `dependency_failed` dijelaskan. Nama profil tidak lagi terjepit status panjang (status yang terpotong, `title` memuat teks penuh).
- **Seed demo** (`--demo-running`): run `waiting` "Penulis" menunggu run Peneliti. **Gerbang**: keadaan baru `menunggu` (mock `#a2`, Works kartu `data-status="waiting"`).

## Verifikasi
- `run_offline_tests.py`: 5061 tes, 0 gagal, 0 error, 8 skip (353 modul).
- Tes baru `test_subagent_waiting.py` (18): naik dari 0071 dengan baris + event semua status (isi sama, FK bersih, `integrity_check` ok, tanpa tabel `_v1`, CHECK menerima `waiting` dan menolak nilai lain, cascade event, indeks ada), parse `after` (siklus, diri sendiri, tipe, di luar daftar, sumber ditolak), waiting terlihat saat sumber jalan, inject hasil + escape tag, `dependency_failed` berantai dan untuk `needs_approval`, Stop waiting, induk batal, kuota, diamond, dependen sebelum sumber, restart, retensi, Activity (`running`/`dependency`, bukan keputusan), `seen_at`, klaim atomik.
- vitest `src/components/inspector`: 60 lulus (2 tes baru untuk waiting).
- Gerbang Electron `subagen`, 1280/1712 terang+gelap, backend memakai `WORKS_DATA_DIR` sementara: foto di [gerbang/](gerbang/index.html), keadaan `menunggu` dan `awal` difoto ulang sesudah perbaikan terakhir.

## Beda yang tersisa
- Rail Works ±250 px, mockup 330 px (11.1i): "Waiting for peneliti" terpotong di rail sempit; `title` memuat teks penuh. Nama demo "Peneliti/Penulis" (seed Indonesia) vs "researcher/writer" di mockup.
- Durasi kartu dependen dihitung dari pembuatan baris (termasuk masa menunggu); mockup menghitung dari nol saat mulai. Satu dependensi per sub-tugas (sesuai persetujuan); beberapa dependen dari satu sumber jalan paralel.
- Foto `browser-kontrol`/`browser-jejak-kosong`: Works belum ada data (di luar 11.1l, sama seperti 11.1i).
- Tidak diuji: jalur latar (`background=true`) dengan `after` hanya lewat `run_batch` yang sama (tes `test_background` lama hijau, tanpa tes khusus `after` latar).
