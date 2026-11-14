# Audit 11.2z: "Couldn't send your answer." di kartu izin/AskUser

Tanggal 2026-11-14. Cabang `fase-14b-p11-2z-audit-jawaban`, dasar `main` 3b1389cb. Hanya audit; kode aplikasi tidak diubah.

## Ringkasan
- Pesan **bukan bug tampilan dan bukan state seed**. Ia muncul hanya setelah pengguna mengklik opsi, jawaban dicoba 4 kali (1 + 3 ulang otomatis) dan keempatnya gagal.
- Penyebab di demo: **tidak ada penyedia AI/kunci API**. Backend menerima jawaban (HTTP 200), lalu melanjutkan giliran lewat model; panggilan model ditolak Google (`ClientError`), stream mengirim frame `error`, klien menganggapnya gagal.
- Jalur yang sama terjadi di pemakaian nyata bila panggilan model gagal (kunci salah, kuota, 429/503, jaringan putus). Jadi pesan itu benar secara fungsi; yang kurang: teks tidak menyebut sebabnya, dan **Deny pun butuh model**.
- Jawaban tidak hilang: kartu tetap `pending` di DB dan Retry dapat dikirim ulang.

## 1. Jalur penuh
1. Klik opsi (atau tombol 1-3) di `QuestionCard` (`apps/ui/src/components/question-card/question-card.tsx`): `decide` → `commitAndAdvance` → `send` (`:233`) memanggil `onSubmit`. Untuk kartu izin `immediate`, klik langsung mengirim.
2. `onSubmit` = `respondToAskUserQuestion` (`apps/ui/src/lib/chat-store.ts:2684`). Kartu dilepas dari `activeQuestion`, `pending: true`, pesan `streaming`.
3. `streamAskUserResponse` mengirim `POST /api/chat/ask-user-response`, body nyata (dicatat di `electron-cdp-log.txt`):
   `{"pending_id":"…","answers":[{"question":"Run Python code in an isolated container","selected":["approve"],"other_text":null}]}`
4. Backend `services/agent/routers/chat_resume.py:37` → `_prepare_ask_user_response` (`chat_pipeline/resume_response.py:466`): muat baris `pending_tool_calls`, validasi state dan jawaban (422 bila salah), cek cabang (409), klaim (409 bila sedang diproses). Lolos → `layer.start_resume` → **HTTP 200 `text/event-stream`**, header `X-Task-Id`.
5. `_stream_ask_user_response` melanjutkan giliran lewat `resume_agentic_stream` (memanggil model; eksekusi tool yang diizinkan terjadi di dalam aliran ini). Bila model gagal: log `ASK-USER-RESPONSE ERROR: ClientError`, frame SSE `{"type":"error","message":"Sorry, something went wrong while processing your answer."}`, lalu `finally` mengembalikan checkpoint ke `pending` (`release_pending_tool_call`, `resume_response.py:454`).
6. Klien: frame `error` → `runResumeStream` mengembalikan `false` (`chat-store.ts:2496`). **Gagal = frame error atau stream putus; status HTTP 200 tidak dipakai** (galat 4xx/5xx juga hanya berujung `false`, tanpa membedakan dapat/tidaknya dicoba ulang).
7. `deliverAnswerWithRetry` (`apps/ui/src/lib/chat/answer-retry.ts`): 1 percobaan + 3 ulang, jeda 3 s (`ANSWER_RETRY_LIMIT=3`, `ANSWER_RETRY_DELAY_MS=3000`). Selama menunggu pesan bot menampilkan "Couldn't process your answer. Retrying in 3 s (attempt N of 3)…".
8. Habis (`exhausted`): `chat-store.ts:2735-2737` mengembalikan kartu ke `activeQuestion` dengan `sendFailed: true` + `failedAnswers`; `chat.tsx:765` meneruskannya sebagai `failed`; `QuestionCard` menampilkan "Couldn't send your answer." + **Retry** (`:438`), Retry memanggil `send(lastPayload)` lagi.

