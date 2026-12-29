# 31e.5: alur chat dipecah (T2), PR A

**Keadaan (2026-12-26): kode bagian A selesai dan di-push. Verifikasi, uji Electron, dan dokumen selesai; sisa PR dan CI.**

Cabang `fase-31e-5a-alur-chat` (dari `origin/main` 718d63190). Dispatch `task_1dac6ee77378` (rekaman), `task_d185dfa0f4ef` (pemecahan). Sumber: `docs/design/rencana-agent-context.md` (§2.2 T2, §4.1, §6 baris 31e.5, §10), `docs/contracts/agent-context.md` aturan 15 dan 17.

## Selesai

- Paket `services/agent/chat_pipeline/turn/`: `state.py` (`TurnDeps`, `TurnState`), `prepare.py` (`start`, `route`, `context`), `compose.py`, `run.py`, `save.py` (`user_message`, `answer`), `finish.py`. `_stream_chat_response` memanggil langkah itu berurutan dan `_prepare_chat_stream` ikut dipecah.
- Rekaman 33 kasus lulus pada kode baru, tanpa direkam ulang.
- Rekaman terbukti peka: mengubah `"stage": "context"` menjadi `"konteks"` di `turn/prepare.py` membuat 33 dari 33 kasus gagal; mutasi sudah dikembalikan.
- `import_cycle_baseline.json`: modul 177 → 182 (hanya `chat_pipeline.turn.{compose,finish,prepare,run,save}`), impor dalam fungsi 327 → 326. Modul `turn/` tidak mengimpor `stream_response`. Pengecualian aturan 17 ditulis di bawah tabel kontrak (keputusan koordinator).

| Fungsi | Sebelum | Sesudah |
|---|---|---|
| `_stream_chat_response` | sekitar 998 | 140 |
| `_prepare_chat_stream` | 256 | 173 |
| `_maybe_schedule_auto_continue` | 154 | 154 |
| terpanjang di `turn/` (`save.answer`) | - | 124 |

`stream_response.py`: 1652 → 838 baris.

## Hal yang perlu disebut di PR

- `test_chat_turn_recording.py` diubah sekali (`046176ed0`): peristiwa `status idle` penutup dikirim dari thread executor, urutannya tidak tetap juga pada kode lama. Pembanding memindahkannya ke akhir. Berkas rekaman tidak berubah.
- Daftar nama yang diganti tes pada serah terima lama tidak lengkap: 15 nama lain juga harus dibaca dari `stream_response` saat dipanggil (lihat `TurnDeps`, total 39 bidang).
- Satu tes lama diubah: `test_giliran_sisa_21_7_10.py` mencari teks sumber yang pindah dari `stream_response.py` ke `turn/run.py` (`calc_tool_mode` kini `st.calc_tool_mode`).
- `generate_agentic_stream` diteruskan lewat `lambda`, karena 4 tes menggantinya sesudah giliran mulai. Nama lain dipotret di awal giliran.

## Tes

Rekaman, dari `services/agent` (sekitar 12 detik):

```sh
WORKS_DATA_DIR=<temp>/fase-31e-5a-alur-chat/data NO_PROXY=127.0.0.1,localhost .venv/Scripts/python.exe test_chat_turn_recording.py
```

`REC_ONLY=<nama,nama>` membatasi skenario. **Jangan rekam ulang** untuk menutupi perbedaan; `--record-new` hanya menambah kasus, dan hanya dari kode lama.

Tes terfokus (sekitar 103 modul: yang menyentuh `stream_response`/`channels`/`scheduler`, `agent_context`, izin, lingkaran impor, dokumen, kebersihan repo): jalan penuh 103 modul, 1792 tes: 4 gagal, 1 galat, 1 dilewati, semuanya dari dua sebab di atas. Sesudah diperbaiki, hanya 7 modul yang diulang (yang gagal, rekaman, lingkaran impor, kebersihan repo, sinkron dokumen): 66 tes lulus, 0 upaya koneksi keluar. Pada jalan penuh ada 2 upaya koneksi non-loopback (diblokir); lihat bagian Verifikasi.

## Verifikasi sesi 3

