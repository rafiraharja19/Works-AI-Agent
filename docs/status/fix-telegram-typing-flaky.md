# Status: Stabilkan tes `test_typing_is_refreshed_while_the_turn_runs` (`fix-telegram-typing-flaky`)

- Status: selesai (sebelumnya: siap PR (menunggu CI `ci-ok` dan merge pemilik); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-12-02 07:36 WIB (worker Orca Works Backend, Antigravity)
- Branch / worktree: `fix-telegram-typing-flaky` di `D:\Works-AI-Agent\fix-telegram-typing-flaky`
- Rujukan: CI `main` merah di `0b086734` (run 46777327331, backend shard 3/4), persetujuan pemilik 2026-12-02 (item 55).

## Penyebab
`services/agent/test_telegram_progress.py` (`GatewayProgressTests.test_typing_is_refreshed_while_the_turn_runs`) sebelumnya menunggu penyegaran `sendChatAction` hanya dengan `for _ in range(30): await asyncio.sleep(0)`. Padahal `TelegramGateway._chat_claimed` dan `_follow` (`services/agent/telegram_gateway.py` baris 461, 472, 505) melakukan tiga panggilan `await asyncio.to_thread(...)` ke SQLite sebelum `_keep_typing` mulai berjalan. Di runner Windows yang sibuk, 30 putaran `asyncio.sleep(0)` dapat selesai sebelum `asyncio.to_thread` pertama kembali sehingga `sendChatAction` masih 0 (`AssertionError: 0 not greater than or equal to 3`). Tidak ada bug pada kode produksi `_keep_typing` maupun `_follow`.

## Audit pola `asyncio.sleep` pada berkas tes Telegram
Seluruh berkas `services/agent/test_telegram_*.py` diperiksa (`test_telegram_progress.py`, `test_telegram_gateway.py`, `test_telegram_media.py`, `test_telegram_extras.py`, `test_telegram_routes.py`, `test_telegram_voice.py`):
- `test_telegram_progress.py:245-246` (`test_typing_is_refreshed_while_the_turn_runs`): `for _ in range(30): await asyncio.sleep(0)` menunggu kejadian lintas `asyncio.to_thread` — **diperbaiki**.
- `test_telegram_progress.py:251-252` (`test_typing_is_refreshed_while_the_turn_runs`): `for _ in range(10): await asyncio.sleep(0)` sesudah `await task` selesai — dipertahankan karena deterministik (tidak ada `to_thread` aktif, hanya memastikan `_keep_typing` di atas `FakeTime` tidak mengirim lagi).
- `test_telegram_progress.py:109, 115, 150` (`BubbleTests`): memakai `FakeTime` penuh di memori tanpa `to_thread` — aman, tidak diubah.
- `test_telegram_gateway.py:192, 364` dan `test_telegram_media.py:229, 254`: memakai `await asyncio.sleep(0.05)` (bukan pola `for _ in range(N): await asyncio.sleep(0)`). Dicatat sebagai kandidat perbaikan terpisah bila suatu saat tidak stabil; tidak diubah pada irisan ini.
- `test_telegram_extras.py`, `test_telegram_routes.py`, `test_telegram_voice.py`: tidak memakai `asyncio.sleep`.

## Perubahan
- `services/agent/test_telegram_progress.py`: menambahkan helper `GatewayProgressTests.wait_until(predicate, timeout=5.0)` (mengulang `await asyncio.sleep(0)` lalu `0.001` dtk setelah 50 tik sampai kondisi terpenuhi atau batas waktu dinding 5 dtk) dan mengganti `for _ in range(30): await asyncio.sleep(0)` di `test_typing_is_refreshed_while_the_turn_runs` dengan `await self.wait_until(lambda: len(self.client.sent("sendChatAction")) >= 3)` dalam blok `try/finally` agar `gate.set()` + `await task` selalu bersih. Kode produksi tidak diubah.

## Hasil tes
- `run_offline_tests.py -k test_telegram_progress` 20 kali berturut-turut: **20/20 lulus** (17 tes per eksekusi, 0 gagal, 0 galat, 0 skip).
- `run_offline_tests.py --shard 3/4`: **1303/1303 lulus** (95 modul, 0 gagal, 0 galat, 1 skip, 0 koneksi non-loopback diblokir).
