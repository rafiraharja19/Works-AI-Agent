# L4.7a Tasks segmen + Activity

Branch `fase-14b-l4-7a-tasks-activity` (worktree `claude/fase-14b-l4-7a-tasks-activity-1f03cb`). Acuan: mockup seksi `halaman` (Tasks: 4 segmen, Audit log hanya Developer mode).

## Dikerjakan
- `routes/tasks.tsx`: segmen Scheduled, Reminders, Workflows, Activity; **Audit log hanya bila Developer mode** (`useDeveloperMode`); `?tab=audit` tanpa Developer mode jatuh ke Scheduled. Segmen **Notifications dihapus** (mockup: digabung ke Settings; komponen `NotificationsTab` di `log-tabs.tsx` kini tak dirujuk, penggabungannya ke Settings bukan bagian L4.7a).
- `components/tasks/activity-tab.tsx`: API Activity sudah memuat `subagent_run` dan `agent_run` (backend tak diubah); item sudah dibentuk dari status/reason/source + `summary`. Baris `agent_run` mendapat tombol **Review changes** (teks yang sudah dipakai di Settings › Coding agents) yang membuka dialog berisi diff worktree (`agentRunsApi.diff` + `ChatDiffView`).
- Tes: `activity-tab.test.tsx` (+1: run subagen + agent coding + dialog diff), `routes/tabs-toolbar.test.tsx` (4 segmen; Audit log hanya Developer mode).
- Electron: `apps/desktop/test/l4-7a-tasks-activity-interaksi.mjs` + `l4-7a-tasks-activity-seed.py` (seed `--demo` + run agent coding dengan repo git sementara).

## Hasil
- vitest UI penuh 1544/1544 (197 berkas); `tsc` bersih; `npm run lint` 0 galat (39 peringatan lama); `design-tokens` + `motion` hijau.
- Electron nyata 1280x800, terang + gelap: 10/10 (Activity memuat subagen + agent coding, 4 segmen, dialog diff, Esc menutup, Developer mode menambah Audit log). PNG: `activity-*.png`, `dialog-*.png`.

## Di luar brief / perlu keputusan pemilik (jangan dianggap selesai)
- Tombol "Review changes" + dialog (judul = judul item, hitungan "1 file changed", diff) tidak ada di mockup; wording diambil dari yang sudah ada.
- Mockup Activity lain dari kode: kotak Search, chip kategori berhitungan (All/Chats/Jobs/Subagents/Coding agents), baris "Open in Inbox" untuk item menunggu. Kode saat ini: chip All/Waiting/Running/Failed + Mark read. Tidak diubah (di luar L4.7a); usul sub-fase tersendiri.
- Notifications hilang dari Tasks sebelum pane Settings › Notifications memuat daftar updatenya (mockup baris "Updates · merged from Tasks › Notifications").
