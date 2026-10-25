# Tugas terjadwal (Fase 5)

Semua dikonfigurasi pengguna (API sekarang, UI di Fase 8); tidak ada jadwal yang tertanam di kode.

## Satu tugas
| Bagian | Isi |
|---|---|
| `name`, `instruction` | Nama dan instruksi untuk agent (teks bebas) |
| `schedule_kind` + `schedule_spec` | `once {at}`, `interval {every_minutes, start?}`, `daily {time}`, `weekly {days, time}` (0 = Senin), `cron {expr}` (5 field) |
| `status` | `active`, `paused`, `done` (tugas sekali yang sudah berjalan) |
| `catch_up` | `run_once` (default): jadwal terlewat dijalankan SATU kali begitu aplikasi hidup; `skip`: hanya dicatat |
| `max_seconds`, `max_steps` | Anggaran waktu dan langkah tool khusus tugas ini (Run Manager + `RunContext.max_steps`) |
| `notify` | `{"channels": ["history", "desktop"], "on": ["completed", "failed", "needs_approval", "missed"]}` |

Zona waktu: `WORKS_TIMEZONE` atau zona lokal mesin. Jadwal `once` yang waktunya sudah lewat ditolak saat dibuat.

## Eksekusi
`scheduler.Scheduler` (tick 15 dtk; `AGENT_SCHEDULER=off` mematikan) menjalankan tugas jatuh tempo sebagai giliran chat baru lewat
`ChannelLayer.receive_message` (kanal `scheduler`): percakapan baru berjudul `Jadwal: <nama>`, log event Run Manager, bisa dihentikan
(`POST /api/schedule/runs/{id}/stop`). Terlambat > 120 dtk dianggap terlewat (aturan `catch_up`). Eksekusi yang masih berjalan saat jadwal berikutnya tiba
tidak ditumpuk (`skipped`, `overlap`). `run-now` tidak menggeser jadwal. Backend yang dimulai ulang menandai eksekusi `running` lama sebagai `interrupted`.

**Tanpa pengguna hadir:** tindakan berisiko (tulis file, shell, MCP non-baca) berhenti di kartu persetujuan dan eksekusi berstatus `needs_approval`;
tidak pernah dijalankan otomatis. Pengguna menjawab kartu itu di percakapan terkait (Fase 8 UI) atau lewat channel layer.

Status eksekusi (`job_runs.status`): `running`, `completed`, `failed`, `cancelled`, `budget_exceeded`, `needs_approval`, `skipped`, `interrupted`.

## Notifikasi
Satu baris per kanal terpilih di `notifications`: `history` (daftar di aplikasi), `desktop` (stream SSE `GET /api/notifications/stream` untuk notifikasi OS di Electron).
`telegram` bisa dipilih sejak Fase 12.5: gateway Telegram mengirim notifikasinya ke ID yang diizinkan (lihat remote.md). Menambah tujuan baru = menambah nama di `store.jobs.NOTIFY_CHANNELS_AVAILABLE`.

## Belum dikerjakan
* UI "Tugas Terjadwal" dan notifikasi OS (Fase 8); aplikasi hidup otomatis saat laptop menyala (Electron, Fase 8).
* Subagent paralel (bagian lain Fase 5).
* Penegakan izin per-tugas yang lebih rinci (mis. daftar tool yang boleh dipakai tugas tertentu).

## Workflow yang bisa dilanjutkan (15.5-g, `workflows.py`)
Urutan langkah buatan pengguna (maks 20): `agent` (satu giliran agent penuh) dan `approval` (berhenti sampai pengguna menyetujui). Semua langkah agent satu run berbagi SATU percakapan baru "Workflow: ..." sehingga konteks mengalir; keluaran langkah dan `input` hanya disisipkan sebagai data tidak tepercaya (`{{steps.<id>.output}}`, `{{input}}`, hanya merujuk langkah sebelumnya). Tool berisiko tetap lewat kartu: giliran yang berhenti menunggu jawaban membuat run `paused` (`needs_approval`) sampai pengguna menjawab di percakapan lalu menekan Resume.

* **Ketahanan restart:** tiap perubahan (mulai langkah, hasil, posisi) disimpan sebelum langkah berikutnya, dan run memakai snapshot definisi. Saat backend mulai `recover()` mengubah run `running` menjadi `paused` (`backend_restarted`); run `waiting` tetap menunggu dan `approve` memulai drivernya lagi. `resume` melanjutkan dari `current_step` tanpa mengulang langkah selesai; langkah yang terputus dijalankan ulang (bisa terulang sekali bila sempat berefek samping). Shutdown di tengah langkah juga menghasilkan `paused` (`interrupted`), bukan gagal.
* **Batas:** maks 2 run `running` bersamaan; tiap langkah agent 600 dtk dan 6 langkah tool; perubahan status memakai update bersyarat sehingga run yang dibatalkan tidak hidup lagi. Hasil/penghentian memicu notifikasi (riwayat + desktop). UI: tab Workflows di halaman Tasks.
