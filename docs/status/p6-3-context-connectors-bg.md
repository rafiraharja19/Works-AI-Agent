# 14b 6.3 Context, Connectors, Background
- Status: selesai (sebelumnya: menunggu pemilik (PR dibuka, belum di-merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-09 (sesi p6-3-context-connectors-bg, claude-haiku-5-5)
- Branch / worktree: claude/fase-14b-p6-3-context-connectors-bg-1f9a1a di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-14b-p6-3-context-connectors-bg-1f9a1a
- Langkah terakhir selesai: gaya kartu Context, Connectors, Background; uji typecheck, lint, vitest, Electron 28/28
- Langkah berikutnya: pemilik meninjau PR; merge hanya dengan izin
- Menunggu: keputusan pemilik (lihat Catatan)
- Rencana disetujui: docs/design/rencana-perbaikan-pasca-audit-14b.md §6.3
- Bahan: docs/status/uji-14b/p6-3/ (screenshot Works light/dark 1280/1712; screenshot mockup `sidebar-expanded`)
- Aturan khusus alur: hanya gaya; kartu Files, Sources, Environment, Changes tidak diubah

## Catatan
- Context: bar 56×4 radius 2 di header (`rounded-xs`, `h-1`, `w-14`); warna lewat `FILL` yang ada (ok/warn/high). Dalam Electron hanya level ok yang teruji (seed: 0%); warn/high belum dilihat di layar.
- Connectors: titik 6px per baris. Label status (Connected, Not connected, dst.) dipertahankan di samping nama: warna saja tidak cukup.
- Background: durasi `tabular-nums` (9m, 45s, 1h 5m) dari `created_at`, diperbarui tiap detik selama ada tugas berjalan; tombol Stop 16px dengan kotak 6px (`UnstyledButton`, tanpa `Button`); "N finished" menghitung tugas selesai, tugas non-selesai tetap berbaris. Label "Moved turn" dipertahankan.
- Keputusan yang diambil sendiri: ringkasan "N finished" dihitung dari hasil query (maks 30 tugas), baris tugas tampil maks 5 non-selesai.
- Gerbang `sidebar`: sisi Works belum punya langkah di gerbang-mockup (hanya `mockup saja`); perbandingan dilakukan manual lewat screenshot.