## 2. Reproduksi (Electron nyata, data sementara)
Data: `WORKS_DEMO_DIR` = folder sementara baru (`%TEMP%\w2z-demo2`, penanda `.works-demo`), seed `seed_ui_audit.py` (biasa, yang memuat kartu "Run code") + `--demo` lewat `npm run demo:semua`. Demo pemilik tidak disentuh. Tanpa kunci API apa pun.

Percakapan "I9 · repro crash", kartu Run code, klik **Allow once**. Waktu relatif terhadap klik (`electron-cdp-log.txt`):

| t | peristiwa |
|---|---|
| 0 | `POST /api/chat/ask-user-response` → 200 (stream error) |
| 4,6 s | ulang 1 → 200 |
| 7,7 s | ulang 2 → 200 |
| 10,9 s | ulang 3 → 200 |
| 11 s | kartu: "Couldn't send your answer." + Retry |

Foto: `1-kartu-dibuka-sebelum-klik.png` (tanpa pesan), `2-t1s.png`, `2-t5s.png`, `2-t16s.png` (identik dengan foto pemilik, termasuk kode dan opsi; banner "Works is not connected to an AI provider yet"). Respons SSE mentah dan log backend: `request-log.txt`, `backend-log.txt` (backend mandiri dengan data sementara yang sama jenisnya; stack trace `google.genai ... ClientError`, panggilan ke Google 1,98 s lalu ditolak karena kunci placeholder `kunci-gemini-belum-diisi`).

Kasus tambahan lewat backend mandiri (`request-log.txt`):
- Retry pada kartu yang sama: 200 + frame error yang sama (kartu tetap `pending`, `attempt_id`/lease kosong lagi sesudah gagal).
- Kartu **kedaluwarsa** (`rm -rf .cache`, expires 2026-01-01) dengan jawaban **Deny**: tetap 200 + frame error. Backend tidak memotong jalur kedaluwarsa atau Deny; semua keputusan memanggil model.
- Tanpa jawaban (`answers: []`): 422 `too_short`.

**Kesimpulan akar penyebab:** karena data demo *dipadukan dengan tidak adanya model*, bukan karena seed rusak. Seed tidak menyetel `sendFailed`; state seed (`state.model = gemini-3.1-flash-lite`, tanpa checkpoint model sungguhan) valid untuk validasi backend. Bug yang sama (pesan generik tanpa sebab) muncul di pemakaian nyata saat model gagal, lihat bagian 4.

## 3. Muncul sejak dibuka? Apakah Retry bisa berhasil?
- Tidak. Saat kartu dibuka: tidak ada pesan (`1-kartu-dibuka-sebelum-klik.png`). `sendFailed` hanya di-set di `chat-store.ts:2737` setelah semua percobaan habis. Pemilik pasti sudah mengklik sebuah opsi (foto diambil ≥ 3 menit setelah seed: Expires in 56:43).
- State gagal **tidak persisten**: setelah muat ulang halaman dan buka percakapan, kartu muncul bersih (`3-setelah-reload.png`, `electron-reload-log.txt`: kartu ada, pesan tidak). Kartu dibangun ulang dari `GET /api/conversations/{id}/pending-question`.
- Retry: dengan kondisi demo (tanpa model) **tidak akan berhasil**, tiap Retry berujung gagal lagi tanpa jeda (1 percobaan, tanpa ulang otomatis). Retry **berhasil** begitu penyedia AI terhubung, karena kartu tetap `pending` di DB.

