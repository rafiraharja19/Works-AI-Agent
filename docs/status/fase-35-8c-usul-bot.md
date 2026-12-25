# Status 35.8c: Bot mengusulkan Bot baru 🔒

2026-12-25: revisi pemilik selesai, PR #1151 terbuka, menunggu `ci-ok` dan persetujuan pemilik. JANGAN merge.

## Selesai

- Backend, kartu chat, teks "Never Full access" dihapus.
- Batas usulan harian dihapus atas keputusan pemilik 2026-12-25 (kode, API, kartu, deskripsi tool, tes, dokumen). Tanpa batas pengganti.
- `NewBotCard` dirancang ulang (K3): tinggi 283 → 245 px (instruksi pendek, 1280), 401 → 270 px (panjang, tertutup), sesudah dijawab 46 px.
- Bukti: `docs/design/screenshots/35-8c-usul-bot/` (`comparison-old-new.png`, `hasil.json` 58/58).

## Catatan worktree

`node_modules` di root adalah junction ke `D:\Works-AI-Agent\fase-34-19b-tampilan-asli\node_modules`. Jangan menulis ke dalamnya.

## Untuk pemilik

- Tombol "Edit first" (mockup layar 6) tidak dibuat, supaya yang dibuat persis yang tampil.
- Giliran bertaint lemah (lampiran, hasil alat) masih bisa mengusulkan; tetap perlu klik pemilik.
