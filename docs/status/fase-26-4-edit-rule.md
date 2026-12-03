# Fase 26.4 UI Always allow / Edit rule
- Status: menunggu pemilik
- Diperbarui: 2026-12-03 21:50 WIB (sesi b7404e82, Sonnet 5.5)
- Branch / worktree: claude/festive-blackwell-c4f167 di D:\VSCode\Works-AI-Agent\.claude\worktrees\festive-blackwell-c4f167
- Langkah terakhir selesai: implementasi, uji, 48 screenshot, baris A11; di-commit dan di-push
- Langkah berikutnya: merge origin/main (#859, hanya aturan sesi/hook) ke cabang, buka PR ke main, bind PR, baca CI; sesi berhenti karena sudah 2 kali compact
- Menunggu: keputusan main chat (siapa membuka PR), lalu persetujuan screenshot oleh pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md baris 26.4
- Bahan: docs/design/mockup-fase-25-34.html tab A1; docs/design/screenshots/fase-26-4/
- Aturan khusus alur: jangan merge tanpa izin pemilik; ubah components/question-card seminimal mungkin (26.5 paralel)

## Catatan
- Verifikasi terakhir: Electron `cd apps/desktop && node test/26-4-edit-rule-interaksi.mjs` 97/97 (butuh `npm run build -w @works/ui`); Vitest components/question-card + lib + chat-diff-card 509/509, routes 57/57; typecheck bersih; lint 0 galat. Suite penuh diserahkan ke CI.
- Batas uji: jalur sukses simpan di Electron memakai SSE palsu; POST aturan nyata dari UI tidak diuji ujung ke ujung (backend dicakup tes 26.2). Pratinjau dan galat pola memakai backend nyata.
- Untuk ditinjau pemilik: kartu yang boleh dibuatkan aturan menyembunyikan "Allow for this chat"; baris "Rule saved" hilang saat muat ulang.
- Temuan lama, tidak diperbaiki: `apps/ui/src/lib/approval-rule.ts`, `*` meloloskan `( ){ }`.
- docs/PLAN.md tidak dibaca ulang dan tidak diubah di sesi ini.
