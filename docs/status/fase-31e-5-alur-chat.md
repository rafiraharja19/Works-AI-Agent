# 31e.5: alur chat dipecah (T2), PR A

**Keadaan (2026-12-26): berhenti di batas 2 compact. Rekaman selesai dan di-push. Kode produksi belum diubah sama sekali.** Sisa pekerjaan untuk sesi baru.

Cabang `fase-31e-5a-alur-chat` (dari `origin/main` 718d63190). Dispatch awal `task_1dac6ee77378`. Sumber: `docs/design/rencana-agent-context.md` (§2.2 T2, §4.1, §6 baris 31e.5, §10), `docs/contracts/agent-context.md` aturan 15.

## Selesai

Commit `c159dd610`: rekaman perilaku dari kode lama.

- `services/agent/test_chat_turn_recording.py` + `services/agent/evaluation/turn_recording_31e5.json.gz`, **33 kasus**, model palsu di `gemini_client._adapter`. Lulus dua kali berturut-turut pada kode lama.
- Cakupan: jawaban biasa, protokol v1, tool, kartu izin, kartu tanya, putus sambungan, Stop, galat penyedia (awal, tengah, v1), model cadangan, incognito, side chat, Bot, mesin CLI, kompaksi otomatis, lanjut otomatis (dua mode), steer, sumber luar (webhook), rencana/diagram, gambar, lampiran.
- Yang direkam per kasus: bingkai SSE, permintaan ke model (system, messages, tools), baris DB yang bertambah/hilang, catatan pemakaian, dan efek samping (judul, ringkasan, pembelajaran, goal).
- **Jangan rekam ulang** untuk menutupi perbedaan. `--record-new` hanya menambah kasus, dan hanya dari kode lama.

Jalankan (sekitar 12 detik), dari `services/agent`:

```sh
WORKS_DATA_DIR=<temp>/fase-31e-5a-alur-chat/data NO_PROXY=127.0.0.1,localhost .venv/Scripts/python.exe test_chat_turn_recording.py
```

`REC_ONLY=<nama,nama>` membatasi skenario.

**Belum dibuktikan:** kepekaan tes (mutasi sengaja harus membuatnya gagal, lalu dikembalikan).

## Temuan penting sebelum memecah

1. **`test_import_cycles` membatasi desain.** Lingkaran terbesar sekarang 177 modul dan tidak boleh naik. Modul `turn/` diimpor `stream_response` (anggota lingkaran). Bila modul itu mengimpor anggota lingkaran mana pun (`conversations`, `chat_pipeline.finalize`, `capabilities`, ...), ia ikut masuk lingkaran dan tes gagal. Jadi modul `turn/` hanya boleh mengimpor modul di luar `import_cycle_baseline.json`; sisanya disuntikkan. Kalau ini tidak layak, **tanya koordinator**; jangan naikkan catatan diam-diam.
2. **Tes lama mengganti nama di `chat_pipeline.stream_response`** (`mock.patch`, `test_support_patching.patch_main`). Nama-nama ini harus tetap dibaca dari `stream_response` saat dipanggil: `PATIENT_RETRY_WINDOW_SECONDS`, `TITLE_WAIT_SECONDS`, `_maybe_generate_title`, `_message_usage`, `_make_agentic_dispatcher`, `_prepare_chat_stream`, `_stream_chat_response`, `begin_rollout_request`, `capabilities`, `classify_message`, `engine_turn`, `explain_notes`, `gated_agentic_stream`, `generate_agentic_stream`, `generate_summary_text`, `learning_turn`, `preferences_block_for`, `save_pending_tool_call`, `schedule_summary_refresh`, `set_ai_status`, `tree_mode_enabled`, `web_search_configured`. Rekaman juga mengganti `generate_image`, `upload_ai_generated_image`, `schedule_digest`, `prepare_file_turn`.
3. Pengimpor luar yang harus tetap jalan: `channels.py` (`_stream_chat_response`, `_prepare_chat_stream`), `routers/chat_stream.py`, `scheduler.py` (`_prepare_chat_stream`, `_current_leaf_id`), `resume_response.py` (`_maybe_schedule_auto_continue`, `_schedule_stream_idle`), `test_model_switch.py` (`_save_partial`).

