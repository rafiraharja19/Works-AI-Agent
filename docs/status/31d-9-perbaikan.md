# 31d.9: perbaikan temuan audit (F3, F1, F2, penolakan ganda)

Serah terima 2026-12-24. Sesi worker berhenti karena batas 2 kali compact.
Cabang `fix-31d-9-temuan-audit`. Audit asal: `D:/Works-AI-Agent/audit-31d-9/docs/status/audit-31d-9.md`.
**PR belum dibuka. JANGAN merge.**

## Selesai (sudah di-push)

| Commit | Isi |
|---|---|
| `1f2a7e33` | F3: langkah workflow sesudah langkah tercemar mulai tercemar |
| `e6a5ba32` | F1+F2 backend: mode yang berlaku untuk chat Bot, `PUT` ditolak 409 `mode_set_on_bot` |
| `fd9cdcac` | F1+F2 UI: Web Remote memakai `effective_work_mode`, pemilih dikunci di chat Bot |
| `668a33b0` | Penolakan Full access tampil satu kali (dua tampilan aktivitas) |

ADR 31d dan `security-model.md` §20 sudah diperbarui untuk F1, F2, F3.

Keputusan koordinator untuk F3: semua langkah sesudah langkah tercemar dalam run yang sama mulai
tercemar, termasuk sesudah persetujuan dan sesudah aplikasi dimulai ulang.

## Verifikasi yang sudah dijalankan

- F3: sebelum perbaikan 3 gagal, sesudah 126 tes lulus.
- F1+F2 backend: sebelum 5 error, sesudah 187 tes lulus (`test_full_access`, `test_channel_full_access`,
  `test_work_mode`, `test_remote_access`, `test_bot_policy`, `test_turn_taint`, `test_auto_continue`,
  `test_workflows`, `test_route_inventory`, `test_docs_sync`, `test_repo_hygiene`).
  `test_run_context` tidak ada di repo.
- UI: tes merah dulu; sesudahnya 32 berkas / 255 tes Vitest lulus, typecheck 0 error, lint 0 error
  (86 peringatan), `npm run build -w @works/ui` lulus.
- Electron (`apps/desktop/test/full-access-31d9-interaksi.mjs`): penolakan tampil satu kali di
  light-1280, dark-1280, light-720 tanpa gulir horizontal; `PUT` mode chat Bot ditolak.

## Sisa pekerjaan

1. Skrip Electron **masih gagal** di dua titik (2 kegagalan pada run terakhir):
   - `/manual di chat Bot menampilkan pesan`: gagal, sebab belum diperiksa. Skrip sekarang menyimpan
     `works-31d9-manual.png` di folder temp sistem sebelum pemeriksaan itu; lihat dulu gambarnya.
     Belum diketahui apakah cacatnya di produk atau di skrip.
   - `pairing.url` `undefined` (baris 174): `POST /api/remote/pairing` tidak mengembalikan `url`.
     Catat status dan isi balasan `PUT /api/remote` serta `POST /api/remote/pairing`.
2. Screenshot Web Remote (terang 1280, dan gelap) ke `docs/design/screenshots/31d-9/`. Belum ada.
3. Buka PR ke `main`, kawal `ci-ok` hijau pada SHA terakhir. Bila konflik, merge `origin/main`
   (tanpa force push).

## Belum diperiksa

- Penolakan saat giliran sungguhan berjalan (streaming) di Electron; hanya Vitest.
- 720x600, suite penuh (diserahkan ke CI), aplikasi terpaket, remote lewat Tailscale.

## Catatan untuk PR

- Langkah yang terputus karena aplikasi dimulai ulang diulang dalam keadaan tercemar, walau belum
  membaca apa pun.
- Telegram `/mode` di chat Bot masih menulis mode tersimpan (di luar cakupan).
- Perangkat remote lihat-saja masih menampilkan lencana Full access di chat bukan Bot (tidak diminta).
- Perubahan perilaku: pemilih mode terkunci di semua chat Bot; dulu pilihan diabaikan diam-diam.
- Lima commit pertama cabang ini berpenulis "unknown"; tidak ditulis ulang.
