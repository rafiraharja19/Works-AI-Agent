# 31e.11b3 — menu ingatan di halaman Bot dan Team

- Status: kode selesai, menunggu CI dan persetujuan pemilik atas screenshot. Jangan merge sebelum itu.
- Diperbarui: 2026-12-30
- Branch/worktree: `fase-31e-11b3-bot-team` di `D:\Works-AI-Agent\fase-34-19c-simpan`
- Bahan: `docs/design/rencana-agent-context.md` (31e.11b3), `docs/design/mockup-agent-context.html` (`#v=bot`, `#v=team`), `docs/status/fase-31e-11b1-rute.md`

## Hasil

- `apps/ui/src/components/settings/line-rows.tsx` dipakai halaman Bot (Pin/Unpin, Edit, Forget) dan Team (Pin/Unpin, Edit, Delete). Backend tidak diubah.
- Catatan Team kini satu baris per catatan (bukan textarea); daftar terlipat ke 5 baris terakhir.
- Baris yang sudah berubah di tempat lain: pesan, muat ulang, tidak menimpa. Teks yang sedang diedit pindah ke kotak tambah bila barisnya hilang.
- `confirm-dialog.tsx`: Cancel mengembalikan fokus ke tombol pembuka menu (dulu ke item menu yang sudah hilang). Berlaku juga untuk halaman Memory.

## Bukti

- Vitest terfokus, typecheck, lint, build: lihat isi PR.
- Electron: `cd apps/desktop && node test/31e-11b3-bot-team-interaksi.mjs ../../docs/design/screenshots/31e-11b3-bot-team` (hasil di `hasil.json`).
- Screenshot terang dan gelap, lebar 1280 dan 720: `docs/design/screenshots/31e-11b3-bot-team/`.
