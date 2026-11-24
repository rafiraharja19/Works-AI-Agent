# Orca penyempurnaan: dokumen repo + profil 8 bot
- Status: menunggu pemilik
- Diperbarui: 2026-11-24 (sesi worktree, Sonnet 5.5)
- Branch / worktree: claude/chore-orca-penyempurnaan-902884 di D:\VSCode\Works-AI-Agent\.claude\worktrees\chore-orca-penyempurnaan-902884
- Langkah terakhir selesai: bagian C (SOUL/MEMORY 8 bot dipangkas, di luar git) dan bagian B (workflow, profil, CLAUDE/AGENTS/GEMINI) di PR ini
- Langkah berikutnya: pemilik menjalankan checklist A1-A9, lalu merge PR (izin pemilik); tutup PR #742; bagian D setelah merge
- Menunggu: pemilik (checklist A, penutupan PR #742, izin merge, bagian D)
- Rencana disetujui: docs/design/rencana-orca-penyempurnaan.md
- Bahan: docs/design/audit-orca-live-2026-11-24.md

## Catatan
- Pemilik 2026-11-24: PR #742 dan rencana slimming digabung ke sini; worktree ikut Orca (`D:\Works-AI-Agent\<slug>`); toggle izin koordinator OFF; pangkas profil ringan sekitar 30%.
- Hasil C: 16 berkas bot di `%USERPROFILE%\.orca\bots\*` turun dari 3.593 ke 2.716 kata (-24%, bukan -30%: baseline sudah ringkas dan semua NEVER, isolasi DB, gerbang uji, Electron maks 3, dan baris `lanjut` dipertahankan). SOUL 111-173 kata. Baris MEMORY tidak ada yang dihapus; teks diganti di tempat. Salinan ada di `docs/design/orca-bot-profiles.md` §3.
- Sintaks bot-ke-bot diverifikasi: `orca orchestration send --to orca_session_id:<chat id> --type handoff --subject ... --body-file ...` (bukan `--to <orca_session_id>` polos). Pre-stage tanpa `HANDOFF.md`.
- Klaim "uji Electron tanpa mencuri fokus" dihapus dari UI MEMORY dan diganti catatan `input.background=false`. Rujukan skill hantu diganti "bila terpasang; bila tidak, checklist manual".
- Checklist pemilik (bukan tugas sesi ini): A1-A9 (rencana bagian A), tutup PR #742 dengan komentar "digantikan oleh PR ini" (cabang `chore-orca-slimming-skill-policy` ditandai `digantikan`, tidak dihapus), D (hapus worktree via Works Ops dengan 4 syarat, termasuk `audit-bot-workflow-settings-985ba2` dan `chore-orca-bot-audit-24d8e1`).
- Setelah merge: `git -C D:/VSCode/Works-AI-Agent pull --ff-only`. Uji `lanjut` di New Chat Works Orchestrator (backup).
- A6 diubah (keputusan pemilik): skill `supabase*` tidak bisa dilepas per skill (Orca menautkan per folder); diganti larangan di MEMORY 8 bot.
