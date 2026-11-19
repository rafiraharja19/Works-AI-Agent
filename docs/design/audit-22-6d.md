# Audit 22.6-d: batas belanja ditegakkan (M-102)

Audit mini (baca saja) dan tinjauan `securitymaxxing:diff` atas cabang `claude/fase-22-6d-budget-9406dc` terhadap `main`. Konteks yang dibaca: `automation_pause.py`, `scheduler.tick`, `proactive.should_run`, `webhooks.fire` (dan pemanggilnya di `routers/hooks`), `background.start_bg/start_delegate/adopt`, `subagents.py:282`, `provider_router._record_model_tokens`, `store/usage_calls.py`, `LocalAccessMiddleware` dan daftar putih remote.

## Audit mini
- Semua berkas di kolom Berkas rencana ada dan fungsinya sesuai. `usage_calls.month_cost` (14c-3) sudah disiapkan untuk 22.6-d dan dipakai apa adanya (hanya mesin `works`, panggilan tanpa harga tidak menambah).
- **Urutan jeda 22.6-b dan batas:** rencana tidak menetapkan, ditanyakan ke pemilik. **Keputusan pemilik 2026-11-19 (pilihan 3):** keduanya dilaporkan. `paused` menang di UI, balasan kanal, dan webhook; `budget_exceeded` tetap tercatat di `audit_log` (sekali per bulan per pemicu) bila batas juga terlampaui. Notifikasi 80%/100% tetap satu kali per bulan.
- Keputusan kecil yang tidak ditetapkan rencana (dicatat, mengikuti pola yang ada): batas `0` = tanpa batas (sama dengan "0 = tanpa batas" anggaran per tugas); jadwal yang jatuh tempo saat batas tercapai tidak maju (sama dengan jeda: mengikuti `catch_up` setelah batas dinaikkan atau bulan berganti), tidak dicatat sebagai run `skipped` supaya jadwal sekali jalan tidak hilang; `adopt` (memindahkan giliran chat yang sudah berjalan ke latar) tidak diblokir karena bukan awal giliran baru.
- Belajar latar (`learning_turn`, kurator, kebiasaan) tidak termasuk empat pemicu rencana dan tidak diblokir; ia punya kuota sendiri (`learning_quota`). Dicatat sebagai batas.
- Berkas di luar daftar irisan: `provider_router.py` (satu panggilan `check_thresholds` setelah pencatatan biaya, agar notifikasi terkirim saat batas terlewati, bukan menunggu pemicu), `routers/chat-notice` sisi UI (`lib/chat-notice.ts`, `components/chat-notice.tsx`, `routes/chat.tsx`, `lib/settings-api.ts`), tes (`test_budget_guard.py`, `test_route_inventory.py`, tes Vitest), dokumen (`services/agent/docs/*.md`, `apple-design.md` §11), dan skrip uji Electron.

## Temuan tinjauan diff
| ID | Berat | Temuan | Status |
|---|---|---|---|
| F-1 | Sedang | Versi awal `budget_guard.block_reason` membungkus pemeriksaan jeda dan batas dalam satu `try/except` yang mengembalikan None. Galat membaca `app_settings` akan membuat pemeriksaan jeda gagal-terbuka (otomasi jalan saat dijeda), padahal sebelum diff galat itu menggagalkan pemicu. Pelemahan kontrol 22.6-b. | **Ditutup:** pemeriksaan jeda di luar `try`; hanya pembacaan biaya yang gagal-terbuka (dicatat di log). Perilaku gagal-terbuka untuk batas dipilih agar kerusakan tabel biaya tidak mematikan semua otomasi. |
| F-2 | Info | Rute baru `GET /api/settings/budget/status` terdaftar di router yang sama dengan `GET/PUT /api/settings/budget`, di belakang `LocalAccessMiddleware`, tidak masuk daftar putih remote (`test_remote_access`, `test_route_inventory` lulus). Memuat angka belanja, sama sensitifnya dengan `/api/usage`. | Tidak ada tindakan. |
| F-3 | Info | Webhook: `budget_exceeded` (503) hanya setelah token sah, seperti `paused`; token salah tetap 401 (diuji). Tanpa kebocoran keadaan ke penelepon asing. | Tidak ada tindakan. |
| F-4 | Info | Audit `budget_exceeded` memuat hanya pemicu dan bulan (tanpa jumlah, isi, atau rahasia); penanda notifikasi memuat bulan dan tingkat. Set dedup di memori dibatasi (bulan x pemicu). | Tidak ada tindakan. |
| F-5 | Info | Tanpa dependensi baru, tanpa rahasia baru, tanpa SQL mentah dari masukan: batas divalidasi (`ge=0`, `le=1_000_000`, bukan bool) oleh model dan `update_settings`; bulan dihitung dari jam server. | Tidak ada tindakan. |

Verdict: aman digabung setelah F-1 (sudah ditutup). Tidak ada butir pemblokir tersisa.

## Sisa yang tidak teruji
- Notifikasi desktop OS saat batas terlewati: baris `notifications` (riwayat + desktop) diuji; tampilan toast OS tidak diklik manual.
- Panggilan penyedia nyata tidak diuji (tanpa kunci API); jalur pencatatan diuji dengan penyedia palsu dan `_record_model_tokens` yang ditiru.
