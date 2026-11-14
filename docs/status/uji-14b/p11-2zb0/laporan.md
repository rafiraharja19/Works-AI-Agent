# 11.2zb0: uji eksekusi ganda Retry jawaban kartu izin

Tanggal 2026-11-14. Cabang `fase-14b-p11-2zb0-uji-eksekusi-ganda`, dasar `main` 699847df. Hanya tes dan laporan; kode aplikasi tidak diubah. Tanpa Electron, tanpa jaringan, tanpa kunci, tanpa DB nyata.

## Ringkasan
- **Allow, model gagal, lalu Retry (manual atau ulang otomatis 3×): tool dijalankan SEKALI.** Ada penanda idempoten (AB-02-01, Fase 21.1): tabel `pending_action_results`, kunci `pending_id`. Pertanyaan brief terjawab: pada jalur normal tidak ada eksekusi ganda.
- **Deny dan kedaluwarsa: tool tidak pernah dijalankan** (0 eksekusi di semua skenario). Tetapi keduanya **tidak punya penanda** dan **memanggil model tiap kirim**, jadi inilah yang dibenahi 11.2zb.
- **Celah nyata (xfail): bila `save_action_result` gagal atau proses mati di antara eksekusi dan penyimpanan, Retry menjalankan tool kedua kali.** Penanda ditulis setelah tool selesai, bukan sebelum, dan galat simpan hanya dicatat sebagai peringatan. Bobot keamanan: sedang (tool berefek samping seperti `run_shell`, `write_file`, `send_message`), tetapi memerlukan kegagalan DB atau proses mati di jendela sempit.
- Celah kedua (perilaku sekarang, bukan eksekusi ganda): Allow gagal, Retry dengan **Deny** → tool sudah jalan, tetapi model menerima `denied_by_user`. Model salah informasi tentang keadaan nyata.

## 1. Jalur kode
1. `chat_resume.py:37` → `_prepare_ask_user_response` (`chat_pipeline/resume_response.py`): validasi, lalu `claim_pending_tool_call` (baris `pending` → `running`, `attempt_id` baru, lease). Klaim ganda saat masih berjalan: 409 `resume_in_progress`.
2. `_stream_ask_user_response` → `resume_agentic_stream` (`gemini_client.py:1139`), cabang `approval`:
   - `choice = approval_choice(answers)`.
   - Bila `choice != "deny"`: `load_action_result(pending_id)` (`pending_tool_calls.py:249`). Ada → pakai hasil tersimpan, **tidak** memanggil `run_approval`.
   - Tidak ada → `tools_local.run_approval` (`tools_local.py:910`) lalu `save_action_result` (`pending_tool_calls.py:262`, `INSERT OR IGNORE`, TTL 2 hari). Penyimpanan terjadi sebelum model dipanggil.
   - Deny: `run_approval(approved=False)` hanya mengembalikan galat `denied_by_user`, tanpa eksekusi dan tanpa penyimpanan.
   - Kedaluwarsa: `run_approval` memeriksa `_approval_expired` (`asked_at` + `timeout_seconds`) dan mengembalikan `approval_expired` tanpa eksekusi. Karena pilihan bukan deny, hasil ini **ikut tersimpan** sebagai hasil aksi.
3. Model gagal di `_run_agentic_loop` → blok `except` di `_stream_ask_user_response` mengirim frame error; `finally` → `_schedule_checkpoint_release` → `release_pending_tool_call`: baris kembali `pending`, `id` sama. Itu sebabnya Retry memakai `pending_id` yang sama dan menemukan penanda.
4. Sukses → `finalize_pending_tool_call` menghapus checkpoint dan menyimpan receipt; kirim ulang sesudahnya hanya memutar ulang receipt.

## 2. Hasil uji (jumlah eksekusi tool)
Berkas: `services/agent/test_resume_double_execution.py` (8 tes, 7 lulus, 1 `expectedFailure`). Bukan di `services/agent/tests/`: folder itu tidak ada, semua tes offline berada di akar `services/agent`. Jalur nyata: DB `:memory:`, klaim, stream, `run_approval`, `release_pending_tool_call`. Dipalsukan hanya model (`_run_agentic_loop`, gagal sesudah tool jalan) dan efek tool (`_execute_approved`, penghitung).

| Skenario | Eksekusi tool | Panggilan model | Keadaan akhir kartu |
|---|---|---|---|
| Allow + model gagal + Retry manual (gagal lagi) + Retry (model pulih) | **1** | 3 | checkpoint selesai |
| Allow + model gagal + ulang otomatis 3× (total 4 kiriman) | **1** | 4 | `pending` |
| Deny + model gagal, 4 kiriman | 0 | 4 | `pending`, tanpa penanda |
| Deny gagal lalu Allow | 1 | 2 | (penolakan gagal belum final) |
| Kedaluwarsa + Allow, 4 kiriman | 0 | 4 | `pending`, penanda `approval_expired` tersimpan |
| Kedaluwarsa + Deny | 0 | 1 | `pending` |
| Allow gagal lalu Deny (dokumentasi) | 1 | 2 | model diberi `denied_by_user` |
| `save_action_result` gagal + Retry (**xfail**) | **2** | 2 | tool dijalankan dua kali |

