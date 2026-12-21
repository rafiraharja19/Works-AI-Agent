# Audit Akhir Fase 31b — Ketahanan Model

Tanggal: 2026-12-21  
Cabang audit: `fase-31b-9-audit` (dasar `main` @ `add541d6`)  
Acuan: [adr-31b-ketahanan-model.md](adr-31b-ketahanan-model.md), [rencana-fase-31b-31d.md](rencana-fase-31b-31d.md), `AGENTS.md`  
Cakupan commit: `31b.0` (`2b51e577`, #1039), `31b.1 🔒` (`31ee96ce`, #1041), `31b.2` (`c1147f06`, #1043), `31b.3` (`65ae927b`, #1045), `31b.4` (`d933522d`, #1047), `31b.5` (`8d545fa0`, #1048), `31b.6 🔒` (`add541d6`, #1051).

---

## Ringkasan & Verdict

- **Verdict:** **LULUS AUDIT 31b.9** (seluruh temuan Blocker & Sedang ditutup oleh `31b.9b`)
- **Temuan awal `31b.9`:** **1 Blocker (Tinggi)**, **2 Sedang**, **8 Ringan / Catatan Lanjut** → **0 Blocker / 0 Sedang tersisa**
- **Pengujian terfokus (`--strict-network`):** **12/12 modul lulus** (**149 tes**, `failure=0`, `error=0`, `skip=0`, **0 upaya koneksi keluar**).
- **Kepatuhan cakupan:** Audit `31b.9` baca-saja; perbaikan `31b.9b` hanya menyentuh backend (`services/agent/`) dan pembaruan status dokumen ini tanpa migrasi SQLite baru.

*(Lihat bagian [4. Status Perbaikan `31b.9b`](#4-status-perbaikan-31b9b) di bawah untuk bukti penutupan `B-1`, `S-1`, dan `S-2`.)*

---

## 1. Hasil Audit Invarian `securitymaxxing`

| Invarian | Irisan | Status | Bukti Kode & Catatan |
|---|---|---|---|
| **Rahasia API mentah** tidak masuk `provider_key_state`, `model_health`, `provider_rate_limits`, `auto_continue_tasks`, `messages.model_switches`, SSE, `/api/readiness`, `/api/usage/limits`, `audit_log` | `31b.1`–`31b.6` | **Lulus** (dengan catatan `R-1`) | `0085_key_cooldown_and_model_health.sql` & `0088_provider_rate_limits.sql` menegakkan `CHECK (ref LIKE 'env:%' OR ref LIKE 'secret:%')` (dan `'__default__'` untuk rate-limit lokal). `key_pool.disable()`/`cooldown()` hanya menyimpan `ref`, kode status int, dan alasan tetap. `sanitize_model_switch()` (`services/agent/response_telemetry.py`) mengganti `detail` dengan kamus `MODEL_SWITCH_DETAILS`. `auto_continue.sanitize_error_code()` membatasi ke `^[a-z0-9_:-]{1,64}\Z`, dan `public_task()` (`services/agent/store/auto_continue.py:94`) tidak pernah memulangkan `resume_state_json`. `GET /api/readiness` (`services/agent/provider_admin.py:854-863`) tidak mengembalikan kunci atau pesan galat mentah. `GET /api/usage/limits` (`services/agent/routers/usage.py:161`) hanya memakai `key_pool.public_keys()` (`ref` + `hint` 4 karakter terakhir untuk kunci ≥ 12 karakter). |
| **Pasca-delta** (tidak ada retry/fallback setelah delta pertama di-yield) | `31b.2` | **Lulus** | `services/agent/gemini_client.py:945-970`: `delivered` dan `state.last_delivered` diset `True` segera sebelum `yield delta`; di blok `except`, `if delivered: raise` mencegah retry, pindah kunci, maupun pindah model. `KeyPoolAdapter.stream()` (`services/agent/provider_router.py:815-821`) menerapkan penjaga `if started ...: raise`. |
| **Anti-ulang tool berefek samping** (`resume_loop`, `resume_guard`, `work_mode`/`approval_policy`, klaim atomik, `UNIQUE` partial index, batas `attempt`, `automation_paused`/`budget_guard`, `incognito`/`side_chat`) | `31b.6 🔒` | **Gagal pada propagasi `tainted_by` (`B-1`)**; mekanisme lain **Lulus** | `mode='resume_loop'` dipakai saat `tools_executed > 0 or start_iteration > 0` (`services/agent/gemini_client.py:1245`), divalidasi `validate_auto_continue_state()` (`services/agent/resume_guard.py`) dengan `allow_approval=False`. Klaim atomik memakai `UPDATE ... SET status = 'running' WHERE id = ? AND status = 'pending'` (`services/agent/store/auto_continue.py`). `UNIQUE` partial index `auto_continue_one_active_per_conv` mencakup `('pending', 'running')` (`0089_auto_continue_tasks.sql:24-26`). `MAX_AUTO_CONTINUE_ATTEMPTS = 2` dicek di `schedule_task()` dan `_maybe_schedule_auto_continue()`. `scheduler.py:230` mengecek `budget_guard.block_reason("auto_continue")` (mencakup `automation_pause.paused()` dan batas belanja). `incognito`/`side_chat_mode` ditolak di `_maybe_schedule_auto_continue()`. `work_mode` dibaca ulang dari DB dan dicek `allowed_for_channel()` (`scheduler.py:111-113`, `resume_response.py:881-883`). **Celah:** `tainted_by` hilang pada `resume_loop` dan `retry_turn` (lihat **B-1**). |
| **Remote allowlist** (endpoint baru tidak bocor ke `remote_access.ALLOWED`) | `31b.1`, `31b.4`, `31b.5`, `31b.6` | **Lulus** | Diverifikasi terhadap `services/agent/remote_access.py:39-61` dan `services/agent/test_route_inventory.py:129-130,263,311,433`: `POST /api/models/{model_id}/health/reset`, `GET /api/readiness`, `GET /api/usage/limits`, `GET /api/conversations/{conversation_id}/auto-continue`, dan `DELETE /api/conversations/{conversation_id}/auto-continue` **tidak** ada di `ALLOWED`. |
| **Semantik `"unknown"` vs `0`** | `31b.5` | **Lulus** | `services/agent/store/rate_limits.py:72-80`: jendela `unknown` tidak pernah menimpa `known` dan menyimpan `limit_value = NULL`, `remaining_value = NULL`. `services/agent/routers/usage.py:100-128`: jendela tanpa header dikembalikan sebagai `status: "unknown"`, `limit: null`, `remaining: null`, `used_pct: null`, `warning_80: false`; `warning_80` hanya `True` bila `status == "known"`, `used_pct >= 80.0`, dan `not stale`. |
| **0 panggilan jaringan keluar pada `GET /api/readiness`** | `31b.4` | **Lulus** | `provider_admin.readiness()` (`services/agent/provider_admin.py:690-863`) murni membaca SQLite dan cache memori (`key_pool`, `model_health`, `provider_usage`, `budget_guard`, `resolve_secret`). Diverifikasi oleh `test_readiness_api.py` (14/14 lulus, 0 upaya koneksi keluar). |

---

## 2. Daftar Temuan

### Blocker (Kritis / Tinggi)

#### B-1 — Penanda taint `tainted_by` hilang pada `auto_continue` (`resume_loop` dan `retry_turn`) [`31b.6 🔒`, Tinggi]
- **Lokasi bukti:**
  - `services/agent/chat_pipeline/stream_response.py:232-286`: `_maybe_schedule_auto_continue()` menyusun `resume_state` tanpa menyalin `run_context.tainted_by()`.
  - `services/agent/scheduler.py:114-123`: `default_start_auto_continue()` (cabang `resume_loop`) memanggil `layer.runs.start(...)` tanpa meneruskan `tainted_by`.
  - `services/agent/scheduler.py:158`: `default_start_auto_continue()` (cabang `retry_turn`) memanggil `layer.start_chat(...)` tanpa meneruskan `tainted_by` (padahal taint awal dari lampiran web dapat dipasang oleh `services/agent/routers/chat_stream.py:107`).
  - `services/agent/chat_pipeline/resume_response.py:884-887`: `_stream_auto_continue_loop()` tidak memulihkan `tainted_by` ke `run_context.outcome`, walaupun baris `986` (`resume_response.py:986`) dan `352` sudah mengharapkan `tainted_by` di `resumable_state`.
- **Dampak keamanan:** Bertentangan dengan invarian `26b.9b S1` (`services/agent/channels.py:130-144`, `services/agent/pending_tool_calls.py:201` — *"taint bertahan lewat jeda & lintas kanal"*). Karena `channel="scheduler"` termasuk `AUTO_CHANNELS` (`services/agent/work_mode.py:24`), giliran dalam mode `auto` yang tercemar konten web/browser lalu gagal kuota 429 dan dilanjutkan otomatis akan berjalan dengan `run_context.tainted_by() == None`. Akibatnya, penjaga kartu izin berbasis taint di `services/agent/tools_local.py:727,814` dan penjaga klik elemen netral di `services/agent/browser_control.py:446` tidak aktif pada iterasi lanjutan.
- **Perbaikan disarankan:** Simpan `tainted_by = run_context.tainted_by()` pada `resume_state` (untuk `resume_loop`) dan/atau kolom khusus pada `auto_continue_tasks` (agar `retry_turn` juga tercakup), lalu teruskan ke `layer.runs.start(..., tainted_by=...)` dan `layer.start_chat(..., tainted_by=...)` di `scheduler.py` mengikuti pola `channels.py:130-144`. Tambahkan tes regresi taint bertahan melewati `auto_continue` di `test_auto_continue.py`.

---

### Sedang

#### S-1 — Slot probe `half_open` dapat nyangkut permanen saat `QuotaGuardedAdapter._prepare()` gagal [`31b.1 🔒`]
- **Lokasi bukti:**
  - `services/agent/gemini_client.py:915`: `model_health.try_acquire(state.model)` mengubah breaker ke `half_open` dan mencatat model di `_in_flight_probes` (`is_probe = True`).
  - `services/agent/provider_router.py:507` (serupa di baris `541`, `559`, `582` untuk `embed`, `generate`, `decide`): `prepared = self._prepare(request)` dipanggil **sebelum** blok `try ... except ... finally` yang memanggil `model_health.release_probe()` / `record_failure()`.
  - `services/agent/gemini_client.py:951,963,1022`: karena `handled_by_quota` bernilai `True` dan `failed = True`, `gemini_client.py` melewatkan `model_health.record_failure()` maupun `model_health.release_probe(current_model)` di `finally`.
- **Dampak:** Bila kuota harian lokal habis (`_check_quota`) tepat saat sebuah model mendapat slot probe `half_open`, entri `_in_flight_probes` tidak pernah dihapus sehingga `model_health.is_open()` terus mengembalikan `True` hingga backend restart atau reset manual (`POST /api/models/{model_id}/health/reset`).
- **Perbaikan disarankan:** Pindahkan `prepared = self._prepare(request)` ke dalam blok `try` pada `QuotaGuardedAdapter` (atau panggil `model_health.release_probe(request.model)` ketika `_prepare()` melempar).

#### S-2 — Baris `auto_continue_tasks` berstatus `running` yatim pasca-crash tidak dibersihkan saat startup [`31b.6 🔒`]
- **Lokasi bukti:**
  - `services/agent/store/auto_continue.py:208`: `expire_stale()` hanya menyaring `WHERE status = 'pending'`.
  - `services/agent/scheduler.py:189`: startup memanggil `job_store.mark_interrupted_runs()`, tetapi tidak ada pembersihan setara untuk baris `auto_continue_tasks` yang tertahan di `status = 'running'` akibat crash proses.
  - `services/agent/store/migrations/0089_auto_continue_tasks.sql:24-26`: `UNIQUE` partial index `auto_continue_one_active_per_conv` mencakup `status IN ('pending', 'running')`.
- **Dampak:** Jika backend berhenti paksa tepat saat tugas auto-continue berstatus `running`, percakapan tersebut tidak akan bisa menjadwalkan auto-continue baru hingga baris yatim diubah statusnya secara manual.
- **Perbaikan disarankan:** Tambahkan fungsi pemulihan saat startup di `scheduler.loop()` yang menandai baris `running` tanpa run aktif menjadi `failed` (kode `interrupted`).

---

### Ringan / Catatan Lanjut

- **R-1 — Redaksi pesan galat belum seragam di `raise_for_status` dan `_decision_error`:** `services/agent/providers/common.py:431` (`raise_for_status`) dan `services/agent/providers/gemini.py:274` (`_decision_error`) belum melewati `_SENSITIVE_KEY_RE` seperti `gemini.py:map_api_error`. Tidak ada kebocoran pada sink persisten maupun respons API 31b saat ini, tetapi redaksi di sumber memperkuat *defense-in-depth*.
- **R-2 — Token `run_context.set_current` tidak di-reset pada cabang non-bot `_stream_auto_continue_loop`:** `services/agent/chat_pipeline/resume_response.py:872` menyimpan `policy_ctx_token` hanya bila `bot_id is not None`, sedangkan pemanggilan di baris `884` tidak menyimpan token untuk di-reset di `finally` (terisolasi per `asyncio.Task`, namun kurang simetris).
- **R-3 — `readiness()` memakai `time.time()` langsung untuk `daily_limit_reached`:** `services/agent/provider_admin.py` (cabang `daily_request_limit`) tidak memakai clock suntikan seperti `key_pool._now()` / `model_health._now()`, sedikit mengurangi determinisme uji waktu.
- **R-4 — Pengarsipan percakapan tidak membatalkan `auto_continue` lebih awal:** `archive_conversation()` di `services/agent/routers/conversations.py:254` tidak memanggil `supersede_for_conversation()`. Aman karena `services/agent/scheduler.py:245-246` menandainya `superseded` saat jatuh tempo, namun UX dapat lebih rapi bila dibatalkan seketika.
- **R-5 — Validasi isi `tool_activity`/`earlier_artifacts` di `resume_guard.py`:** hanya memvalidasi batas panjang dan tipe `list`/`dict` (setara `pending_tool_calls`). Aman karena `public_task()` membuang `resume_state_json`.
- **R-6 — `run_offline_tests.py -k` hanya mendukung satu substring:** ekspresi `"modA or modB"` gagal dicocokkan; verifikasi 12 modul dijalankan per modul dalam loop PowerShell dengan `--strict-network`.
- **R-7 — `model_health.reset_for_provider("gemini")` menyapu model tanpa baris `provider_models`:** `services/agent/model_health.py:323` menghapus semua entri `model_health` yang tidak terdaftar di provider lain saat kunci Gemini di-reset. Perilaku sesuai default router saat ini, perlu diingat bila kelak ada model fallback yatim non-Gemini.
- **R-8 — Pembaruan `docs/ARCHITECTURE.md` bagian provider belum dikerjakan di PR dokumen ini:** sesuai batasan tugas audit baca-saja (`docs/design/audit-31b-ketahanan-model.md` saja), pembaruan `docs/ARCHITECTURE.md` yang disebut `rencana-fase-31b-31d.md:36` dilanjutkan setelah perbaikan **B-1**.

---

## 3. Verifikasi Pengujian Offline Terfokus (`--strict-network`)

Dijalankan dari `services/agent/` memakai `.venv/Scripts/python.exe run_offline_tests.py -k <modul> --strict-network`:

| Modul | Tes | Gagal | Error | Skip | Durasi (dtk) | Upaya Koneksi Keluar |
|---|---:|---:|---:|---:|---:|---:|
| `test_key_pool_persistence.py` | 7 | 0 | 0 | 0 | 4.00 | 0 |
| `test_model_health.py` | 6 | 0 | 0 | 0 | 5.59 | 0 |
| `test_fallback_chain.py` | 12 | 0 | 0 | 0 | 13.71 | 0 |
| `test_model_switch.py` | 13 | 0 | 0 | 0 | 21.89 | 0 |
| `test_readiness_api.py` | 14 | 0 | 0 | 0 | 15.45 | 0 |
| `test_usage_limits.py` | 14 | 0 | 0 | 0 | 6.40 | 0 |
| `test_auto_continue.py` | 8 | 0 | 0 | 0 | 15.07 | 0 |
| `test_resume_guard.py` | 52 | 0 | 0 | 0 | 3.70 | 0 |
| `test_docs_sync.py` | 4 | 0 | 0 | 0 | 0.82 | 0 |
| `test_route_inventory.py` | 3 | 0 | 0 | 0 | 0.47 | 0 |
| `test_repo_hygiene.py` | 9 | 0 | 0 | 0 | 23.48 | 0 |
| `test_logging_privacy.py` | 7 | 0 | 0 | 0 | 6.07 | 0 |
| **Total (12 modul)** | **149** | **0** | **0** | **0** | **116.65** | **0** |

*Catatan:* Total waktu dinding eksekusi loop termasuk overhead startup Python: 4m45s.

---

## 4. Status Perbaikan `31b.9b`

Cabang perbaikan: `fase-31b-9b-audit-fixes` (basis `main` @ `4624fa14`, #1054)  
Migrasi SQLite baru: **tidak ada** (`tainted_by` untuk `retry_turn` disimpan di kolom `auto_continue_tasks.resume_state_json` yang sudah ada dan tetap disaring `public_task()`).

| ID | Status | Ringkasan Perbaikan & Berkas | Bukti Tes Regresi |
|---|---|---|---|
| **B-1** (Tinggi) | **TERTUTUP** | `resume_guard.py`: validasi `tainted_by` (non-empty `str <= 80` bila ada). `store/auto_continue.py`: `schedule_task()` menyimpan `resume_state` JSON saat diberikan pada `retry_turn`. `chat_pipeline/stream_response.py`: `_maybe_schedule_auto_continue()` menyalin `tainted_by` ke `resume_state` untuk `resume_loop` dan `retry_turn`. `scheduler.py`: `default_start_auto_continue()` memvalidasi & meneruskan `tainted_by` ke `layer.runs.start(...)` dan `layer.start_chat(...)` (plus fallback `untrusted.web_attachment_taint()` untuk `retry_turn` dan fail-closed pada metadata korup). `chat_pipeline/resume_response.py`: `_stream_auto_continue_loop()` memulihkan `tainted_by` ke `run_context` dan mereset `run_ctx_token`/`policy_ctx_token` secara simetris (LIFO) di `finally`. | `test_auto_continue.py`: `test_tainted_by_survives_resume_loop_and_enforces_guards_in_auto_mode`, `test_tainted_by_survives_retry_turn_and_rejects_corrupt_metadata` |
| **S-1** (Sedang) | **TERTUTUP** | `provider_router.py`: `QuotaGuardedAdapter._prepare_or_release()` membungkus `_prepare()` dan melepas slot probe `half_open` lewat `model_health.release_probe(request.model)` sebelum melempar ulang (tanpa menghukum cooldown kunci tunggal atau breaker model pada kuota lokal); dipakai di `stream`, `embed`, `generate`, dan `decide`. `gemini_client.py`: blok `finally` memanggil `model_health.release_probe(current_model)` bila `is_probe and not completed` (idempoten). | `test_model_health.py`: `test_half_open_probe_released_when_quota_guarded_prepare_fails` |
| **S-2** (Sedang) | **TERTUTUP** | `store/auto_continue.py`: `mark_orphaned_running_failed()` menandai baris `running` yatim pasca-crash sebagai `failed` dengan `error_code = 'interrupted_restart'` agar `UNIQUE` partial index `auto_continue_one_active_per_conv` tidak mengunci percakapan. Dipanggil di `main.py` startup (`_guarded_thread`) dan `scheduler.py` (`Scheduler.loop()`). | `test_auto_continue.py`: `test_orphaned_running_task_marked_failed_on_startup_unlocks_conversation` |

**Verdict akhir:** **LULUS AUDIT 31b.9**
