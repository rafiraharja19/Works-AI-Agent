# Routing model Orca (2026-11-25): sinkron dokumen repo
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-25 (sesi chore-orca-routing-model, Sonnet 5.5)
- Branch / worktree: claude/chore-orca-routing-model-d2cd64 di D:\VSCode\Works-AI-Agent\.claude\worktrees\chore-orca-routing-model-d2cd64
- Langkah terakhir selesai: orca-workflow.md §2 dan orca-bot-profiles.md §2/§3 disinkronkan dengan berkas bot live; PR dibuka
- Langkah berikutnya: merge PR oleh pemilik (dokumen saja, CI ci-ok bisa skipped), lalu git -C D:/VSCode/Works-AI-Agent pull --ff-only
- Menunggu: izin merge pemilik
- Rencana disetujui: docs/design/rencana-orca-routing-model.md
- Bahan: berkas live C:\Users\user\.orca\bots\<bot>\ (SOUL.md, MEMORY.md; hanya dibaca)
- Aturan khusus alur: PR dokumen saja; berkas bot live menang untuk teks profil; berhenti di PR, merge hanya izin pemilik

## Catatan
Keputusan pemilik 2026-11-25: routing provider/model/effort + fallback per bot dan worker, jawab dalam Bahasa Indonesia, Works Ops Full access dengan pengaman di profil. Berkas bot live sudah diperbarui main chat.
