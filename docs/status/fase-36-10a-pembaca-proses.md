# 36.10a Resource manager, pembaca proses (backend saja)

- Status: menunggu pemilik
- Diperbarui: 2026-12-25 (worker Orca, Sonnet 5.6, sesi 2)
- Branch / worktree: `fase-36-10a-pembaca` di `D:\Works-AI-Agent\fase-36-10a-pembaca`
- Langkah terakhir selesai: kode, tes, merge `origin/main` (PR #1136), pengukuran §8, PR dibuka
- Langkah berikutnya: `ci-ok` hijau, lalu merge atas persetujuan pemilik
- Menunggu: persetujuan merge; keputusan sumber total CPU This PC (rencana §8.4)
- Rencana disetujui: [rencana-resource-manager.md](../design/rencana-resource-manager.md), jawaban di §8

## Sudah ada

- `services/agent/process_table.py`: `NtQuerySystemInformation` lewat ctypes; batas buffer diperiksa; tiap pembacaan diuji terhadap proses sendiri, gagal dengan `LayoutError`.
- `services/agent/resource_usage.py` dan `routers/resources.py`: `GET /api/resources?view=works|pc`; 503 `process_list_unavailable`.
- Satu metode baca `processes` pada RPC loopback bertoken yang sudah ada (`browser-tab-agent`), ditarik hanya saat diminta. Bila tidak bisa ditanya, cadangan `WORKS_PARENT_PID` dan `desktop: false`.
- Ollama/LM Studio ikut total tampilan Works, tetapi di This PC dihitung aplikasi lain. Hanya mesin Claude yang dipetakan ke chat.

## Belum dilakukan

- Aplikasi Electron nyata belum dijalankan; biaya RPC desktop belum terukur. Suite penuh diserahkan ke CI.
- Total CPU This PC terbaca 11–18 poin di bawah `GetSystemTimes` (rencana §8.4).

## Temuan di luar cakupan (belum diperbaiki)

`apps/ui/src/components/code-run-card.tsx`: bila kartu dilepas saat `bridge.runStart` masih berjalan, teardown berjalan dengan `ptyRef` kosong, sehingga PTY yang lahir sesudahnya tidak dibunuh sampai jendela dimuat ulang atau ditutup. Langkah ulang ada di badan PR.
