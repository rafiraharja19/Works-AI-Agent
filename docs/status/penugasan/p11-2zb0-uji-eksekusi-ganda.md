# p11-2zb0-uji-eksekusi-ganda

- **Judul:** 14b 11.2zb0 Uji eksekusi ganda Retry jawaban izin (prasyarat 11.2zb)
- **Branch:** `fase-14b-p11-2zb0-uji-eksekusi-ganda`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** P11 11.2, P26 opsi B (prasyarat)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/status/uji-14b/p11-2z/laporan.md` (bagian 1, 4, dan "Belum/Tidak dicek" butir 2) dan P26 di `docs/design/rencana-p11-2-perbaikan.md`.

Pertanyaan: kartu izin dijawab Allow → tool dijalankan di dalam `resume_agentic_stream` → model gagal sesudahnya → `finally` mengembalikan checkpoint ke `pending` (`release_pending_tool_call`, `services/agent/chat_pipeline/resume_response.py`). Bila pengguna menekan Retry (atau klien mengulang otomatis), **apakah tool dijalankan dua kali**? Periksa juga Deny dan kedaluwarsa: apa yang tersimpan, dan apa yang terjadi bila jawaban dikirim ulang.

Kerjakan:
- Telusuri kode (`graphify query "resume pending tool call release checkpoint execute approved tool"`), lalu buktikan dengan **tes backend offline**: model palsu yang gagal setelah tool dieksekusi, tool palsu yang menghitung panggilan. Tanpa jaringan, tanpa kunci.
- Tes boleh di-commit sebagai dokumentasi perilaku sekarang (tandai `xfail` dengan alasan bila menunjukkan bug). **Jangan ubah kode aplikasi.**
- Laporan `docs/status/uji-14b/p11-2zb0/laporan.md`:
  - jalur kode;
  - jumlah eksekusi per skenario: Allow+gagal+Retry, Allow+gagal+ulang otomatis 3×, Deny+gagal, kedaluwarsa;
  - ada/tidaknya penanda idempoten (receipt, `attempt_id`);
  - risiko, dan usulan bentuk 11.2zb (opsi, rekomendasi pertama);
  - bagian "Belum/Tidak dicek" (wajib).

Selesai bila: `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal (angka di laporan); laporan; PR terbuka. **Jangan merge.**

Batas: tes baru di `services/agent/tests/`, laporan. Jangan sentuh `resume_response.py`, `chat-store.ts`, `answer-retry.ts`, `question-card.tsx` (11.2za sedang berjalan di berkas itu). Tanpa uji Electron.

**Titik berhenti:** butuh DB nyata atau kunci API. Temuan keamanan (eksekusi ganda tool berbahaya): tetap tulis laporan, tandai jelas di ringkasan.

Aturan: commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. Audit 11.2z menemukan galat kirim jawaban kartu izin. Pemilik memilih perbaikan A (11.2za, berjalan) lalu B: Deny dan kedaluwarsa diselesaikan tanpa model. Sebelum B dirancang, perlu bukti apakah Retry sesudah kegagalan model bisa menjalankan tool dua kali. Main chat (Opus) memeriksa laporan; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