## 4. Dampak ke pemakaian nyata (model sungguhan)
- **Jawaban tidak hilang**: checkpoint dikembalikan ke `pending` di `finally` (Phase 284 M1); lease kedaluwarsa sendiri bila pelepasan gagal. Klien menyimpan `failedAnswers`; jawaban bisa dikirim ulang dari Retry sampai kartu kedaluwarsa (izin: 1 jam).
- **Agen tetap menunggu**: giliran tetap `awaiting_input`, pesan dikembalikan ke keadaan sebelum jawaban (`chat-store.ts:2736`); tidak ada eksekusi lanjut sampai jawaban sukses.
- Gangguan sementara (429/503/jaringan) ditangani dulu oleh ulang otomatis di klien (3 × 3 s) dan `transient_retries=1` + `patient_window_seconds` di backend; Retry manual bagi yang lebih lama.
- Kelemahan nyata:
  1. Pesan tidak menyebut sebab ("kunci belum diisi", "kuota habis", "terputus"); backend sudah punya `code` galat lain (409 `resume_in_progress`, `pending_branch_changed`, 404 "no longer valid", 400) tetapi klien memperlakukan semuanya sama dan mengulang 3 kali, termasuk galat permanen (404/400/409 cabang berubah) yang tidak akan pernah berhasil.
  2. **Deny juga butuh model**: pengguna yang menolak izin saat penyedia AI mati tidak bisa menolaknya (kartu tidak bisa ditutup kecuali lewat composer atau menunggu kedaluwarsa).
  3. Kartu kedaluwarsa menyembunyikan opsi; jawaban yang gagal lalu kedaluwarsa tidak punya jalan keluar selain pesan baru.
  4. Banner "Works is not connected to an AI provider yet" ada di layar, tetapi kartu tidak mengaitkannya dengan galat.

## 5. Usulan perbaikan (tidak diterapkan; urut rekomendasi)
**A (rekomendasi): sebab yang jelas + hentikan ulang untuk galat permanen.** Backend sudah mengembalikan `code` untuk galat pra-klaim; tambahkan `code` pada frame `error` SSE (mis. `provider_unconfigured`, `provider_rejected`, `rate_limited`, `network`). Klien memetakan lewat `describeError` (K9): "Works isn't connected to an AI provider. Finish setup, then Retry." Ulang otomatis hanya untuk kode sementara; galat permanen langsung memunculkan Retry dengan sebab. Ukuran: kecil-sedang (backend 1 frame, klien 2 berkas, tes).

**B: Deny dan kedaluwarsa tidak memerlukan model.** Bila jawaban = deny/kedaluwarsa, backend menyelesaikan kartu secara lokal (tandai ditolak, simpan hasil tool "denied", biarkan model menerima hasil itu pada giliran berikutnya) tanpa memanggil model. Lebih besar: menyentuh alur pause/resume dan receipt, perlu keputusan pemilik (arsitektur).

**C: tanpa kode: dokumentasi demo.** Catat di `docs/` bahwa `npm run demo:semua` tanpa model akan menampilkan pesan ini saat opsi diklik; tambahkan satu kunci/penyedia tiruan ke demo hanya bila pemilik ingin jalur sukses terlihat. Murah, tetapi tidak memperbaiki kelemahan 1-4.

## Belum/Tidak dicek
- Jalur **sukses** dengan model sungguhan (Retry berhasil, agen melanjutkan): tidak diuji, tidak ada kunci (batas tugas: kunci pemilik tidak disentuh). Klaim "Retry berhasil begitu model terhubung" didasarkan pada kode (`release_pending_tool_call`), bukan eksekusi.
- Apakah approval yang sudah **menjalankan tool** lalu model gagal (galat sesudah eksekusi) membuat Retry menjalankan tool dua kali: tidak diperiksa; perlu uji tersendiri sebelum perbaikan B.
- Kode galat sebenarnya dari Google (400 vs 403) tidak dicatat; backend hanya mencatat `ClientError`. Dugaan: 400 API key invalid.
- Skenario jaringan putus, 429, dan 503 tidak direproduksi.
- Mode terang, lebar sempit, dan layar baca kartu gagal tidak dicek (di luar lingkup).
- Folder demo pemilik (`D:\VSCode\Works-demo-data`) tidak disentuh; empat proses `electron.exe` yang sudah ada sebelum sesi ini tidak diketahui asalnya dan sudah tidak berjalan di akhir sesi (bukan dari saya: saya hanya menutup jendela demo sementara lewat `quit()` pada port debug sendiri).
- Alat bantu: `npm ci` dan unduh Electron dijalankan di worktree ini; `apps/ui/dist` dibangun lokal (tidak di-commit).
