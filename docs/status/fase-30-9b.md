# Fase 30.9b: batas kartu berkas run_shell (temuan S1 audit Fase 30)

- Status: kode + tes selesai; PR menunggu CI.
- Keputusan pemilik (item 94, 2026-12-09): `MAX_SHELL_ARTIFACTS` tetap 5 (literal mandiri, tidak ikut `MAX_FILES_PER_MESSAGE`) dan ada batas total byte per panggilan `run_shell`.
- Perubahan: `services/agent/tools_local.py` (`MAX_SHELL_ARTIFACTS = 5`, `MAX_SHELL_ARTIFACT_TOTAL_BYTES = 50 MB`; `_shell_artifacts` cek `lstat` sebelum membaca, berkas yang melewati total dilewati dengan log); tes di `services/agent/test_shell_file_artifact_25c7.py` mengunci angka 5, 50 MB, kasus 6 berkas, dan berkas yang melewati total.
- Batas per berkas 10 MB (`MAX_UPLOAD_FILE_BYTES`) tidak berubah.