- Tinjauan diff terhadap kode lama (cabang galat, putus, Stop, urutan `finally`, jalur jeda dan jawaban): tidak ada temuan. Pemeriksaan penambalan tes: tidak ada nama yang ditambal tes lalu diimpor langsung oleh `turn/`.
- Koneksi keluar: `test_ai_generated_images` sendirian 0 upaya (cabang dan `main`). Jalan 13 modul sampai modul itu, 4 kali per sisi: cabang 4, 2, 4, 2; `main` 2, 2, 2, 4. Semuanya dari `web_extract.py` `_request`, tercatat pada `test_action_idempotency` (yang sendirian 0 upaya). Bawaan `main`, bergantung waktu; tidak diperbaiki di sini.
- `origin/main` (c5118f3cf, 31e.12) di-merge; konflik hanya di `docs/contracts/agent-context.md`, dua paragraf dipertahankan.
- CI pertama gagal di shard 2: tiga tes membaca teks `stream_response.py` yang sudah pindah ke `turn/` (di luar jalan terfokus lokal), dan kasus rekaman `kartu_izin_tool` ikut panjang path TEMP mesin. Pembanding kini menyamarkan `args_sha` dan `system_instruction_chars` untuk kasus itu saja; berkas rekaman tidak berubah. `test_model_provider_21_7_3` kini ikut memeriksa modul `turn/`.
- Rekaman (33 kasus), `test_agent_context_prompts`, `test_tool_permission_matrix`, `test_import_cycles`, `test_docs_sync`, `test_repo_hygiene`: 23 tes lulus, 0 upaya koneksi.
- Electron dengan model palsu: kirim, tool berkartu, Stop, muat ulang lalu lanjut: 10 pemeriksaan lulus pada jalan terakhir. Jalan-jalan sebelumnya gagal karena skrip uji (pola tombol `Allow`, klik saat kartu bergerak, composer belum siap). Screenshot: `docs/design/screenshots/fase-31e-5a-alur-chat/`.
- Teramati, di luar jalur yang diubah (`resume_response.py`): pada satu jalan, mengetik pesan saat kartu izin masih menunggu menolak tool dan tidak ada jawaban lanjutan yang tampil. Belum dibandingkan dengan `main`.

## Arahan bagian B

- `resume_response.py` menyusun `TurnDeps` sendiri dengan cara `_turn_deps()` di `stream_response.py`, supaya `turn/` tidak perlu dibongkar lagi.
- Tempelan prompt berurutan sudah berkumpul di `turn/compose.py`; itu yang pindah ke `agent_context/assembler.py`.
- Nama baru yang dibaca langkah `turn/` dan diganti tes harus lewat `TurnDeps`, bukan diimpor langsung: impor langsung membuat penggantian di tes tidak berlaku.

## Bagian B (31e.5b): serah terima

**Keadaan (2026-12-29): selesai dan diverifikasi (sesi 3); PR #1191 dibuka, belum di-merge.**

Cabang `fase-31e-5b-lanjutan`.

### Selesai

- Merge `origin/main` dengan #1186 (`c7be0d696`): 70 rekaman lulus tanpa direkam ulang. **Jangan rekam ulang.**
- `3d2f81b51` lanjut otomatis ke `turn/resume_loop.py`; `d970e4d7c` kartu dijawab ke `turn/resume_card.py`; bersama di `turn/resume_common.py` dan `turn/stream_items.py`.
- Penyimpangan dari tugas: jalur lanjutan memakai `ResumeDeps` sendiri di `turn/state.py`, bukan `TurnDeps` (39 medan wajibnya khusus jalur utama).
- Panjang fungsi: `_stream_ask_user_response` 516 jadi 97; `_stream_auto_continue_loop` 347 jadi di bawah 60; terpanjang di hasil pecahan `resume_card.save` 121, `resume_card.context` 73, `resume_loop.save` 69. `_prepare_ask_user_response` tetap 112.
- Modul baru di lingkaran impor (hasil pecahan): `chat_pipeline.turn.resume_card`, `resume_common`, `resume_loop`, `stream_items`.
- Tiga tes pembaca teks sumber disesuaikan: `test_giliran_sisa_21_7_10.py`, `test_model_provider_21_7_3.py`, `test_repair_hint.py` (yang terakhir baru tertangkap CI, di luar daftar terfokus lokal).
- `8a3c83b10` `agent_context/assembler.py`: `classic` sama byte demi byte. Aturan 15 BELUM dipenuhi `classic`; barisnya di `docs/contracts/agent-context.md` kini berlaku di 31e.6. `stable_first` belum dipakai. Tidak dipindah: tambahan perbaikan diagram di `turn/run.py` `_main_stream` dan tempelan lanjutan di `gemini_client.py`.
- `services/agent/docs/code-map.md` sudah memuat modul baru.

