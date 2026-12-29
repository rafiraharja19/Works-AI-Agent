# 31e.11b2: menu ⋯ di halaman Memory
- Status: menunggu CI dan review
- Diperbarui: 2026-12-29 (sesi ec14f14c, Sonnet)
- Branch / worktree: fase-31e-11b2-memory di D:\Works-AI-Agent\fase-34-19c-simpan
- Langkah terakhir selesai: baris ingatan umum dengan menu ⋯, Vitest, uji Electron, screenshot.
- Langkah berikutnya: PR ke `main`, `ci-ok` hijau, review. Jangan merge tanpa pemilik.
- Menunggu: review koordinator dan pemilik
- Bahan: `docs/design/mockup-agent-context.html` bagian Memory, `docs/design/screenshots/31e-11b2-memory/`

## Yang dibuat (backend tidak diubah)

- Tiap baris: teks, Pinned, In profile, asal, Until atau Ended, dan menu ⋯ (Pin atau Unpin, Edit, Until, History (n), Delete).
- Edit membuka halaman detail yang sudah ada; `id` tetap, jadi semat ikut.
- Delete (baris dan halaman detail) menyebut bahwa semua versi ikut terhapus dan meminta konfirmasi.
- Jenis, tanggal, dan jumlah pakai tidak lagi tampil di daftar (sesuai mockup); masih ada di halaman detail.
- Baris Bot dan Team tidak dipindah ke halaman ini (31e.11b3).

## Batas yang diketahui

- `GET /api/memories/search` tidak membawa field pemilik; hasil cari digabung dengan daftar menurut `id`.

## Verifikasi lokal

- Vitest `memory.test.tsx` merah dulu (8 gagal), lalu `memory.test.tsx` dan `components/knowledge`: 47 lulus.
- `typecheck`, ESLint pada berkas yang diubah, dan `build` UI: bersih.
- Electron `apps/desktop/test/31e-11b2-memory-interaksi.mjs` dengan data sementara: 24/24.
- `?section=suggested` dan navigasi Edit hanya diuji di Vitest, bukan Electron.
