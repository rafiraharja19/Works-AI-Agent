# Fase 22U irisan U-checkbox: akar bug fokus-gulir Checkbox
- Status: selesai
- Diperbarui: 2026-11-19 (sesi u-checkbox)
- Branch / worktree: claude/fase-22u-checkbox-739609 / .claude/worktrees/fase-22u-checkbox-739609
- Langkah terakhir selesai: perbaikan, tes regresi, vitest per folder, uji Electron + bukti; PR #708 merge ke main (2026-11-19)
- Langkah berikutnya: tunggu ci-ok hijau, lalu berhenti; merge oleh main chat
- Bahan: docs/status/fase-22u-tasks.md (bug + tambalan), docs/status/fase-22u.md (Catatan)

## Hasil
- `components/ui/checkbox.tsx`: `<label>` kini `relative` (acuan input `sr-only` absolute). `components/kit.tsx` hanya re-export; tidak diubah.
- Tambalan di `routes/tasks.tsx` (pembungkus `relative`) dan tes lamanya di `routes/tabs-toolbar.test.tsx` dicabut.
- Tes regresi: `components/ui/controls.test.tsx` (label `relative`; fokus tidak menggulir akar `overflow-hidden`). Catatan: jsdom tidak menghitung posisi absolute, jadi tes kedua lemah; bukti nyata ada di uji Electron.
- Vitest (maxWorkers=2): `src/components/ui`, `routes/tabs-toolbar`, `components/tasks`, `components/settings`, `chat-export` = 58 berkas / 469 tes hijau. `tsc --noEmit` bersih.
- Pemakai Checkbox (grep): tasks (jobs, reminders, job-permissions), settings (learning-card, whatsapp-card, subagents-section), chat-export-dialog, dropdown-menu/tool-list/attach-menu/chat-code-block (hasil grep nama lain, tidak diubah). Tak ada pemakai yang diubah; `subagents-section.tsx` tidak disentuh (tercakup tes settings).

## Uji Electron (apps/desktop/test/22u-checkbox-interaksi.mjs)
- Electron nyata, data seed sementara, klik mouse CDP, terang+gelap, 720/1280/1920: 48/48 OK, 0 gagal.
- Klik Notify di Tasks (4 kotak), "No daily limit" (Settings Personal), "I understand the risk" (Settings Remote, WhatsApp): `div.h-dvh` scrollTop tetap 0 di semua kombinasi. Satu-satunya scroll lain: nav Settings (`overflow-x-auto`, scrollIntoView lokal), bukan akar.
- Batas uji: probe header/badge Inbox/placeholder di skrip kasar (hanya posisi atas header/sidebar; teks badge dan placeholder kosong di halaman Inbox, jadi tidak membuktikan apa-apa soal keduanya). Dialog Export chat tidak diuji Electron (kotak "Use chapters" nonaktif tanpa chapter di seed).
- Bukti: `docs/status/komparasi/bukti/22u-checkbox/` (tangkapan layar + hasil.txt).
