# Status Fase 34.2 🔒 — `send_to_main`, Antrean, Kartu "From side chat", ActionArtifact Side Chat (Backend)

**Status:** PR backend dibuka, menunggu tinjauan keamanan (branch `fase-34-2-send-to-main`, basis `origin/main` @ `10455176`, **BELUM di-merge**). UI menyusul pada irisan lain.
**Acuan:** ARCHITECTURE §15 (`KS-2`, `KS-3`, `D-2`, `D-6`, `D-7`, `D-10`, `D-11`, `D-12`).
**Batas ownership:** 0 perubahan pada `apps/ui/**`, `apps/desktop/**`, `THIRD_PARTY_NOTICES.md`.

## 1. Ringkasan Implementasi

1. **Migrasi** [0084_side_proposals.sql](../../services/agent/store/migrations/0084_side_proposals.sql): kolom `messages.side_card` (JSON), tabel `side_proposals` (status `proposed`/`queued`/`sent`/`declined`, FK cascade ke tab dan percakapan, batas judul 1-120 dan isi 1-8000 sebagai `CHECK`), tabel `side_action_decisions` (kunci `side_chat_id` + `message_id` + `op_id`, FK cascade).
2. **Usulan** ([side_proposals.py](../../services/agent/side_proposals.py), [tools_side_chat.py](../../services/agent/tools_side_chat.py)): tool `send_to_main` hanya tersedia di Run side chat dan hanya membuat baris `proposed`. Tidak ada baris `messages` main yang ditulis sebelum pemilik menekan Send. Tombol manual (`D-10`) memakai endpoint server yang sama dan menghasilkan kartu konfirmasi yang sama; tidak ada jalur prefill komposer.
3. **Send / Don't send**: `POST .../proposals/{id}/send` (dengan sunting judul, isi, dan pengurangan daftar berkas) dan `.../decline`. Keputusan hanya dari `proposed` (compare-and-set), percobaan kedua mendapat `409 proposal_already_decided`.
4. **Antrean (`D-6`)**: bila main sibuk (Run main aktif, atau kartu izin / `ask_user_question` main menunggu) Send berstatus `queued`. Server menyisipkan kartu FIFO dalam satu transaksi setelah Run main selesai ([run_manager.py](../../services/agent/run_manager.py)) dan saat startup ([main.py](../../services/agent/main.py), `recover_queue`). Penyisipan memakai `UPDATE ... WHERE status IN ('proposed','queued')` dan membatalkan transaksi bila `rowcount != 1`, sehingga tepat-sekali. Endpoint `GET/PATCH/DELETE /api/conversations/{id}/side-queue[/{pid}]` untuk baca, sunting, dan hapus.
5. **Kartu (`D-12`)**: baris `messages` role `user` dengan `side_card`; teks polos `From side chat: ...` di `content` untuk klien lama. Riwayat agent main merender kartu dari `side_card` dalam tag `<side_chat_card>` (tag di-escape) dan menggabungkannya ke giliran user berikutnya ([prompt_builder.py](../../services/agent/prompt_builder.py)), sehingga kartu tidak memicu jawaban sendiri. Asal tidak tepercaya (`origin.untrusted`) membawa `untrusted.NOTICE` dan menandai Run lewat `untrusted.mark_tainted`, sehingga memori otomatis tetap melewati gerbang `learning.untrusted_source`.
6. **Batas (`D-7`)**: isi 8000, judul 120, berkas 50 (sisa `+N more`), divalidasi ulang di server. Daftar berkas dihitung server dari `checkpoints.side_chat_id` dan hanya yang berada di folder kerja; klien hanya boleh mengurangi.
7. **ActionArtifact side chat (`D-2`)**: `POST .../side-chats/{sid}/action-response` ([side_actions.py](../../services/agent/side_actions.py)) memakai `tools_reminders.apply_operation` yang sama dengan main chat. Satu klaim per (tab, id pesan JSON tab, op); percobaan ulang idempoten. Entri tab dari server kini punya `id`.
8. **Remote (`D-11`)**: semua rute baru tidak ada di `remote_access.ALLOWED` (diuji).

## 2. Audit Keamanan Mandiri (diff)

| Area | Hasil |
|---|---|
| IDOR | Semua rute memeriksa percakapan ada, tab milik percakapan itu, dan usulan milik tab + percakapan itu; selain itu `404` tanpa membocorkan keberadaan. Antrean dikunci `conversation_id`. Diuji lintas percakapan. |
| Keputusan ganda / race | CAS status dalam transaksi `BEGIN IMMEDIATE`; sisip kartu membatalkan transaksi bila CAS gagal; klaim aksi lewat `INSERT OR IGNORE` pada primary key. |
| Path traversal | `check_rel_path` menolak absolut, drive, `\`, `..`, NUL; daftar berkas dari checkpoint dibuat relatif terhadap folder kerja dan berkas di luar folder dibuang. Klien tidak dapat menambah berkas. |
| SQL | Semua nilai terparameter. Satu-satunya f-string (`_save_edits`) memakai nama kolom dari dict tetap di kode, bukan input klien. |
| Kebocoran ke main/remote | Tanpa Send tidak ada baris main. Rute tidak masuk `remote_access.ALLOWED`. `side_card` hanya dibaca dari `messages` oleh klien lokal. |
| Injeksi lewat konten tidak tepercaya | Teks kartu di-escape (`escape_data_tags` + tag kartu), diberi peringatan `untrusted.NOTICE` bila tab memakai sumber web, dan men-taint Run sehingga memori otomatis diblokir gerbang. |
| Pemalsuan ActionArtifact | `validate_pin_messages` membuang `artifacts` dari klien; operasi diambil dari artifact tersimpan server, bukan dari request; kunci `op_id` dari artifact. |
| Privasi log | Log hanya memuat nama kelas galat, tanpa judul/isi/path. Isi tool `send_to_main` melewati `redact_secrets`. |
| Penyalahgunaan | Maks 20 usulan `proposed` per tab (`409 too_many_proposals`). |

Risiko tersisa: judul/isi yang disunting pemilik tidak disaring secara semantik (pemilik adalah pihak tepercaya); `redact_secrets` hanya berlaku untuk jalur tool, bukan teks manual.

## 3. Tes

[test_fase_34_2_send_to_main.py](../../services/agent/test_fase_34_2_send_to_main.py): migrasi pada salinan DB v1, proposal → Send / Don't send, sunting pratinjau, IDOR, sekali-putus, batas `D-7` dan traversal, antrean (sibuk, menunggu kartu izin, pemulihan restart, tepat-sekali, FIFO, hook akhir Run), `side_card` + penggabungan riwayat + penanda tidak tepercaya, ActionArtifact sekali-pakai dan kepemilikan, penolakan remote, hapus tab (kartu `sent` tetap), main tidak berubah tanpa Send.
