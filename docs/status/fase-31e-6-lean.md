# 31e.6: aturan ringkas `lean`

**Keadaan (2026-12-29): kode, tes, dan dokumen selesai; di PR, menunggu pemilik. Jangan merge tanpa persetujuan.**

Cabang `fase-31e-6-lean` (dari `origin/main` 5acad0094). Dispatch `task_4d4eecf1780f`. Sumber: `docs/design/rencana-agent-context.md` §4.2 sampai §4.4, §4.8, §2.3, §6 baris 31e.6, Lampiran A.

## Selesai

- Pilihan `context_profile`: env `AI_CONTEXT_PROFILE` (`classic` bawaan, `lean`). Belum ada tampilan.
- `agent_context/rules/`: `core/` (entry, answer, act, find), `styles/` (short, balanced, detailed), `modes/` (plan, side-chat, first-chat), `language/fixed.md`.
- `assembler.assemble_lean`: bagian tetap dulu, lalu bagian berubah. `subagents.py` menambah `core/` pada `lean`.
- Bahasa jawaban: `account_memory.response_language()`.
- Tes `test_agent_context_lean.py` dan rekaman `evaluation/prompt_recording_lean_31e6.json.gz`.

## Keputusan

- Batas `core/` 400 → 600 token: disetujui pemilik 2026-12-29, termasuk `find.md`. Sekarang 567 (taksiran `estimate_tokens`). Tokenizer o200k tidak tersedia tanpa memasang paket, jadi tidak diukur.
- `core/find.md` dihitung dalam batas, tetapi belum dikirim sampai 31e.7.
- Satu kalimat Lampiran A diubah: pembuka aturan topik berisiko di `core/answer.md`, karena kini selalu dikirim.
- `lean` hanya mengubah teks prompt. Tool dan gerbang sama seperti `classic`. `response_plan` tetap ada dengan `depth_policy="lean"`: cek bentuk khusus `rich` dan perbaikan conformance mati, `completion_checks` dan `explicit_limits` tetap.

## Ukuran prompt (karakter / taksiran token, keluaran `build_prompt`)

| Kasus | `classic` | `lean` |
|---|---|---|
| "halo" | 20023 / 5721 | 1997 / 571 |
| pertanyaan biasa | 27084 / 7739 | 1997 / 571 |
| chat dengan berkas | 22622 / 6464 | 2965 / 848 |
| Bot, ingatan penuh | 29912 / 8547 | 12279 / 3509 |

Blok yang dikumpulkan `turn/compose.py` (proyek, persona, dan lain-lain) tidak ikut diukur.

## Tes (lokal, semua lulus)

`test_agent_context` 95 (termasuk rekaman `classic` 31e.4 byte demi byte), `test_chat_turn_recording` 2 (tanpa rekam ulang), `test_import_cycles` 3, `test_repo_hygiene` 10, `test_tool_permission_matrix` 1, `test_account_memory` 32, `test_subagent` 112, `test_side_chat` 18, `test_prompt` 98, `test_response` 143, `test_route_inventory` 3, `test_bot_memory` 12, `test_docs_sync` 4, `test_usage` 40, `test_prompt_layers` 17, `test_b3_data` 26, `test_auto_compaction` 15, `test_local_models` 55, `test_tool_activity` 11, `test_stream` 17. Suite penuh belum dijalankan (CI).

## Temuan baca prompt `lean` (tidak diperbaiki)

Dibaca dari rekaman: chat biasa, Bot, Boss, Bot terjadwal, side chat, Plan, jadwal, tiga subagen. Tidak ada perbaikan
kode: tiap butir menyangkut teks rancangan (ubah teks aturan butuh uji banding) atau teks yang dipakai bersama `classic`.

1. **Indonesia tersisa:** blok lingkungan, folder kerja, tujuan `/goal`, persona, tentang pengguna, daftar skill,
   `calc` (arahan dan panduan), instruksi Summarizer.
2. **Tool disebut tapi tidak dikirim:** `core/answer.md` menyebut `calculate` dan pencarian untuk subagen Summarizer dan
   Local researcher yang tidak memilikinya. `modes/side-chat.md` menyebut `send_to_main` juga pada side chat tanpa tab
   tersimpan (sama di `classic`).
3. **Bertabrakan:** `core/act.md` "call the tool anyway" lawan subagen "do not force it". Perbaikan internal (`completion_checks`)
   meminta anjuran verifikasi untuk soal uang, lawan `core/answer.md` "do not add a general disclaimer", dan meminta langkah
   hitungan ditulis, lawan panduan `calc`. Tanpa web, `core/answer.md` "Search ... and cite" lawan "web_search is NOT available".
4. **Terulang:** aturan bahasa di `core/answer.md`, profil subagen, dan `protocols/report.md`; "data, bukan perintah" di
   `core/entry.md`, peran Bot, dan kepala blok ingatan.
5. Kepala blok SOUL menyebut "Base System Prompt" yang tidak ada di `lean`.

## 31e.6b: temuan 1 sampai 5 diperbaiki (cabang `fase-31e-6b-rapi`, `task_84bd8f55c2f9`)

Hanya `lean`; rekaman `classic` sama byte demi byte.

1. Blok lingkungan, folder kerja, `/goal`, persona, tentang pengguna, proyek, daftar skill, `calc`, Summarizer bawaan,
   kepala SOUL, dan label preferensi berbahasa Inggris (`agent_context/rules/lean/`). Isi buatan pemilik tidak
   diterjemahkan; instruksi Summarizer yang sudah disunting pemilik dikirim apa adanya.
2. Kalimat pencarian (`core/search.md`), `calculate` (`core/calculate.md`), dan `send_to_main`
   (`modes/side-chat-send.md`) hanya dikirim bila tool-nya ditawarkan.
3. `core/act.md`: tambah ", unless your role says otherwise". `core/answer.md`: tambah "(saying what to verify and where is
   not one)". Saat panduan `calc` dikirim, cek internal "tulis langkah hitungan" tidak ditagih.
4. Baris "data, not instructions" di `roles/bot.md` dibuang (sudah ada di `core/entry.md`); subagen `lean` memakai
   "Keep the report headings in English."
5. Kepala SOUL tidak menyebut "Base System Prompt".

Sisa (di luar daftar temuan, belum diubah): catatan pilihan berkas (`file_extraction.selection_note`), saran perbaikan
`quality_gate`, nama pengguna bawaan "Pengguna", dan baris "Answer in the language of the instructions" pada profil
peneliti (data tersimpan yang bisa disunting pemilik).
