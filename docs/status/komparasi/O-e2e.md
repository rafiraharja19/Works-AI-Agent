# O-e2e: berkas .docx buatan shell muncul di kartu Output

Verifikasi ujung ke ujung (hanya uji, tanpa perubahan kode app) untuk rencana `docs/design/rencana-output-dokumen-14b.md` (O1 + O2).

- **SHA main:** `f3da5a6` (memuat merge PR 271)
- **Skrip:** `apps/desktop/test/o-e2e-shell-output.mjs` (Electron nyata lewat CDP, lebar 1280, `Emulation.setFocusEmulationEnabled`)
- **Seed:** `seed_ui_audit.py` ke `WORKS_DATA_DIR` sementara (`mktemp`), port debug acak 19000-19899. DB nyata tidak disentuh.

## Cara memicu run_shell tanpa LLM nyata dan tanpa ubah kode
1. Server HTTP palsu lokal (di dalam skrip) meniru `POST /v1/chat/completions` OpenAI (SSE). Panggilan pertama membalas `tool_call run_shell` (`cwd` = folder kerja sementara, perintah `Set-Content -Path laporan.docx -Value '...'`), panggilan sesudah hasil alat membalas teks akhir.
2. Lewat API biasa: `PUT /api/providers/fakeo` (kind `openai_compat`, base_url server palsu), `PUT /api/models/fakeo%2Fm1`, `PUT /api/roles/agent_step`, `POST /api/permissions/folders` (`readwrite`, folder kerja), `POST /api/approval-rules` (allow untuk perintah itu, supaya tanpa kartu persetujuan).
3. `POST /api/chat/stream` (model `fakeo/m1`) membuat percakapan baru; `run_shell` dieksekusi sungguhan oleh backend. Folder kerja berisi `lama.txt` sejak awal.
4. Buka percakapan itu di UI, Session rail terbuka, terang lalu gelap.

## Hasil
| Butir | Hasil | Bukti |
|---|---|---|
| (a) `GET /api/checkpoints?conversation_id=…` memuat `laporan.docx` `existed=false` | LULUS | `[{"path":"…\works-oe2e-kerja-…\laporan.docx","existed":false,"tool":"run_shell","size":0,"status":"changed"}]` |
| (b) kartu Output menampilkan `laporan.docx`, tooltip jalur penuh, terang dan gelap, 1280 | LULUS | teks kartu `Output / 1 / laporan.docx`; atribut `title` = jalur penuh; screenshot di bawah |
| (c) berkas yang sudah ada sebelum perintah (`lama.txt`) tidak tampil | LULUS | tidak ada di respons checkpoints maupun di kartu (terang dan gelap) |

Skrip: 11/11 OK.

Screenshot: `docs/status/uji-14b/O-e2e/O-e2e-light.png`, `O-e2e-dark.png`.

## Catatan
- `size` baris checkpoint berkas baru = 0 (rancangan O1: tidak ada blob untuk berkas yang belum ada).
- Banner "Works is not connected to an AI provider yet" di screenshot muncul karena provider `gemini` bawaan tidak punya kunci di data sementara; tidak terkait fitur ini.
- Roll back (menghapus berkas buatan shell) tidak diuji di sini; dicakup `test_shell_new_files_o1.py`.
