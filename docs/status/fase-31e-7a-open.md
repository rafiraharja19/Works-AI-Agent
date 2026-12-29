# 31e.7a: panduan fitur dan `open`

**Keadaan (2026-12-29): kode, tes, dan dokumen selesai; PR ke `main`. Jangan merge tanpa persetujuan.**

Cabang `fase-31e-7a-open`. Dispatch `task_784a4d05d4b3`. Sumber: `docs/design/rencana-agent-context.md` §4.2, §4.5, Lampiran A. Hanya profil `lean`; `classic` tidak berubah.

## Selesai

- `agent_context/rules/guides/`: 11 panduan artifact, `artifact.md` (aturan bersama semua artifact), dan 14 panduan kelompok tool. Terbesar 353 token (batas 500).
- `tool_registry.py`: `FEATURE_TOOLS` (fitur ke nama tool) dan baris `open` (terkunci untuk subagen, inti, tanpa efek, tanpa kartu, boleh di Plan).
- `tools_open.py`: tool `open(name)`. Fitur diikat per giliran dari tool yang benar-benar ditawarkan (`run_context.features`). Nama tak dikenal, nama terlarang, dan subagen dijawab sama.
- Daftar fitur (25 baris, paling banyak 350 token) dan `core/find.md` di bagian tetap prompt `lean`. Bersama keduanya sekitar 414 token.
- Jalur giliran dan lanjutan (`turn/compose.py`, `turn/resume_common.py`) menawarkan `open` pada `lean`, termasuk incognito.

## Keputusan

- Ringkasan di daftar dipendekkan dari Lampiran A: teks lampiran sekitar 400 token, melewati batas 350.
- Telegram, WhatsApp, dan email tidak mendapat panduan artifact: kanal itu tidak menampilkannya.
- `lean` tetap mengirim semua tool seperti sebelumnya, karena `use_tool` baru ada di 31e.8.
- `prompt_version` tetap `lean-1`.

## Rekaman dan matriks

- `evaluation/prompt_recording_lean_31e6.json.gz` direkam ulang: 319 dari 1016 prompt berubah, hanya sisipan blok fitur. `subagen/`, `build/`, `cek/`, `repair/`, dan `teks/` tidak berubah. Rekaman `classic` tidak direkam ulang.
- `fixtures/tool_permission_matrix.json`: 37.752 sel lama sama persis, 312 sel baru semuanya `open`.

## Tes (lokal)

- Lulus, 66 tes: `test_agent_context_features`, `test_agent_context_lean`, `test_tool_inventory`, `test_tool_table`, `test_docs_sync`, `test_import_cycles`, `test_repo_hygiene`.
- Gagal di mesin ini, sama jumlahnya pada salinan `HEAD` tanpa perubahan (banyak HTTP 403): `test_resume_guard` (15 gagal, 1 error), `test_resume_parity` (8), `test_side_chat` (7), `test_subagent_events` (1 gagal, 1 error), `test_tool_hooks` (2 gagal, 1 error), `test_tool_retry` (1). Penyebab tidak diselidiki; CI yang menentukan.
- Suite penuh tidak dijalankan lokal (CI).

## Belum

- Kata kunci yang menyiapkan fitur (31e.7b), uji dengan model (31e.7c), `find` dan `use_tool` (31e.8).
- Catatan berkas aturan dan tool yang terkirim (aturan 16 kontrak) bukan bagian tugas ini.
