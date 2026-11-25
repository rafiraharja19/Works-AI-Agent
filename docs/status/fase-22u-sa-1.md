# Fase 22.U-sa-1: Subagents ringkas, kerangka dan daftar
- Status: selesai
- Diperbarui: 2026-11-19 (sesi 22u-sa-1, Sonnet)
- Branch / worktree: claude/fase-22u-sa-1-d91de2 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22u-sa-1-d91de2
- Langkah terakhir selesai: kode, vitest, typecheck, eslint; keputusan pemilik A (kontras) diterapkan; Electron 720/1280/1920 terang+gelap 0 gagal (teks baris mati >= 5,15:1); bukti + §11 + audit §7 + mockup diperbarui; PR #712 merge ke main (2026-11-19)
- Langkah berikutnya: PR, tunggu ci-ok, berhenti (merge oleh main chat)
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris 22.U-sa-1); audit docs/design/audit-subagents-ringkas.md §6-§7; mockup docs/design/mockup-subagents-ringkas.html
- Aturan khusus alur: hanya `subagents-section.tsx`, `subagents-settings-card.tsx`, `settings-index.ts`, tesnya; opasitas profil mati tetap 70% (keputusan pemilik); kontras < 4,5:1 = BERHENTI dan tanya; `checkbox.tsx` milik U-checkbox, jangan disentuh

## Catatan
- Kalimat penjelas tunggal sudah ada di header pane (`blurb`, `routes/settings.tsx`); komponen tidak menambah kalimat kedua. Kalimat izin pindah ke baris sakelar segmen Settings (sesuai mockup).
- Pilihan segmen disimpan di `sessionStorage` (`works.subagents-segment`).
- Tautan Inbox "Suggested profile" (`section=subagents`) mendarat di segmen yang diingat; belum dipaksa ke Profiles (butuh `tab`/param di Inbox, di luar irisan).
- **Kontras baris mati (diputuskan pemilik 2026-11-19: opsi A, 70% hanya avatar, nama, sakelar; teks abu penuh; sesudah ukur 5,15 terang / 5,27 gelap):** temuan awal: nama profil lulus (8,52 terang / 7,64 gelap), tetapi teks abu "model · jumlah tool" pada opasitas 70% hanya 2,85:1 (terang) dan 3,37:1 (gelap), di bawah 4,5:1. `test:ui-sweep --tier kontras` melewati elemen beropasitas < 1, jadi alat itu tidak melihat baris mati; diukur dengan skrip sendiri (`docs/status/komparasi/bukti/22-sa/kontras-baris-mati.txt`). Opasitas 70% tidak diubah.
- Hasil ukur lain (1280): tinggi isi 2 profil bawaan 182 px (target 3 profil <= 260); 7 profil 426 px; 7 profil + 3 usulan 630 px. Researcher belum dipecah, jadi hanya 2 profil bawaan dan "Researcher" masih bertanda risky.
- **Temuan alat (untuk irisan lain):** `test:ui-sweep --tier kontras` melewati elemen beropasitas di bawah 1 (`contrastFindings`: `opacity < 0.999` dihitung "skipped"), jadi semua teks redup (baris mati, aksi disabled) tidak pernah dinilai; ukur dengan `window.__sweep.effective`.
- 7 profil di bukti = 2 bawaan + 5 seed; Researcher belum dipecah (irisan lain).
