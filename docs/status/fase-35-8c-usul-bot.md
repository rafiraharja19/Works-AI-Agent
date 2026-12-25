# Status 35.8c: Bot mengusulkan Bot baru 🔒

2026-12-25: kartu opsi B diterapkan, PR #1151 terbuka, menunggu `ci-ok` dan persetujuan pemilik. JANGAN merge.

## Selesai

- Backend, kartu chat, teks "Never Full access" dihapus.
- Batas usulan harian dihapus atas keputusan pemilik 2026-12-25 (kode, API, kartu, deskripsi tool, tes, dokumen). Tanpa batas pengganti.
- `NewBotCard` mengikuti opsi **B · Satu baris** pilihan pemilik 2026-12-25 (`docs/design/mockup-kartu-usulan-bot.html`); beda dari anatomi K3 dicatat di `works-design.md` §4.1.
- Di jendela sempit, aturan target sentuh halaman chat membuat tombol dan tautan 40 px (bukan 32 px).
- Bukti: `docs/design/screenshots/35-8c-usul-bot/` (`hasil.json` 97/97).

## Catatan worktree

`node_modules` di root adalah junction ke `D:\Works-AI-Agent\fase-34-19b-tampilan-asli\node_modules`. Jangan menulis ke dalamnya.

## Untuk pemilik

- Tombol "Edit first" (mockup layar 6) tidak dibuat, supaya yang dibuat persis yang tampil.
- Giliran bertaint lemah (lampiran, hasil alat) masih bisa mengusulkan; tetap perlu klik pemilik.
