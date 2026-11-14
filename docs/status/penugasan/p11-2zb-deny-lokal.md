# p11-2zb-deny-lokal

- **Judul:** 14b 11.2zb Deny dan kedaluwarsa kartu izin tanpa model
- **Branch:** `fase-14b-p11-2zb-deny-lokal`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** P11 11.2, P26 opsi B, P28 opsi 1 (11.2zc write-ahead menyusul)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca:
- `docs/status/uji-14b/p11-2zb0/laporan.md` (jalur kode §1, tabel §2, risiko §4, opsi 1 §5) dan tesnya `services/agent/test_resume_double_execution.py`;
- `docs/status/uji-14b/p11-2za/laporan.md` (kode galat dan teks kartu yang sudah merge);
- P26 dan P28 di `docs/design/rencana-p11-2-perbaikan.md`.

Masalah: Deny dan jawaban pada kartu kedaluwarsa tetap memanggil model. Saat penyedia AI mati, pengguna tidak bisa menolak izin.

Kerjakan (opsi 1):
1. Backend: pada jawaban kartu izin, bila pilihan = deny atau kartu kedaluwarsa, **sebelum** memanggil model:
   - panggil `load_action_result(pending_id)`. Bila ada hasil aksi nyata (bukan `approval_expired`), tool sudah jalan: **jangan** selesaikan lokal sebagai ditolak; lanjutkan lewat jalur model yang ada dengan hasil tersimpan;
   - bila tidak ada penanda: simpan hasil tool `denied_by_user` / `approval_expired` sebagai pesan tool di percakapan, finalisasi checkpoint (`finalize_pending_tool_call`) dan receipt, lalu kirim frame SSE penutup tanpa memanggil model. Giliran agen berakhir; model menerima hasil penolakan pada giliran berikutnya.
   Pakai fungsi yang sudah ada (`run_approval`, `finalize_pending_tool_call`, receipt); jangan membuat jalur penyimpanan kedua.
2. Klien: pastikan kartu tertutup dan transkrip menampilkan hasil "denied"/"expired" seperti hasil tool lain; tidak ada teks galat. Ubah UI hanya bila perlu agar keadaan itu tampil; tata letak kartu tidak berubah.
3. Tes: ubah skenario Deny/kedaluwarsa di `test_resume_double_execution.py` ke perilaku baru (0 panggilan model, checkpoint selesai); tambah tes penjaga (Allow gagal lalu Deny: tidak diselesaikan lokal, model diberi hasil tersimpan). Tes xfail `save_action_result` gagal tetap xfail (itu 11.2zc).

Selesai bila:
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal (angka di laporan); `EXPECTED_CONTRACT_SHA256` diperbarui bila kontrak berubah;
- vitest UI hijau bila klien berubah;
- uji Electron nyata (data sementara, **tanpa kunci API**): kartu Run code → Deny → kartu tertutup, hasil "denied" tampil, tanpa galat, tanpa request model; kartu kedaluwarsa (ubah `asked_at` di DB sementara) → jawab → hasil "expired". Terang + gelap. PNG di `docs/status/uji-14b/p11-2zb/`;
- laporan `docs/status/uji-14b/p11-2zb/laporan.md` dengan tabel skenario sebelum/sesudah (panggilan model, eksekusi tool, keadaan kartu) dan "Belum/Tidak dicek";
- PR terbuka. **Jangan merge.**

Batas: `chat_pipeline/resume_response.py`, `gemini_client.py` (cabang approval di `resume_agentic_stream`) bila perlu, `pending_tool_calls.py` (baca saja kecuali benar-benar perlu), klien kartu/chat-store bila perlu, tes, skrip uji Electron. Tanpa migrasi (itu 11.2zc).

**Titik berhenti (berhenti dan lapor ke main chat):** butuh migrasi; perubahan kontrak API selain penutup stream; keputusan teks/visual baru; lebih dari 10 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan.

**Titik berhenti akhir:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. Audit 11.2z menemukan kartu izin gagal saat model gagal; 11.2za (merge) menampilkan sebabnya. 11.2zb0 membuktikan Retry setelah Allow hanya menjalankan tool sekali (ada penanda), Deny/kedaluwarsa tidak menjalankan tool tetapi tetap memanggil model. Pemilik memilih: selesaikan Deny/kedaluwarsa lokal dengan penjaga penanda (sesi ini), lalu 11.2zc penanda write-ahead. Main chat (Opus) memeriksa laporan + CI; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
