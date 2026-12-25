# 36.10a Resource manager, pembaca proses (backend saja)

- Status: ditahan
- Diperbarui: 2026-12-25 (worker Orca, Sonnet 5.6); berhenti karena batas 2 kali compact
- Branch / worktree: `fase-36-10a-pembaca` di `D:\Works-AI-Agent\fase-36-10a-pembaca`
- Langkah terakhir selesai: kode, tes, dan dokumen kontrak backend; lima modul tes terfokus hijau
- Langkah berikutnya: pengukuran dan jawaban §8, lalu PR dan `ci-ok` (rincian di bawah)
- Menunggu: koordinator menugaskan sesi lanjutan
- Rencana disetujui: [rencana-resource-manager.md](../design/rencana-resource-manager.md)

## Sudah ada

- `services/agent/process_table.py`: `NtQuerySystemInformation` lewat ctypes; batas buffer diperiksa; tiap pembacaan diuji terhadap proses sendiri (induk, waktu mulai, nama, memori), gagal dengan `LayoutError`.
- `services/agent/resource_usage.py` dan `routers/resources.py`: `GET /api/resources?view=works|pc`; 503 `process_list_unavailable`.
- Jalur lokal ke Electron: satu metode baca `processes` pada RPC loopback bertoken yang sudah ada (`browser-tab-agent`), ditarik hanya saat diminta. Tanpa kanal baru dan tanpa perulangan. Isinya PID dan waktu mulai jendela, tab browser, dan terminal. Bila tidak bisa ditanya, cadangan `WORKS_PARENT_PID` dan `desktop: false`. Jelaskan ini di badan PR.
- Model lokal (Ollama, LM Studio) ikut total tampilan Works, tetapi di This PC dihitung aplikasi lain. Dua tab satu PID renderer menjadi satu baris. Hanya mesin Claude yang dipetakan ke chat.

## Verifikasi sejauh ini (lokal)

- `unittest` satu per satu: `test_resources` 16, `test_route_inventory` 3, `test_docs_sync` 4, `test_repo_hygiene` 10, `test_browser_tab` 19; semua OK.
- `node --test` browser-tab-agent, browser-tab, terminal-pty, local-apps, code-run, browser-tab-agent-mode: 125/125; `node --check src/main.mjs` lolos.
- `test_background_processes_api`: perintah keluar 0 di latar, baris hasilnya belum dibaca.
- Belum dijalankan: suite penuh (CI), aplikasi Electron nyata, semua pengukuran di bawah.

## Sisa pekerjaan

1. §8 butir 1: waktu baca rata-rata `process_table.read()` dan `resource_usage.snapshot()` (sekitar 100 kali) di Python backend, `WORKS_DATA_DIR` ke folder sementara.
2. §8 butir 2: bukti PID Claude CLI. Dari kode: `session.client._transport._process.pid`. Buktikan dengan skrip sekali jalan: `cli_engine.claude.SdkClient` `connect()` saja (tanpa query), bandingkan PID dengan `process_table.read()` (nama `claude.exe`, induk = skrip), lalu `disconnect`. `WORKS_DATA_DIR` dan `CLAUDE_CONFIG_DIR` sementara. `cli_engine` hanya dibaca.
3. §8 butir 3, sudah dijawab dari kode, tinggal ditulis: PTY terminal dibunuh saat tab ditutup atau dormant (`reap()` di `apps/ui/src/lib/terminal/session.ts`) dan saat jendela dimuat ulang atau ditutup (`destroyOwner` di `terminal-pty.mjs`). Tidak ada jalur pengguna yang sengaja meninggalkan terminal tanpa tab, kecuali PTY kartu "Run code" (hidup di kartu chat). Jadi "Not in use" kebanyakan berisi proses latar.
4. Cocokkan This PC dengan `Get-Process`/`Get-Counter` sekali jalan, lalu tulis jawaban §8 dan angka di dokumen rencana.
5. Commit, push, PR ke `main`, kawal sampai `ci-ok` hijau pada SHA terakhir. Jangan merge. Kirim `worker_done`.

## Temuan di luar cakupan (belum diperbaiki)

`apps/ui/src/components/code-run-card.tsx`: bila kartu dilepas saat `bridge.runStart` masih berjalan, teardown berjalan dengan `ptyRef` kosong, sehingga PTY yang lahir sesudahnya tidak dibunuh sampai jendela dimuat ulang atau ditutup. Laporkan di PR; jangan diperbaiki di sub-fase ini.
