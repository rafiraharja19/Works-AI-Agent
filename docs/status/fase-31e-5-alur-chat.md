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
