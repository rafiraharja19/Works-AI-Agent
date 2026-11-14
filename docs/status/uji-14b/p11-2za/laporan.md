# 11.2za: sebab galat kirim jawaban kartu izin/AskUser

Tanggal 2026-11-14. Cabang `fase-14b-p11-2za-sebab-galat-jawaban`. Opsi A dari audit 11.2z (P26). Alur Deny/kedaluwarsa (11.2zb) dan tata letak kartu tidak diubah.

## Perubahan
- Backend `chat_pipeline/resume_response.py`: frame SSE `error` lanjutan jawaban membawa `code`. Pemetaan `answer_error_code` ditaruh di `providers/errors.py` (modul klasifikasi galat yang sudah ada; memakai `QUOTA_STATUS` yang sama). "Belum ada penyedia berkunci" dicek lewat `setup_status()` yang sama dengan banner, dan didahulukan (kunci placeholder membuat Google menolak dengan 400). Pesan frame tidak berubah, jadi tidak ada isi galat mentah/kunci yang bocor.
- Klien: `chat-sse.ts` (`AnswerRequestError`: `detail.code` backend atau `http_<status>`; `code` pada frame `error`), `chat-store.ts` (`runResumeStream.onFailure`, `respondToAskUserQuestion` menyimpan `failedCode`), `answer-retry.ts` (`retryable`, hasil `failed`, `answerErrorText`, `answerErrorRetryable`, `answerErrorStale`), `question-card.tsx` (teks sebab; tanpa Retry bila kartu tak berlaku), `chat.tsx` (meneruskan `failedCode`).

## Tabel code
| code | kondisi | teks kartu | diulang otomatis? |
|---|---|---|---|
| `provider_unconfigured` | tidak ada penyedia aktif berkunci | Works isn't connected to an AI provider. Finish setup in Settings, then Retry. | tidak |
| `provider_rejected` | 401/403, atau 400 "api key" | Your AI provider rejected the API key. Check it in Settings, then Retry. | tidak |
| `rate_limited` | 429 / kind quota / RESOURCE_EXHAUSTED | Your AI provider is rate limiting requests. Wait a moment, then Retry. | ya (3 kali) |
| `provider_unavailable` | status 5xx | Couldn't reach your AI provider. Check your connection, then Retry. | ya |
| `network` | timeout/koneksi putus (frame), fetch gagal, stream putus tanpa penutup | sama dengan di atas | ya |
| `unknown` | selain di atas | Couldn't send your answer. | ya |
| `resume_in_progress` (409) | jawaban sedang diproses | Couldn't send your answer. | ya |
| 5xx pra-stream (`http_5xx`, 503 `pending_*_unavailable`) | | Couldn't send your answer. | ya |
| `pending_branch_changed`, `invalid_answer`, `http_404`, `http_400`, `http_409`, `http_422` | kartu sudah tidak berlaku | This request is no longer valid. (tanpa Retry) | tidak |

## Hasil
- Offline test backend: 355 modul, 5080 tes, 0 gagal, 0 error, 8 skip (`run_offline_tests.py`)
- Tes baru backend `test_answer_error_code.py` (3 tes): pemetaan per jenis pengecualian, frame membawa `code` tanpa isi mentah, `provider_unconfigured` menang atas galat penyedia.
- Vitest UI: 1410 lulus (`tsc --noEmit` bersih). Tes baru: tiap code → teks dan boleh/tidaknya diulang; galat permanen 1 percobaan, sementara 1+3; `AnswerRequestError` membawa code; kartu gagal menyebut sebab dan menyembunyikan Retry bila tak berlaku.
- Uji Electron nyata (`apps/desktop/test/p11-2za-jawaban-interaksi.mjs`, data sementara hasil `seed_ui_audit.py`, tanpa kunci API): kartu Run code, klik Allow once → teks `provider_unconfigured` muncul, **tepat 1 request** `POST /api/chat/ask-user-response` setelah 11 s (sebelum perbaikan: 4 request), tombol Retry ada. Terang dan gelap, 10/10 cek lulus.
- Foto di folder ini: `{light,dark}-1-sebelum-klik.png`, `{light,dark}-2-teks-sebab.png`, `{light,dark}-3-setelah-11s.png`.

## Belum/Tidak dicek
- Hanya `provider_unconfigured` yang diuji di Electron nyata. `provider_rejected`, `rate_limited`, `provider_unavailable`, `network` diuji lewat tes unit/integrasi dengan pengecualian tiruan, bukan penyedia sungguhan (tanpa kunci).
- Kode HTTP asli dari Google untuk kunci salah belum dikonfirmasi dari panggilan nyata; aturan 400 + "api key" didasarkan pada dugaan audit 11.2z.
- Teks `This request is no longer valid.` (404/409) diuji di vitest, tidak di Electron.
- Deny/kedaluwarsa tanpa model tetap butuh model (11.2zb).
- Lebar sempit dan layar baca tidak dicek.
