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

**Keadaan (2026-12-26): rekaman jalur lanjutan selesai dan di-push (`3369ef992`). Kode produksi belum diubah. Berhenti karena sesi sudah 2 kali compact.**

Cabang `fase-31e-5b-lanjutan` (dari `origin/main` f257ea175). Dispatch `task_2265baa2ae32`. PR belum dibuka.

### Selesai

- `test_chat_turn_recording.py` dan `evaluation/turn_recording_31e5.json.gz`: 70 kasus (33 bagian A tidak berubah, 37 lanjutan kartu dan lanjut otomatis). Uji terakhir: 2 tes lulus. **Jangan rekam ulang.**
- Jalan (sekitar 45 detik), dari `services/agent`: `WORKS_DATA_DIR=<temp>/fase-31e-5b-lanjutan/data NO_PROXY=127.0.0.1,localhost .venv/Scripts/python.exe test_chat_turn_recording.py`. Baris `ProviderError (http=500)` di stderr memang dari skenario galat.
- Mesin CLI tidak lewat `resume_response.py` (kartunya `cli_engine/live_cards`, giliran tetap hidup), jadi tidak direkam di sini.

### Sisa, berurutan

1. Pecah `_stream_ask_user_response` (`resume_response.py:131-646`, sekitar 516 baris) dan `_stream_auto_continue_loop` (`:851-1197`, sekitar 347 baris) memakai langkah `turn/` lewat `TurnDeps` sendiri; tidak ada fungsi di atas 200 baris.
2. Pindahkan tempelan `system_instruction` di `turn/compose.py` (`run`) ke `agent_context/assembler.py` (berkas baru): kerangka tetap lalu berubah (§4.3), `classic` sama byte demi byte, aturan 15 ditandai jujur.
3. Periksa temuan bagian A (mengetik saat kartu izin menunggu) terhadap `c5118f3cf`.
4. Bukti: rekaman peka (mutasi), tabel panjang fungsi, baseline lingkaran impor hanya untuk modul pecahan, `test_agent_context_prompts`, `test_import_cycles`, `test_docs_sync`, `test_repo_hygiene`, `test_tool_permission_matrix`, tes yang menyentuh `resume_response`; uji Electron (izinkan, tolak, kartu tanya, lanjut sesudah muat ulang) dengan screenshot di `docs/design/screenshots/fase-31e-5b-lanjutan/`.
5. `code-map.md`, `docs/PLAN.md`, `docs/status/agent-context.md`; merge `origin/main` (sudah bergerak: #1186 `33052590f` dan `4e7b52baa`); buka PR, kawal `ci-ok`, jangan merge.

### Yang harus tetap utuh saat memecah

- Nama yang diganti tes pada `resume_response` dan harus dibaca dari modul itu saat dipanggil: `_make_agentic_dispatcher`, `resume_agentic_stream`, `begin_rollout_request`, `PATIENT_RETRY_WINDOW_SECONDS`, `learning_turn`, `ResponseFinalizer`, `_local_approval_result`, `finalize_pending_tool_call`, `_schedule_checkpoint_release`, `_schedule_stream_idle`, `goals`, `lease_heartbeat`, `load_pending_tool_call`, `load_pending_receipt`, `claim_pending_tool_call`, `release_pending_tool_call`, `get_or_create_conversation`, `set_ai_status`, `save_pending_tool_call`. Cari lagi dengan grep sebelum mulai.
- Tes yang membaca teks sumber `resume_response.py`: `test_data_sisa_21_7_9.py:212` (`lease_heartbeat(conversation_id, pending_id, attempt_id)`, `heartbeat.cancel()`); `test_giliran_sisa_21_7_10.py:32` (`agentic_tools.append(OPEN_FILE_TOOL)`, `resumable_state.get("calc_tool_mode") is True`, `grounding_prefix=_grounding_texts(`) dan `:42` (AST: `_stream_ask_user_response` berakhir dengan `try`; `begin_rollout_request` dan `function_response` tidak di luarnya); `test_model_provider_21_7_3.py:43` (tidak ada `run_in_executor(None`); `test_tool_table.py:61` (`_local_approval_result` di berkas ini); `test_auto_compaction.py:268` (tidak ada `auto_compact`).
- Kedua jalur lanjutan tidak sama dengan `turn/run.py`; jangan disatukan diam-diam:
  - Jeda ulang lewat kartu: tidak memanggil `set_ai_status`/`goals.mark_waiting`, menyimpan dengan `expected_pending_id` dan `attempt_id`, dan tidak menambahkan `partial_text`/`tool_activity` di berkas ini (apakah `gemini_client` sudah membawanya belum diperiksa).
  - Jeda ulang lewat lanjut otomatis: memanggil keduanya dan menggabungkan `partial_text` serta `tool_activity`.
  - Hanya jalur kartu yang mengenal `__action_done__`, hasil Deny/kedaluwarsa tanpa model, side chat, finalisasi transaksional, dan Stop (`_schedule_stopped_finalize`).

### Temuan (bawaan kode lama, tidak diubah)

- Sesudah lanjutan gagal atau dihentikan, pelepasan checkpoint (`awaiting_input`) dan status `idle` berjalan di dua thread executor. `ai_status` akhir bisa `idle` walau kartu masih menunggu. Pembanding rekaman menyamarkannya.
- Di tes, `write_file` dengan path relatif mengarah ke cwd proses backend, bukan folder kerja percakapan. Belum diperiksa di aplikasi.
