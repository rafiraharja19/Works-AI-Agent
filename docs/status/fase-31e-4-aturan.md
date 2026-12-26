# Status 31e.4: folder aturan dan pemuat

Cabang `fase-31e-4-aturan`. **Belum selesai, belum ada PR.** Worker berhenti karena batas 2 kali compact.
Tugas asli: task Orca `task_2c19b6e754f2`. Acuan: baris 31e.4 di `docs/design/rencana-agent-context.md` §6, §4.1, §4.2, AC-1, AC-2, AC-9, AC-10.

## Selesai

- Commit `59819b491`: rekaman 1007 prompt dari kode lama (`services/agent/evaluation/prompt_recording_31e4.json.gz`) dan `test_agent_context_prompts.py`. **Jangan direkam ulang untuk menutupi perbedaan.**
- `agent_context/loader.py`, `__init__.py`, `rules/.gitattributes`, dan `test_agent_context_loader.py` (tes ditulis dulu; gagal impor sebelum pemuat ada).
- `rules/classic/*.md`: isi diambil dari nilai modul lama oleh skrip, bukan diketik ulang. 50 literal di `prompt_builder.py` sudah memakai pemuat.
- Pengemasan (diperiksa dengan membaca, belum dengan build): penyaring `apps/desktop/electron-builder.yml` dan `SKIP_AGENT` di `apps/desktop/scripts/stage-app.mjs` tidak membuang `agent_context/rules/*.md`.

## Hasil tes saat berhenti

`test_agent_context_loader` + `test_agent_context_prompts`: 15 tes, 14 lulus, 1 gagal. `CRLF=0` di `prompt_builder.py`.
Ketiga tes rekaman lulus (byte sama) untuk pemindahan yang sudah tersambung.

Gagal: `test_every_rule_file_appears_in_a_recorded_prompt`. Empat potongan tidak pernah muncul di rekaman, jadi identitas byte-nya belum dibuktikan oleh rekaman: `check-clarify-ask-first`, serta tiga baris `checks-artifact` (carousel, featured-card, comparison-card).
Saran: rekam kasus **tambahan** dari kode lama (`git show 59819b491:services/agent/prompt_builder.py`) yang memicu keempatnya; kasus lama tidak diubah.

## Sisa

1. Sambungkan berkas yang sudah ditulis tetapi belum dipakai kode: `diagram-repair` (`build_repair_block`) serta `bot-soul`, `global-memory`, `team-notes`, `bot-memory` dan `*-warning` (`_format_*`). Pakai `loader.render`; Python menambah `\n` di awal dan akhir, juga `\n` setelah peringatan.
2. Pindahkan teks yang belum punya berkas:
   - `_format_file_context`: kalimat `{count} files are attached; ...`
   - `_rich_completion_instructions`: baris contoh kode (`{language}`) dan dua baris `clarify_policy=...; ask_user tool ...` (dua berkas)
   - `build_prompt`: instruksi STORED FILES. Ubah juga `test_belajar_sisa_21_7_7.py` (`test_prompt_marks_the_listing_as_untrusted_data`) agar membaca berkas aturan, bukan sumber `prompt_builder.py`.
   - Cari literal aturan lain yang terlewat di `prompt_builder.py` (label bagian tetap di Python).
3. Buktikan tes peka (ubah satu kata sementara), ukur waktu muat aturan.
4. Jalankan `test_import_cycles`, `test_repo_hygiene`, `test_docs_sync`, `test_belajar_sisa_21_7_7`, dan tes prompt lain.
5. Dokumen: `docs/contracts/agent-context.md` aturan 1-3 (tandai `now` hanya bila benar), `code-map.md`, `prompt-engineering.md`, `docs/PLAN.md`, `docs/status/agent-context.md` (31e.0, 31e.1, 31e.1b, 31e.2, 31e.3, 31e.9a sudah merge; 31e.13 berjalan).
6. Catat di rencana keputusan pemilik 2026-12-26: tes pengunci nama tool internal masuk 31e.13, dan lima daftar izin di luar tabel (kontrak, aturan 7) diperiksa di 31e.16.
7. PR ke `main`, kawal `ci-ok`, jangan merge.

## Catatan

- Jangkar dan logika `.replace()` sengaja tetap di Python sampai 31e.15.
- Belum direkam: tambahan blok wawancara `bot_kickoff` dan blok goal (tidak dipindah di irisan ini).
- Rekaman peka terhadap perubahan teks prompt dari PR lain; 31e.6 mengganti rekaman saat teks sengaja diubah.
- Jangan ubah `tools_local.py` dan `tools_*.py` (31e.13). `stream_response.py` dan `resume_response.py` tidak disentuh.
