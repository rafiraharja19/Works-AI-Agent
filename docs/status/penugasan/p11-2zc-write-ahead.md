# p11-2zc-write-ahead

- **Judul:** 14b 11.2zc Penanda write-ahead eksekusi tool izin
- **Branch:** `fase-14b-p11-2zc-write-ahead`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** P11 11.2, P28 opsi 2 (setelah 11.2zb merge)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca:
- `docs/status/uji-14b/p11-2zb0/laporan.md` (§3 penanda idempoten, §4 risiko 1, §5 opsi 2) dan `docs/status/uji-14b/p11-2zb/laporan.md` (perilaku Deny/kedaluwarsa lokal yang sudah merge);
- P28 di `docs/design/rencana-p11-2-perbaikan.md`;
- `services/agent/docs/database.md` (aturan migrasi, nomor berikutnya).

Masalah (temuan keamanan rendah-sedang): `save_action_result` ditulis **sesudah** `run_approval` selesai, dan galat simpan hanya dicatat. Bila simpan gagal atau proses mati di antara eksekusi dan penyimpanan, Retry menjalankan tool kedua kali (tes `xfail` di `services/agent/test_resume_double_execution.py`).

Kerjakan:
1. Migrasi baru (nomor berikutnya menurut `database.md`): penanda "eksekusi dimulai" per `pending_id`, mis. kolom status di `pending_action_results` (`executing` → `done`) atau tabel kecil baru. Pilih bentuk paling kecil yang aman; jelaskan di laporan. Migrasi aman untuk DB lama (tanpa kehilangan data), dengan tes migrasi.
2. Alur Allow: tulis penanda `executing` **sebelum** `run_approval` (gagal tulis → jangan jalankan tool; kembalikan galat ke kartu); setelah tool selesai tulis hasil dan status `done`.
3. Retry menemukan `executing` tanpa hasil = **hasil tidak pasti**: jangan jalankan ulang. Selesaikan kartu dengan hasil tool `execution_uncertain` (pesan: tool mungkin sudah berjalan; periksa sebelum mencoba lagi) tanpa memanggil model, memakai jalur lokal 11.2zb (`_local_approval_result` / finalizer). Teks UI baru untuk keadaan ini: **berhenti dan tanya main chat** sebelum menulisnya (keputusan teks milik pemilik); sementara pakai kode `execution_uncertain` saja.
4. Ubah tes `xfail` menjadi lulus (tool tetap 1 eksekusi); tambah tes: simpan penanda gagal → tool tidak jalan; proses "mati" (simulasi) setelah `executing` → Retry tidak menjalankan ulang; migrasi DB lama.

Selesai bila:
- `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` 0 gagal (angka di laporan); `services/agent/docs/database.md` diperbarui; `EXPECTED_CONTRACT_SHA256` bila kontrak berubah;
- uji Electron nyata (data sementara, tanpa kunci): skenario Allow normal dan Deny tetap seperti 11.2zb (regresi); skenario tidak pasti disimulasikan lewat DB sementara (baris `executing` tanpa hasil) → kartu selesai tanpa eksekusi ulang. Terang + gelap. PNG di `docs/status/uji-14b/p11-2zc/`;
- laporan `docs/status/uji-14b/p11-2zc/laporan.md`: bentuk migrasi, alur baru, tabel skenario sebelum/sesudah, tinjauan keamanan singkat, "Belum/Tidak dicek";
- PR terbuka. **Jangan merge.**

Batas: migrasi + `database.md`, `pending_tool_calls.py`, `chat_pipeline/resume_response.py`, cabang approval `gemini_client.py`, `tools_local.py` hanya bila perlu, tes, skrip uji Electron. Jangan sentuh `styles.css`, `lib/theme.ts`, `components/settings/**` (sesi Tasku light paralel).

**Titik berhenti (berhenti dan lapor ke main chat):** teks UI baru; migrasi yang mengubah/menghapus data lama; perubahan kontrak API publik; lebih dari 10 berkas.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh; pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sendiri;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit, Python LF; push tiap kemajuan.

**Titik berhenti akhir:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. 11.2zb0 membuktikan Retry setelah Allow menjalankan tool sekali berkat penanda hasil, tetapi menemukan celah: penanda ditulis sesudah eksekusi, sehingga simpan gagal atau proses mati bisa membuat tool (mis. `run_shell`, `send_message`) jalan dua kali. 11.2zb (Deny/kedaluwarsa lokal) sudah merge. Pemilik memilih menutup celah dengan penanda write-ahead; keadaan tidak pasti tidak dijalankan ulang. Main chat (Opus) memeriksa laporan + CI; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
