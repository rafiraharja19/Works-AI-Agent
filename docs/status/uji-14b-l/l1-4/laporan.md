# L1.4 Kode galat terstruktur: laporan

Branch `fase-14b-l1-4-kode-galat`. Dokumen lengkap: [services/agent/docs/kode-galat.md](../../../../services/agent/docs/kode-galat.md) (dipakai L2.7 `describeError`).

## Inventaris (sebelum)
- Frame `error` stream utama: **tanpa `code`** (hanya `message`). Lanjutan jawaban kartu (11.2za) sudah punya `code`: `provider_unconfigured`, `provider_rejected`, `rate_limited`, `provider_unavailable`, `network`, `unknown`.
- Frame `task_status` (Run Manager): hanya `status`, tanpa `code`.
- HTTP `{detail:{code,message}}`: 138 kode terdata (daftar di dokumen).
- Hasil tool: `approval_expired`, `execution_uncertain` (11.2zc), `blocked_by_hook`.
- Anggaran token per tugas: hanya catatan teks; Explain sudah `budget_exceeded` (429).

## Perubahan
- `providers/errors.py`: `error_frame_code(exc)` (pemetaan 11.2za + status penyedia belum berkunci), dipakai bersama.
- Stream utama: frame `error`/`response_error` kini membawa `code` (pemetaan di atas; `HTTPException` memakai `detail.code`, tanpa kode `http_<status>`). Lanjutan jawaban kartu memakai fungsi bersama (perilaku sama).
- `run_manager.py`: `task_status` kini membawa `code`: `budget_exceeded`, `cancelled`, `interrupted` (shutdown dan pemutaran ulang setelah restart), `timeout` (TimeoutError dalam stream), dan kode provider untuk pengecualian lain.
- Tidak ada nama kode yang diganti; frame lama tetap utuh (field tambahan; UI lama mengabaikannya). Tanpa migrasi, 6 berkas.

## Kode yang diminta
| Kode | Tempat |
|---|---|
| `budget_exceeded` | `task_status` (waktu), HTTP Explain 429 |
| `interrupted` | `task_status` |
| `timeout` | `task_status` (status `failed`) |
| `provider_unavailable` | frame `error`, `task_status` |
| `rate_limited` | frame `error`, `task_status` |

## Tes
`test_error_codes_l1_4.py` (10 tes: tiap kode di frame `error` dan `task_status`, `provider_unconfigured`, `unknown`, kode `HTTPException`); `test_answer_error_code` dan `test_run_manager` tetap lulus. Suite penuh: lihat bagian bawah.

## Belum / Tidak dicek
- Anggaran token per tugas di chat utama masih catatan teks tanpa frame berkode (butuh frame baru; tindak lanjut bila L2.7 memerlukannya).
- `TimeoutError` di frame `error` tetap `network` (kode dipakai UI `answer-retry.ts`); `timeout` hanya di `task_status`. Bila L2.7 ingin `timeout` di frame `error`, ubah bersama UI.
- Inventaris HTTP lewat pencarian pola; kode yang dibentuk dinamis atau di luar pola bisa terlewat (jatuh ke `http_<status>`).
- Tanpa uji Electron/UI (di luar batas).

## Suite penuh
`run_offline_tests.py`: 5109 tes. Satu gagal milik perubahan ini (`test_legacy_fallback`: frame error kini membawa `code`), sudah diperbarui dan lulus. Dua error `test_mcp_manager.StdioServerTests` muncul hanya di suite penuh dan lulus bila dijalankan sendiri (17 tes, 0 gagal): tidak menyentuh berkas L1.4, diduga goyah (proses stdio) di suite penuh. Suite penuh belum diulang setelah perbaikan.
