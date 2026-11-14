# p11-2za-sebab-galat-jawaban

- **Judul:** 14b 11.2za Sebab galat kirim jawaban kartu izin/AskUser
- **Branch:** `fase-14b-p11-2za-sebab-galat-jawaban`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** P11 11.2, tindak lanjut audit 11.2z (P26 opsi A; opsi B menyusul sebagai 11.2zb)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca dulu: `docs/status/uji-14b/p11-2z/laporan.md` (jalur penuh bagian 1, kelemahan bagian 4, opsi A bagian 5) dan keputusan P26 di `docs/design/rencana-p11-2-perbaikan.md`.

Masalah: saat lanjutan jawaban gagal, kartu hanya menampilkan "Couldn't send your answer." tanpa sebab, dan klien mengulang 3 kali semua galat, termasuk yang permanen.

Kerjakan:
1. Backend `services/agent/chat_pipeline/resume_response.py` (sekitar baris 422, `ASK-USER-RESPONSE ERROR`): frame SSE `error` membawa `code` yang dipetakan dari pengecualian: `provider_unconfigured` (belum ada penyedia/kunci), `provider_rejected` (kunci ditolak, 401/403/400 kunci), `rate_limited` (429/kuota), `provider_unavailable` (5xx), `network` (timeout/putus), `unknown`. Pakai pemetaan galat penyedia yang sudah ada bila ada (cari dengan `graphify query "provider error classification rate limit api key invalid"`); jangan membuat pemetaan kedua. Pesan tidak membocorkan kunci atau isi respons mentah.
2. Klien `apps/ui/src/lib/chat-store.ts` (`runResumeStream`, sekitar baris 2496, dan 2735) + `apps/ui/src/lib/chat/answer-retry.ts`: bawa `code` (dan status HTTP pra-stream: 404/400/409 yang sudah punya `code` di backend) sampai ke kartu. Ulang otomatis hanya untuk `rate_limited`, `provider_unavailable`, `network`, `unknown`, dan 409 `resume_in_progress`; lainnya langsung ke keadaan gagal.
3. Kartu `components/question-card/question-card.tsx` (sekitar baris 438): teks gagal menyebut sebab. Usulan teks (dipakai apa adanya kecuali ada konvensi teks galat yang bertentangan, lihat `describeError` di `components/kit.tsx:165`):
   - `provider_unconfigured`: "Works isn't connected to an AI provider. Finish setup in Settings, then Retry."
   - `provider_rejected`: "Your AI provider rejected the API key. Check it in Settings, then Retry."
   - `rate_limited`: "Your AI provider is rate limiting requests. Wait a moment, then Retry."
   - `provider_unavailable` / `network`: "Couldn't reach your AI provider. Check your connection, then Retry."
   - kartu sudah tidak berlaku (404/409 cabang berubah): "This request is no longer valid." tanpa Retry.
   - lainnya: "Couldn't send your answer." (tetap).
   Tata letak kartu (Retry, warna, posisi) tidak berubah.

Selesai bila:
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal (angka di laporan); tes baru pemetaan `code` per jenis pengecualian (mock, tanpa jaringan);
- vitest UI hijau; tes baru: tiap `code` → teks benar, galat permanen tidak diulang, galat sementara diulang 3 kali;
- uji Electron nyata (data sementara, tanpa kunci): kartu Run code, klik Allow once → teks `provider_unconfigured` muncul tanpa 3 ulang (catat jumlah request); terang + gelap. PNG di `docs/status/uji-14b/p11-2za/`;
- laporan `docs/status/uji-14b/p11-2za/laporan.md` dengan tabel `code` → kondisi → teks → diulang?, dan bagian "Belum/Tidak dicek";
- PR terbuka. **Jangan merge.**

Batas: `resume_response.py` (+ modul pemetaan galat yang sudah ada bila perlu), `chat-store.ts`, `answer-retry.ts`, `question-card.tsx`, tesnya, skrip uji Electron. Jangan mengubah alur Deny/kedaluwarsa (itu 11.2zb) atau tata letak kartu.

**Titik berhenti (berhenti dan lapor ke main chat):** butuh migrasi atau perubahan kontrak API selain menambah `code` pada frame `error`; teks atau tata letak di luar usulan di atas; lebih dari 10 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan.

**Titik berhenti akhir:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. Audit 11.2z (PR 516) menemukan "Couldn't send your answer." di kartu izin muncul saat model gagal (di demo: tanpa kunci). Jawaban tidak hilang, tetapi sebab tidak terlihat dan galat permanen diulang. Pemilik memilih opsi A lalu B (P26). Main chat (Opus) memeriksa laporan + CI dan merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
