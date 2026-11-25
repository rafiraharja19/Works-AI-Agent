# Fase 22 sa-ringkas: audit dan mockup Settings › Subagents
- Status: selesai
- Diperbarui: 2026-11-19 (sesi fase-22-sa-ringkas-mockup, Sonnet)
- Branch / worktree: claude/fase-22-sa-ringkas-mockup-a4e6c7 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22-sa-ringkas-mockup-a4e6c7
- Langkah terakhir selesai: audit `docs/design/audit-subagents-ringkas.md`, mockup `docs/design/mockup-subagents-ringkas.html` (19 keadaan, terang+gelap, 720 dan 1280), 76 tangkapan layar di `docs/status/komparasi/bukti/22-sa-mockup/`, usulan irisan 22.U-sa di bagian akhir audit; PR #706 merge ke main (2026-11-19)
- Langkah berikutnya: main chat merge PR 706 (izin pemilik, CI hijau) dan memasukkan irisan 22.U-sa ke `rencana-fase-22.md`
- Menunggu: tidak ada
- Rencana disetujui: keputusan pemilik 2026-11-19 (8 pilihan visual disetujui, butir 5 opasitas 70% beda dari rekomendasi; segmen Profiles/Settings, baris lipat, cari + All/Active, form dasar + Advanced); irisan belum di rencana
- Bahan: [audit](../design/audit-subagents-ringkas.md), [mockup](../design/mockup-subagents-ringkas.html), bukti `docs/status/komparasi/bukti/22-sa-mockup/`
- Aturan khusus alur: hanya dokumen dan mockup; tanpa kode aplikasi; jangan sentuh `mockup-fase-22.html` dan `rencana-fase-22.md`

## Catatan
- Tangkapan layar memakai Chrome headless + CDP (`bukti/22-sa-mockup/ambil.mjs`), bukan Electron: mockup HTML statis, tidak butuh slot Electron.
- Mockup bisa dibuka langsung di peramban; parameter hash `#s=<keadaan>&t=light|dark&w=720|1280` dipakai skrip tangkapan.
- Angka tinggi halaman "sekarang" adalah perkiraan dari tangkapan `bukti/22u-panes-b/` (1280 px) dan kode; angka "baru" diukur dari mockup.
