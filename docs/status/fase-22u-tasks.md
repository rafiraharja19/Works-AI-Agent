# Fase 22U irisan U-tasks: Tasks
- Status: PR dibuka, menunggu ci-ok
- Diperbarui: 2026-11-19 (sesi u-tasks)
- Branch / worktree: fase-22-u-tasks-tab-tasks / .claude/worktrees/fase-22u-tasks-b12de4
- Langkah terakhir selesai: kode + vitest + uji Electron (terang/gelap, 720/1280/1920) + bukti
- Langkah berikutnya: tunggu ci-ok hijau, lalu berhenti; merge hanya dengan izin pemilik
- Rencana: docs/design/rencana-fase-22.md (22U, baris U-tasks); keputusan di apple-design.md §11 baris 2026-11-19 (U-tasks)

## Catatan
- Bug centang Notify: akar = `Checkbox` (`components/ui/checkbox.tsx`) memakai input `sr-only` (absolute) tanpa leluhur `relative`; fokus saat klik menggulir akar aplikasi `div.h-dvh.overflow-hidden` (scrollTop 466/1267 sebelum, 0 sesudah). Perbaikan dalam irisan: pembungkus `relative` di `routes/tasks.tsx`. **Sisa untuk sesi lintas halaman:** tambah `relative` pada `<label>` di `components/ui/checkbox.tsx` (berkas bersama, di luar irisan) agar semua layar aman. Lihat apakah layar lain dengan Checkbox terkena bug yang sama.
- Tes regresi: `routes/tabs-toolbar.test.tsx` ("keeps sr-only checkboxes inside a positioned box…").
- Judul Activity: backend (`run_status.py`) mengirim judul Inggris dan ringkasan "Approve <tool>: <target>"; klien memetakan id tool ke nama ramah. Judul lain (mis. "Process: label") tidak diubah; bila pemilik ingin judul lain, backend di luar irisan.
- Skrip uji Electron (CDP) tersimpan di `docs/status/komparasi/bukti/22u-tasks/skrip/` (harness + skenario; folder data sementara, bukan %APPDATA%).
- Vitest: `src/components/tasks` + `routes/tabs-toolbar` hijau (46 tes), `primary-buttons`/`design-tokens` hijau. Typecheck bersih, eslint bersih.