### Temuan bagian A: mengetik saat kartu izin menunggu

Bawaan lama, bukan akibat #1187, tidak diperbaiki. Dibandingkan lewat kode, tidak dijalankan di `c5118f3cf`. Sesi 3 membuktikannya di aplikasi pada cabang ini: kartu tertutup sebagai `Denied`, tidak ada permintaan ke model dalam 5 detik (screenshot 8).

- UI mengirim teks ketikan sebagai jawaban `deny` dengan catatan `other_text` (`apps/ui/src/components/chat-pane-content.tsx`, `answerTarget`). Berkas UI tidak berubah sejak `c5118f3cf`.
- `_local_approval_result` (identik dengan `c5118f3cf`) menyelesaikan `deny` tanpa memanggil model (11.2zb), jadi memang tidak ada jawaban lanjutan.
- Untuk pemilik: placeholder kartu berbunyi "Tell Works what to do instead", tetapi model tidak dipanggil sehingga instruksinya tidak dijalankan saat itu.

### Hasil uji (lewat `run_offline_tests.py -k <modul>`)

Jalankan tes hanya lewat runner; `-m unittest` langsung memberi 403 dan WinError 32 palsu.

- Pada `d970e4d7c`, lulus: `test_chat_turn_recording`, `test_resume_parity`, `test_resume_double_execution`, `test_steer`, `test_conversation_status`, `test_import_cycles`, `test_giliran_sisa_21_7_10`, `test_model_provider_21_7_3`, `test_data_sisa_21_7_9`, `test_auto_continue`, `test_auto_compaction`, `test_tool_table`, `test_tool_permission_matrix` (721 detik).
- Pada pohon `8a3c83b10`, lulus: `test_agent_context_assembler`, `test_agent_context_prompts`, `test_chat_turn_recording`, `test_import_cycles`, `test_docs_sync`, `test_repo_hygiene`.

### Verifikasi sesi 3

- Merge `origin/main` dengan `37ffa4612` (`c79007962`). Pada pohon itu 34 modul lulus lewat runner: `test_chat_turn_recording` (70 kasus, tidak direkam ulang), `test_agent_context_prompts`, `test_agent_context_assembler`, `test_import_cycles`, `test_docs_sync`, `test_repo_hygiene`, `test_path_spellings`, semua `test_*.py` yang menyebut `resume_response`, dan `test_tool_permission_matrix`.
- Tinjauan diff jalur kartu (ditolak, kedaluwarsa, klaim dan pelepasan checkpoint, Stop, putus sambungan, beda dengan lanjut otomatis): tidak ditemukan beda perilaku terhadap `origin/main`.
- Kepekaan rekaman: mengubah `route` pesan tersimpan di `turn/resume_card.py` menggagalkan 23 dari 70 kasus; dikembalikan.
- Electron dengan model palsu (data sementara, tema gelap, 1280x800): izinkan, tolak, kartu tanya, lanjut sesudah muat ulang, dan mengetik saat kartu menunggu lulus. Screenshot di `docs/design/screenshots/fase-31e-5b-lanjutan/`. Skripnya tidak disimpan di repo. Tema terang tidak diuji.

### Temuan lain (bawaan kode lama, tidak diubah)

- Sesudah lanjutan gagal atau dihentikan, pelepasan checkpoint (`awaiting_input`) dan status `idle` berjalan di dua thread executor. `ai_status` akhir bisa `idle` walau kartu masih menunggu. Pembanding rekaman menyamarkannya.
- Sesudah **Allow**, ikon perisai di sidebar dan tab masih tampak beberapa detik (di jalur muat ulang hilang antara 4 dan 8 detik), padahal `ai_status` sudah `idle`. Screenshot 2 dan 7 diambil dalam jeda itu. Belum dibandingkan dengan `main` di aplikasi; UI tidak diubah di cabang ini.
- Di tes, `write_file` dengan path relatif mengarah ke cwd proses backend, bukan folder kerja percakapan. Belum diperiksa di aplikasi.
