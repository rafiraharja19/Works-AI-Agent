# Perbaikan tes email race (21.6-8)
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-19 (sesi fix-tes-email-race, Sonnet)
- Branch / worktree: claude/fix-tes-email-race-6ac569 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fix-tes-email-race-6ac569
- Langkah terakhir selesai: tes diubah deterministik; PR dibuka
- Langkah berikutnya: merge oleh main chat setelah `ci-ok` hijau
- Menunggu: main chat (merge)

## Akar masalah: tes rapuh, bukan bug kode
`EmailRaceTests.test_two_simultaneous_emails_from_one_sender_start_only_one_run` memakai `await asyncio.sleep(0.05)` lalu melepas `SlowLayer.release`, dengan anggapan 50 ms cukup bagi surat kedua untuk mencapai `_chat`. Sebelum `_chat`, `handle_message` memanggil beberapa `asyncio.to_thread` (cek pengirim, audit). Di laptop padat surat kedua bisa belum sampai ke `_chat` saat 50 ms habis; surat pertama lalu selesai (`_starting` dan `active` kosong lagi), dan surat kedua sah memulai run kedua: `2 != 1`.

Kode benar: di `_chat`, cek `sender in self.active or sender in self._starting` dan `_starting.add(sender)` tidak punya `await` di antaranya, jadi atomik di event loop. Cek `automation_pause` (commit 44e9693e) hanya ada di `poll_once` dan `handle_message_id`, bukan bagian kunci per pengirim; tidak membuka jendela race. `WhatsAppRaceTests` punya pola `sleep(0.05)` sama dan ikut diperbaiki.

## Perbaikan (hanya tes)
`test_channels_21_6_8.py`: helper `until(condition)` menggantikan `sleep(0.05)`. Rilis `SlowLayer` baru setelah surat kedua benar-benar dijawab "masih bekerja" (`gmail.sent` / `sidecar.sent` berisi 1 balasan; balasan pertama baru ada setelah rilis). Itu bukti surat kedua sudah lewat `_chat` sementara yang pertama masih tertahan. Batas 30 dtk hanya agar tidak menggantung.

## Bukti
- Reproduksi mekanisme: `time.sleep(0.2)` disuntik pada cek pengirim surat kedua saja -> tes lama gagal `AssertionError: 2 != 1`. Tes baru dengan injeksi sama (email dan WhatsApp): lulus.
- Tes lama, 30 kali tanpa beban: 0 gagal. Dengan 28 proses pembakar CPU (20 inti): 0 gagal (tidak terpancing secara alami; hanya CI padat yang memicunya).
- Tes baru: 30 kali tanpa beban 0 gagal; 30 kali dengan 28 pembakar CPU 0 gagal (`run_offline_tests.py -k test_channels_21_6_8`, `WORKS_DATA_DIR` sementara).