## 3. Penanda idempoten
- **Ada, hanya untuk eksekusi yang disetujui:** `pending_action_results(pending_id, conversation_id, tool, result)`. Dibaca sebelum `run_approval`, ditulis sesudahnya.
- **Tidak ada:** penanda "eksekusi dimulai" (write-ahead); `attempt_id` tidak mencatat eksekusi (berganti tiap klaim); receipt hanya ada setelah finalisasi sukses; tidak ada penanda untuk Deny.
- Jendela celah: antara `run_approval` selesai dan `save_action_result` selesai (proses mati, DB penuh/terkunci). Galat simpan ditelan (hanya `logger.warning`).
- Tidak diuji: kunci `pending_id` berubah (jeda ulang membuat id baru, tetapi itu kartu baru untuk tool baru, bukan Retry kartu lama).

## 4. Risiko
1. Eksekusi ganda tool berbahaya hanya lewat celah §3 (kegagalan simpan atau proses mati). Kecil, tetapi tool `run_shell`/`send_message`/`write_file` tidak idempoten. **Temuan keamanan tingkat rendah-sedang.**
2. Model salah informasi pada Allow-gagal lalu Deny (§ ringkasan).
3. Untuk 11.2zb: bila Deny/kedaluwarsa diselesaikan tanpa model, jalur itu **harus** memeriksa penanda lebih dulu. Kartu yang sudah pernah di-Allow dan tool-nya sudah jalan tidak boleh diubah menjadi "ditolak" tanpa memberi tahu bahwa tool sudah jalan.
4. Hasil kedaluwarsa tersimpan di `pending_action_results` seolah hasil aksi; Retry berikutnya tetap dianggap kedaluwarsa walau pengguna menjawab ulang (benar untuk keamanan, tetapi perlu disengaja di 11.2zb).

## 5. Usulan bentuk 11.2zb (rekomendasi pertama)
**Opsi 1 (rekomendasi): selesaikan Deny/kedaluwarsa secara lokal, dengan penjaga penanda.**
- Sebelum menolak lokal, panggil `load_action_result(pending_id)`. Ada hasil aksi (bukan kedaluwarsa) → tool sudah jalan; tolak lokal **dilarang**, lanjutkan lewat jalur model dengan hasil tersimpan (atau tampilkan "sudah dijalankan").
- Tidak ada penanda → simpan hasil `denied_by_user`/`approval_expired` sebagai pesan tool tanpa memanggil model, finalisasi checkpoint, receipt.
- Tambah tes dari berkas ini (skenario Deny, kedaluwarsa, Allow-gagal-lalu-Deny).

**Opsi 2: tambah penanda write-ahead dulu (menutup celah xfail), baru Deny/kedaluwarsa.** Tulis baris `executing` sebelum `run_approval`, ubah ke hasil sesudahnya; baris `executing` tanpa hasil saat Retry = hasil tidak pasti, hentikan dan tanyakan pengguna (jangan jalankan ulang). Lebih besar: skema baru (migrasi) dan keputusan pemilik soal keadaan "tidak pasti".

**Opsi 3: hanya tutup celah xfail** (tanpa Deny/kedaluwarsa lokal). Terkecil, tidak menyelesaikan P26-B.

Urutan: opsi 1 lebih dulu; opsi 2 sebagai perbaikan terpisah bila pemilik menganggap celah proses-mati cukup serius.

## Belum/Tidak dicek
- **Proses mati sungguhan** antara eksekusi dan penyimpanan: hanya disimulasikan dengan galat simpan (`INSERT` gagal), bukan kill proses.
- Eksekusi tool nyata (`run_shell` dll.): digantikan penghitung; jalur `_execute_approved` dan `plan_mode`/`approval_policy.restrictions` tidak diuji di sini.
- Retry setelah tool sukses lalu `__paused__` ulang (model bertanya lagi): tidak diuji.
- Klien (`answer-retry.ts`, `chat-store.ts`) tidak dibaca ulang; "ulang otomatis 3×" disimulasikan sebagai 4 kiriman berurutan ke backend.
- Dua kiriman bersamaan (balapan klaim): sudah dicakup `test_double_answer.py` (409); tidak diulang.
- Hasil tersimpan bertipe non-dict atau berisi `__images__`/`__artifact__` pada Retry: tidak diuji.
- Mode tree (`AI_CONVERSATION_TREE=on`) dijalankan lewat env; mode off tidak diuji khusus.
- Tes dijalankan dengan Python venv checkout utama (`.venv` tidak ada di worktree).
- Angka rangkaian offline penuh: lihat bagian "Hasil rangkaian offline" di bawah.

## Hasil rangkaian offline
`cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (Python venv checkout utama): modul=355, test=5085, **failure=0, error=0**, skip=8. Putaran pertama error=7 karena tesku tidak menyalakan `AI_CONVERSATION_TREE=on` (harness mematikannya, 409 `pending_branch_changed`); diperbaiki di berkas tes, putaran kedua bersih.
