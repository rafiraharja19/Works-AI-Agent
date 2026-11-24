# Fase 22.U-sa-2: Subagents ringkas, form dasar + Advanced
- Status: selesai
- Diperbarui: 2026-11-19 (sesi peaceful-heisenberg, Sonnet)
- Branch / worktree: claude/peaceful-heisenberg-710b61 di D:\VSCode\Works-AI-Agent\.claude\worktrees\peaceful-heisenberg-710b61
- Langkah terakhir selesai: kode, vitest (34), typecheck, eslint, Electron 720/1280/1920 terang+gelap 0 gagal, §11; PR #713 merge ke main (2026-11-19)
- Langkah berikutnya: PR ke main, tunggu ci-ok, berhenti (merge oleh main chat)
- Menunggu: tidak ada
- Rencana disetujui: docs/design/rencana-fase-22.md (22U, baris 22.U-sa-2); audit docs/design/audit-subagents-ringkas.md §6-§7; mockup docs/design/mockup-subagents-ringkas.html
- Aturan khusus alur: hanya `subagents-section.tsx` dan tesnya, plus skrip/bukti Electron dan §11

## Catatan
- `ProfileForm` diurut ulang: Name, Description, Instruction, Model, Tools (+ peringatan), tombol Advanced, lalu ID (profil baru/usulan), Icon (bukan usulan), Skills, Time limit, Steps, Result length. Teks: "Works picks a model for helpers", "helper".
- ID profil baru = slug dari nama (maks. 32) sampai pemilik mengetik di kolom ID. Advanced membuka sendiri bila ID atau angka tak sah (alasan tombol mati terlihat).
- Researcher sudah terpecah (PR 709): Web researcher dan Local researcher tampil tanpa tanda/peringatan; tanda risky hanya pada profil buatan (Inbox triage di seed).
- Kontras baris mati (diukur Electron, `window.__sweep.effective`): nama 8,52 / abu 5,15 terang; 5,27 gelap. Tetap >= 4,5:1.
- Bukti: `docs/status/komparasi/bukti/22-sa/` (`form-dasar-*`, `form-advanced-*`, `form-web-researcher-*`, `risky-*`, `sa2-profil-baru-*`, `profil-baru-advanced-*`, `usulan-form-*`, `hasil-sa2.json`). Skrip: `apps/desktop/test/22-sa-2-interaksi.mjs` (memakai seed `22-sa-1-seed.py`).
- Tidak ada keputusan visual baru yang perlu pemilik.
