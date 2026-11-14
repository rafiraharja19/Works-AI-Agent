# 14b-L L1.3 — field `task` di frame `subagent_activity`

- Frame `subagent_activity` kini membawa `task` (judul tugas: spasi dirapatkan, maks 120 karakter, dipotong dengan `…`).
- Event run tersimpan (`subagent_run_events`, 0067) membawa `task` di payload; tanpa migrasi (payload JSON).
- Run dependen: judul diambil dari instruksi asli, tanpa blok `<subagent_result>`.
- UI lama mengabaikan field tak dikenal.
- Berkas: `subagents.py` (`task_title`, outcome, `_record_step`), `chat_pipeline/finalize.py`, `test_subagent_events.py`. `store/subagents.py` tidak disentuh.
- Tes: `run_offline_tests.py -k subagent` → 101 tes, 0 gagal. Tanpa uji Electron (sesuai brief).
