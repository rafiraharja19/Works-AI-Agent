# L4.7a Tasks segmen + Activity

Branch `fase-14b-l4-7a-tasks-activity` (worktree `claude/fase-14b-l4-7a-tasks-activity-1f03cb`). Acuan: mockup seksi `halaman` (Tasks: 4 segmen, Audit log hanya Developer mode).

## Dikerjakan
- `routes/tasks.tsx`: segmen Scheduled, Reminders, Workflows, Activity, Notifications; **Audit log hanya bila Developer mode** (`useDeveloperMode`); `?tab=audit` tanpa Developer mode jatuh ke Scheduled. Segmen **Notifications tetap** (keputusan pemilik: pemindahannya ke Settings › Notifications = sub-fase terpisah).
- `components/tasks/activity-tab.tsx`: API Activity sudah memuat `subagent_run` dan `agent_run` (backend tak diubah); item sudah dibentuk dari status/reason/source + `summary`. Baris `agent_run` mendapat tombol **Review changes** (teks yang sudah dipakai di Settings › Coding agents) yang membuka dialog berisi diff worktree (`agentRunsApi.diff` + `ChatDiffView`).
- Tes: `activity-tab.test.tsx` (+1: run subagen + agent coding + dialog diff), `routes/tabs-toolbar.test.tsx` (4 segmen; Audit log hanya Developer mode).
- Electron: `apps/desktop/test/l4-7a-tasks-activity-interaksi.mjs` + `l4-7a-tasks-activity-seed.py` (seed `--demo` + run agent coding dengan repo git sementara).

## Hasil
- vitest UI penuh 1544/1544 (197 berkas); `tsc` bersih; `npm run lint` 0 galat (39 peringatan lama); `design-tokens` + `motion` hijau.
- Electron nyata 1280x800, terang + gelap: 10/10 (Activity memuat subagen + agent coding, 5 segmen, dialog diff, Esc menutup, Developer mode menambah Audit log). PNG: `activity-*.png`, `dialog-*.png`.

## Keputusan pemilik (PR 588)
- Notifications tetap di Tasks (5 segmen + Audit log Dev); dialog Review changes disetujui.
- Usulan (tidak dikerjakan di sini): Activity sesuai mockup, yaitu kotak Search, chip kategori berhitungan (All/Chats/Jobs/Subagents/Coding agents), "Open in Inbox"; dan pemindahan Notifications ke Settings.