Rancangan yang menjawab 1 dan 2: `_stream_chat_response` menyusun satu objek dependensi (`TurnDeps`, diisi dari global `stream_response` saat dipanggil) dan satu `TurnState` yang bisa diubah, lalu meneruskannya ke langkah di `turn/`. `TurnState` menggantikan `locals()` di blok `except`/`finally`. Bagian B (`resume_response`) menyusun `TurnDeps` sendiri, sehingga `turn/` tidak perlu dibongkar lagi.

## Peta `stream_response.py` (1652 baris, belum diubah)

| Langkah | Baris | Isi |
|---|---|---|
| awal | 418-446 | rollout, pemakaian, telemetri, `status_conversation_id`, `checkpoint_sink` |
| siapkan | 448-665 | status AI, kebijakan Bot, rute/model, konteks dan kompaksi, berkas, preferensi, memori, `build_prompt` |
| susun | 666-715 | tempelan prompt berurutan (B memindahkannya ke `agent_context/assembler.py`; kumpulkan di satu fungsi) |
| simpan pesan user | 717-788 | side chat, pohon pesan, lampiran, auto-save memori |
| awal jawaban | 790-810 | outline, `ResponseFinalizer` |
| jalankan | 812-1054 | mesin CLI, gambar, klarifikasi berkas, loop agentic termasuk jeda kartu dan steer |
| perbaikan | 1056-1119 | kalkulator, kemampuan |
| simpan jawaban | 1121-1242 | finalize, simpan, status IDLE, bingkai terminal |
| selesaikan | 1244-1303 | catatan penjelas, penilaian goal, pembelajaran, judul |
| galat | 1305-1383 | Stop, putus, HTTP, galat lain, `finally` |

Panjang sebelum: `_stream_chat_response` sekitar 998 baris, `_prepare_chat_stream` 256, `_maybe_schedule_auto_continue` 154. Target: tidak ada fungsi di atas 200, jadi `_prepare_chat_stream` juga dipecah.

`_partial_ready` membaca `locals()`: butuh bukan incognito, bukan side chat, `finalizer` dan `route` ada, `assistant_message_id` belum ada. Pertahankan arti ini.

## Sisa

1. Paket `chat_pipeline/turn/` dan tulis ulang `_stream_chat_response`; pecah `_prepare_chat_stream`.
2. Rekaman sama (33 kasus) dan bukti peka.
3. Tes terfokus lewat `run_offline_tests.py`: yang menyentuh `stream_response`/`channels`/`scheduler`, `test_agent_context_prompts`, matriks izin, `test_import_cycles`, `test_docs_sync`, `test_repo_hygiene`. Laporkan tiap tes lama yang harus diubah (targetnya nol).
4. Daftar panjang fungsi sebelum dan sesudah.
5. Uji Electron singkat dengan model palsu: kirim, tool berkartu, Stop, lanjut setelah memuat ulang. Cek memori bebas lebih dulu (terakhir hanya 295 MB; minimum 900 MB).
6. `services/agent/docs/code-map.md`, `docs/PLAN.md`, `docs/status/agent-context.md` (31e.4 merge PR #1183; 31e.5, 31e.9c, 31e.12 berjalan; hanya pekerja 31e.5 yang memperbaruinya). Arahan bagian B di berkas ini.
7. PR ke `main`, kawal sampai `ci-ok` hijau pada SHA terakhir. Jangan merge. Baca `docs/contracts/git-ci-release.md` dulu (belum dibaca).

Saran pecahan untuk sesi baru: (a) butir 1-4, (b) butir 5-7.
