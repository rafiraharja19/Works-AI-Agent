# Hard Stop ikut menghentikan program latar Full access, dan F4
- Status: menunggu merge
- Diperbarui: 2026-12-24 (worker Orca, Sonnet)
- Branch / worktree: fix-31d-hard-stop-proses-lepas di D:\Works-AI-Agent\fix-31d-hard-stop-proses-lepas
- Langkah terakhir selesai: kode, tes, teks, dokumen, dan screenshot; PR dibuka
- Langkah berikutnya: merge oleh main chat setelah `ci-ok` hijau
- Menunggu: main chat (merge)

## Hasil
- Lokal (lewat `run_offline_tests.py -k`) lulus: process_manager 25, tools_local 76 (1 dilewati), coding_agent 52, external_agents 58, automation_pause 19, run_manager 21, full_access 69, work_mode 13, remote_access 37, schedule 41, workflows 23, subagents 49. Vitest `automations-section.test.tsx` 4/4.
- Screenshot (Chrome headless, terang 1280): `docs/design/screenshots/fix-31d-hard-stop-proses-lepas/automations-light-1280.png`.
- `reap_orphans`: proses lepas sesi sebelumnya tidak perlu dijangkau Hard Stop. Backend mati = Job Object ikut mematikan pohonnya. Bila job gagal dibuat, hanya PID utama tercatat yang dibunuh saat start; PID yang gagal dibunuh tidak terjangkau Hard Stop.
- Belum diperiksa: tombol tray dan `/pause` nyata, coding agent asli (tes memakai tiruan), proses anak bertingkat di Hard Stop (mengandalkan `stop` yang sudah ada), macOS/Linux (dijalankan CI bila ada).
