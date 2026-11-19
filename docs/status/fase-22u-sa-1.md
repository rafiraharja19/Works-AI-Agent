# Fase 22.U-sa-1: Subagents ringkas, kerangka dan daftar
- Status: menunggu pemilik
- Diperbarui: 2026-11-19 (sesi 22u-sa-1, Sonnet)
- Branch / worktree: claude/fase-22u-sa-1-d91de2 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22u-sa-1-d91de2
- Langkah terakhir selesai: kode + vitest (components/settings, lib, controls-gate, settings-panes: 757 tes, 0 gagal setelah `subagent-icon-picker.test.tsx` disesuaikan), typecheck dan eslint 0 error; Electron dijalankan (slot dilepas); kontras baris mati DIUKUR dan GAGAL (lihat Catatan)
- Langkah berikutnya: vitest `components/settings` (maxWorkers=2), typecheck + lint, ukur kontras baris mati (`test:ui-sweep --tier kontras`), uji Electron 720/1280/1920 terang+gelap, PR
- Menunggu: keputusan pemilik soal kontras teks abu baris mati (di bawah)
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris 22.U-sa-1); audit docs/design/audit-subagents-ringkas.md §6-§7; mockup docs/design/mockup-subagents-ringkas.html
- Aturan khusus alur: hanya `subagents-section.tsx`, `subagents-settings-card.tsx`, `settings-index.ts`, tesnya; opasitas profil mati tetap 70% (keputusan pemilik); kontras < 4,5:1 = BERHENTI dan tanya; `checkbox.tsx` milik U-checkbox, jangan disentuh

## Catatan
- Kalimat penjelas tunggal sudah ada di header pane (`blurb`, `routes/settings.tsx`); komponen tidak menambah kalimat kedua. Kalimat izin pindah ke baris sakelar segmen Settings (sesuai mockup).
- Pilihan segmen disimpan di `sessionStorage` (`works.subagents-segment`).
- Tautan Inbox "Suggested profile" (`section=subagents`) mendarat di segmen yang diingat; belum dipaksa ke Profiles (butuh `tab`/param di Inbox, di luar irisan).
- **Kontras baris mati (BERHENTI, tanya pemilik):** nama profil lulus (8,52 terang / 7,64 gelap), tetapi teks abu "model · jumlah tool" pada opasitas 70% hanya 2,85:1 (terang) dan 3,37:1 (gelap), di bawah 4,5:1. `test:ui-sweep --tier kontras` melewati elemen beropasitas < 1, jadi alat itu tidak melihat baris mati; diukur dengan skrip sendiri (`docs/status/komparasi/bukti/22-sa/kontras-baris-mati.txt`). Opasitas 70% tidak diubah.
- Hasil ukur lain (1280): tinggi isi 2 profil bawaan 182 px (target 3 profil <= 260); 7 profil 426 px; 7 profil + 3 usulan 630 px. Researcher belum dipecah, jadi hanya 2 profil bawaan dan "Researcher" masih bertanda risky.
