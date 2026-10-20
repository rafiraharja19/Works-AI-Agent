# Subagent paralel (Fase 5)

Model utama dapat memanggil tool `delegate` untuk membagi riset/pekerjaan ke beberapa subagent sekaligus. Induk menunggu semua hasil (sinkron), lalu merangkumnya.

## Aturan tetap (tidak bisa diubah lewat GUI)
- Izin subagent = `profile.tools` ∩ tool yang boleh dipilih ∩ izin induk; tidak pernah melebihi induk.
- Tidak ada subagent bersarang (kedalaman 1). `delegate`, `ask_user_question`, `render_*`, `define_calculation`, `open_file`, `personal_reminders` tidak dapat dipilih. Artifact/diagram hanya model utama.
- Tindakan berisiko (`write_file`, `run_shell`) tidak dijalankan otomatis: subagent berhenti dengan status `needs_approval` dan permintaannya dikembalikan ke induk.
- Hasil subagent ditandai data tidak tepercaya (`untrusted.mark`); pemanggilan dicatat ke `audit_log` (`delegate`).
- Pembatalan tugas induk (stop/timeout) menghentikan subagent lewat `RunContext.cancel_event`.

## Dapat diubah pengguna (SQLite, API `/api/subagents/*`, UI di Fase 8)
- Pengaturan: `enabled`, `max_parallel` (default 3), `max_per_task` (6), `max_items_per_call` (5), `default_profile`.
- Profil: nama, deskripsi, instruksi, model (kosong = peran `subagent`, lalu `light`, lalu `gemini-3.1-flash-lite`), checklist tool, `max_seconds` (10-900), `max_steps` (1-20), `max_result_chars` (200-8000), `skills` (nama skill terpasang; isinya dimuat ke instruksi subagent sampai 6000 karakter, hanya skill aktif dan utuh hash-nya, tanpa tambahan izin; tool `use_skill` dapat dipilih, `propose_skill` tidak).
- Profil bawaan **Peneliti** dan **Peringkas** adalah baris biasa: dapat diubah, dihapus, diduplikasi, dan di-reset (`profiles-reset-defaults`; profil buatan pengguna tidak disentuh).

## Status hasil per subagent
`completed`, `failed`, `cancelled`, `budget_exceeded`, `needs_approval`. Kegagalan satu subagent tidak mengganggu yang lain. Riwayat di `subagent_runs`; run yang tertinggal `running` saat start ditandai interrupted.
