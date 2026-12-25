# Audit 35.9 A3: kanal, Full access, otomasi mandiri (hanya baca)

Basis: `origin/audit-35-9`. Tidak ada kode yang diperbaiki. Temuan C1 sampai C4 di [audit-35-9.md](audit-35-9.md) tidak diulang.

Cara mengulang: tes sementara (tidak di-commit) dari `services/agent`, `WORKS_DATA_DIR` ke folder sementara, `db.reset(":memory:")`. Kanal tiruan, tanpa model.

## Temuan

### D1 (TINGGI, terbukti): satu job milik Bot yang diarsipkan, dipindah, atau dihapus menghentikan seluruh scheduler
- Lokasi: `services/agent/scheduler.py:265-270` (`tick` memanggil `block_reason` per job tanpa menangkap galat); `services/agent/budget_guard.py` (`block_reason`: `except bot_policy.BotPolicyError: raise`); `services/agent/bot_policy.py:741-747`. Arsip, pindah, dan hapus Bot tidak menyentuh `scheduled_jobs` (`services/agent/store/bots.py:547-600`, `services/agent/routers/bots.py:326-348`).
- Akibat: `tick` melempar pada job itu. Job tidak pernah dimajukan, jadi tetap paling tua di antrean (`due_jobs` urut `next_run_at`). Semua job sesudahnya (termasuk jadwal biasa pemilik) dan `_tick_auto_continue` tidak pernah jalan, pada setiap tick, juga sesudah aplikasi dibuka ulang. Tidak ada notifikasi; hanya `tick scheduler gagal: BotPolicyError` di log.
- Cara mengulang: Team, Bot, job Bot yang jatuh tempo, lalu job Team `umum` yang jatuh tempo lebih baru. `bots.archive_bot` (atau `move_bot`, `delete_bot`), lalu `Scheduler(start_run=tiruan).tick()`.
- Hasil: arsip `tick RAISED BotPolicyError bot_archived started []`; pindah `bot_team_mismatch`; hapus `bot_not_found`. Kedua job tetap `active` dengan `next_run_at` lama; tick kedua sama.
- Perbaikan terkecil: di `tick`, tangkap `bot_policy.BotPolicyError` per job: catat run `skipped` dengan kodenya, `advance` job, lanjut ke job berikut. Satu tes per kasus. Menjeda job saat Bot diarsipkan boleh menyusul.

### D2 (RENDAH, terbukti): job tanpa Bot milik Team yang diarsipkan tetap berjalan
- Lokasi: `services/agent/scheduler.py:265-273`; `services/agent/budget_guard.py` (cabang `team_id` tanpa Bot hanya membaca belanja, tidak `archived`); `services/agent/store/bot_teams.py:594-604` (arsip Team tidak menjeda jadwal).
- Cara mengulang: job dengan `team_id` Team Alpha dan `bot_id` kosong, `archive_team`, `tick`.
- Hasil: `archived team, job without bot tick ok, started ['bot job', 'plain job']`.
- Perbaikan terkecil: di `tick`, lewati job yang Team-nya `archived` (bersama perbaikan D1).
