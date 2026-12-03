# Fase 26.0 Filter kanal Recents muat di sidebar
- Status: menunggu pemilik
- Diperbarui: 2026-12-03 WIB (sesi worktree hopeful-stonebraker, Sonnet)
- Branch / worktree: claude/fase-26-0-filter-kanal-sidebar-0db508 di D:\VSCode\Works-AI-Agent\.claude\worktrees\hopeful-stonebraker-98850d
- Langkah terakhir selesai: perbaikan, vitest, uji Electron terang+gelap, PR #853 ke main
- Langkah berikutnya: merge setelah izin pemilik dan ci-ok hijau
- Menunggu: keputusan pemilik (merge)
- Rencana disetujui: brief irisan 26.0 (PLAN diperbarui terpisah di PR #852)
- Bahan: docs/status/uji-26-0/ (tangkapan layar)
- Aturan khusus alur: jangan sentuh docs/PLAN.md dan docs/design/rencana-fase-25-34.md

## Catatan
- Akar: `SegmentedControl` varian `default` memberi `shrink-0 px-3 text-control`; empat label lebih lebar dari sidebar.
- Perbaikan: varian baru `compact`, hanya dipakai filter kanal. `px-1` dan `gap-0.5` (bukan px-1.5) agar empat kanal muat tanpa terpotong; `mx-1.5` di sidebar dihapus.
- Sidebar lebar tetap 280 px (rail menyembunyikan Recents), jadi tidak ada lebar minimum terpisah. Diuji pada jendela 1280 dan 1024 px.
- Terukur (Electron, data sementara): 4 kanal ukuran antarmuka bawaan: kontrol 255 px, tidak ada geser horizontal, tidak ada label terpotong.
- 5 kanal (Email) dan 4 kanal pada Interface text size Large: tetap muat, tetapi label dipotong ("Des…", "What…"); nama lengkap ada di tooltip. Bila pemilik ingin tampilan lain untuk kasus ini, itu keputusan visual baru.
