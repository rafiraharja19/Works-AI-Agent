# 22U U-inbox
- Status: berjalan
- Diperbarui: 2026-11-19 (sesi u-inbox, Sonnet)
- Branch / worktree: claude/fase-22u-inbox-653162 di D:\VSCode\Works-AI-Agent\.claude\worktreesase-22u-inbox-653162
- Langkah terakhir selesai: kode I-01, I-02, I-03, I-05, I-06, K-07 + vitest Inbox (25 lulus) + tes kontras Done; typecheck dan lint bersih; commit dan push
- Langkah berikutnya: PR, ci-ok hijau; uji Electron (slot penuh; tangkapan di docs/status/komparasi/bukti/22u-inbox/)
- Menunggu: slot Electron
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris U-inbox)
- Aturan khusus alur: hanya berkas Inbox; tanpa perubahan backend

## Catatan
- I-05 frontend-only: `lib/inbox-question.ts` membaca `/api/conversations/{id}/pending-question`; hanya pertanyaan satu-pilihan.
- I-06: `grantSentence` memakai `grant.adds` dan `decision.target`.
