# Fase 22U irisan U-tasks: Tasks
- Status: selesai
- Diperbarui: 2026-11-19 (sesi u-tasks)
- Branch / worktree: fase-22-u-tasks-tab-tasks / .claude/worktrees/fase-22u-tasks-b12de4
- Langkah terakhir selesai: kode + vitest + uji Electron (terang/gelap, 720/1280/1920) + bukti; PR #695 merge ke main (2026-11-19)
- Langkah berikutnya: tunggu ci-ok hijau, lalu berhenti; merge hanya dengan izin pemilik
- Rencana: docs/design/rencana-fase-22.md (22U, baris U-tasks); keputusan di apple-design.md §11 baris 2026-11-19 (U-tasks)

## Catatan
- Bug centang Notify: akar = `Checkbox` (`components/ui/checkbox.tsx`) memakai input `sr-only` (absolute) tanpa leluhur `relative`; fokus saat klik menggulir akar aplikasi `div.h-dvh.overflow-hidden` (scrollTop 466/1267 sebelum, 0 sesudah). Perbaikan dalam irisan: pembungkus `relative` di `routes/tasks.tsx`. **Sisa untuk sesi lintas halaman:** tambah `relative` pada `<label>` di `components/ui/checkbox.tsx` (berkas bersama, di luar irisan) agar semua layar aman. Lihat apakah layar lain dengan Checkbox terkena bug yang sama.
- Tes regresi: `routes/tabs-toolbar.test.tsx` ("keeps sr-only checkboxes inside a positioned box…").
- Judul Activity: backend (`run_status.py`) mengirim judul Inggris dan ringkasan "Approve <tool>: <target>"; klien memetakan id tool ke nama ramah. Judul lain (mis. "Process: label") tidak diubah; bila pemilik ingin judul lain, backend di luar irisan.
- Skrip uji Electron (CDP) tersimpan di `docs/status/komparasi/bukti/22u-tasks/skrip/` (harness + skenario; folder data sementara, bukan %APPDATA%).
- Vitest: `src/components/tasks` + `routes/tabs-toolbar` hijau (46 tes), `primary-buttons`/`design-tokens` hijau. Typecheck bersih, eslint bersih.

## Keputusan pemilik 2026-11-19: akar bug Checkbox diperbaiki di irisan susulan
- Akar: `components/ui/checkbox.tsx` merender `<input type="checkbox" class="peer sr-only">` (`position:absolute`) di dalam `<label>` tanpa `relative`. Tanpa leluhur berposisi, acuannya akar aplikasi `div.h-dvh.overflow-hidden`; fokus saat klik menggulir akar itu (scrollTop 466 dari 1267), layar tergeser.
- Perbaikan sumber (`relative` pada `<label>` di `checkbox.tsx`) dikerjakan irisan susulan setelah GU2 merge; irisan itu juga mencabut pembungkus `relative` di `routes/tasks.tsx`. PR 695 tetap memakai tambalan itu sekarang.
- Pemakai `Checkbox` lain yang mungkin terkena bug sama (grep impor, tanpa tes): `components/tasks/reminders-tab.tsx`, `components/tasks/jobs-tab.tsx`, `components/tasks/job-permissions.tsx`, `components/settings/whatsapp-card.tsx`, `components/settings/subagents-section.tsx`, `components/settings/learning-card.tsx`, `components/chat-export-dialog.tsx`. Tiga yang pertama berada di Tasks (tertutup tambalan); empat sisanya belum.
