# Rencana 36.5: statistik aktivitas di Usage & budget

Status: menunggu keputusan pemilik. Belum ada kode. Mockup: [mockup-statistik-aktivitas.html](mockup-statistik-aktivitas.html) (angka contoh), screenshot di [screenshots/statistik-aktivitas/](screenshots/statistik-aktivitas/).

## Pilihan susunan

| | Susunan | Kuat | Lemah |
|---|---|---|---|
| A | Kartu tambahan di pane Usage & budget: ringkasan, peta hari × jam, tabel Bot, tabel hasil | Langsung terlihat; peta hari × jam paling tajam menjawab "kapan" | Pane yang sudah panjang jadi lebih panjang |
| **B (disarankan)** | Satu baris "Activity" di pane, membuka halaman sendiri (N-1): ringkasan, pesan per hari, jam, asal, Bot/Team, hasil | Pane tetap pendek; ada ruang untuk tren harian | Satu klik tambahan |
| C | Satu kartu di pane dengan satu tabel dan menu "View" | Paling kecil dan paling murah dibuat | Hanya satu sudut pandang sekaligus; tidak ada tren |

Semua: periode 7/30/90 hari lewat menu, angka tertulis di samping atau di dalam grafik (terbaca tanpa warna), grafik batang punya tabel "Show as table", tidak ada biaya atau token (sudah ada di pane).

## Data yang sudah tersimpan

| Angka | Sumber | Sejak |
|---|---|---|
| Pesan yang dikirim, hari aktif, per hari, hari × jam | `messages` (`role='user'`, `origin='owner'`, `created_at`) | Sejak percakapan pertama; tidak dipangkas, hilang bila percakapannya dihapus |
| Asal (Desktop, Web remote, Telegram, WhatsApp) | `conversations.origin_channel` (0063). Ini asal percakapan, bukan per pesan; percakapan lama tercatat `desktop` | 0063 |
| Bot dan Team | `conversations.team_id`, `bot_id` (0086); run terjadwal dari `scheduled_jobs`, workflow dari `workflow_runs`, run lain lewat percakapannya | 0086; sebelumnya "Works (no Bot)", Team bawaan |
| Balasan chat: selesai, dihentikan, gagal | `messages.final_status` (0064); `timeout` dihitung gagal; kosong tidak dihitung | 0064 |
| Run otomatis: selesai, dihentikan, gagal, menunggu | `job_runs`, `background_runs`, `subagent_runs`, `workflow_runs`, `agent_runs` | 90 hari (`log_days`, bisa 31–3650) |
| Menunggu sekarang | `store/activity.collect()` (`waiting_count`) | Keadaan saat ini, bukan per periode |

Pemetaan status: `completed` = Done; `failed`, `budget_exceeded` = Failed; `cancelled`, `interrupted`, `skipped` = Stopped; `needs_approval`, `waiting`, `paused` = Waiting; `running` tidak dihitung. Percakapan `scheduler`, `webhook`, `email` tidak dihitung sebagai pesan atau balasan chat.

Sengaja tidak dipakai:
- `agent_tasks`: hanya 7 hari.
- `usage_calls`: `origin` hanya `chat`, `upkeep`, `look_around`, jadi tidak membedakan jenis kerja. Pemakaian per alat sudah ada di "By tool".
- Persetujuan: `audit_log` (365 hari) mencampur persetujuan kartu dengan perubahan pengaturan; angkanya akan menyesatkan.
- Incognito (tidak disimpan) dan side chat (tabel terpisah).

## Pembanding: Orca

`stablyai/orca` (`src/renderer/src/components/stats/`) menampilkan kartu Agents spawned, Time agents worked, PRs created, serta ringkasan token, biaya, active days, cache share, dan grafik harian. Yang diambil: kartu ringkas, hari aktif, grafik harian. Waktu kerja dan PR tidak diambil (hiasan, atau Works tidak mencatatnya). Di [inventaris-fitur-rujukan.md](inventaris-fitur-rujukan.md) hanya ada entri statistik sesi; tidak ada rincian "Activity Insights".

## Rute baca dan privasi

- `GET /api/usage/activity?days=7|30|90` di `routers/usage.py`: hanya `SELECT` hitungan. Tanggal dan jam dihitung dengan `localtime` (backend satu mesin dengan pemilik). Tanpa tabel, migrasi, atau pelacakan baru.
- Jawaban memuat angka dan nama Bot/Team saja; tanpa isi pesan, judul, atau instruksi.
- Web remote: rute tidak masuk daftar putih `remote_access.ALLOWED` (ditolak bawaan, dikunci dengan tes), dan barisnya disembunyikan di UI remote.
- Bila `log_days` lebih pendek dari periode, halaman menyebut batasnya.

## Irisan (setelah disetujui)

1. Backend: query, rute, tes Python (tes dulu), tes penolakan web remote.
2. UI: susunan terpilih, Vitest, Electron terang/gelap 720/1280, screenshot untuk pemilik.

## Pertanyaan untuk pemilik

1. Susunan mana: A, **B (disarankan)**, atau C?
2. Periode bawaan: **30 hari (disarankan)** atau 7 hari seperti kartu Usage?
3. Jumlah persetujuan yang diberikan/ditolak: **tidak ditampilkan (disarankan)** atau ditampilkan meski datanya campur?
