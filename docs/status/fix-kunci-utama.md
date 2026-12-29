# 🔒 fix-kunci-utama: kunci utama tidak boleh berganti diam-diam

Status 2026-12-29: **kode selesai dan sudah di-push; review keamanan dan PR belum.**
Sesi berhenti karena batas dua kali compact.

Sumber temuan: `origin/fase-31e-9b-uji:docs/status/fase-31e-9b-penggantian.md`,
bagian "Temuan: master key bisa hilang atau berganti".

## Sudah selesai
| Commit | Isi |
|---|---|
| `ee4b6d100` | Backend: kunci baru hanya saat menyimpan dan hanya bila belum ada rahasia; sidik jari di `app_settings`; `POST /api/secrets/master-key/new`; Web Push dan WhatsApp tidak lagi diam; entri dev `Works/master-key-dev`; runner tes memakai `MemoryBackend`; `docs/security-model.md` |
| `36913dd35` | UI: peringatan di Settings › Models & keys, banner di chat, tes, 8 screenshot |

Tidak ada migrasi database. Aplikasi terpasang tetap memakai `Works/master-key`.
Usulan pengaman data asli **dibatalkan pemilik (2026-12-29)**; jangan ditulis.

## Hasil verifikasi
- Tes dulu: 12 tes `test_master_key.py` gagal semua pada kode lama (6 failure, 6 error).
- Backend terfokus, semua hijau: master_key 12, secret_store 21, push_web 19, whatsapp 47,
  vault 12, db_recovery 10, tools_secret 18, key_pool 46.
- Tes terkait: dua gagal (`test_supervisor_recover_21_6_4`, `test_route_inventory`),
  diperbaiki, lalu hijau. docs_sync 4/4, repo_hygiene 10/10.
- UI: Vitest 47/47 (empat berkas), typecheck bersih, lint 0 error 98 warning, build sukses.
  Tes UI baru **tidak** dijalankan merah sebelum komponennya ada.
- Electron (data sementara, entri dev saja): banner dan peringatan muncul; tanpa overflow di
  1280x800, 720x800, 720x600; entri tidak dibuat sebelum konfirmasi; permintaan kunci baru
  kedua 409; setelah isi ulang status `ok`; 0 error renderer.
- Screenshot: `docs/design/screenshots/fix-kunci-utama/` (01–04, `-light` dan `-dark`).
  Hanya `02-…-light` dan `01-…-dark` yang sudah dilihat mata.

## Sisa
1. `securitymaxxing:diff` atas `origin/main...HEAD` (belum dikerjakan sama sekali).
2. PR 🔒 ke `main`: checklist works-design §13, ringkasan screenshot, catatan di bawah.
3. Kawal `ci-ok` hijau pada SHA terakhir. Jangan merge. Jangan ubah `docs/PLAN.md`.
4. Bila main bergerak dan konflik: merge `origin/main`, tanpa force push.

## Catatan untuk PR dan pemilik
- Menurut temuan sumber, kunci Gemini di database asli tidak bisa dibuka dengan kunci saat ini.
  Setelah rilis, pemilik akan melihat peringatan dan harus mengisinya ulang.
- Menjalankan dari source kini memakai entri dev, sehingga data asli tampil dengan peringatan.
  Build `win-unpacked` dihitung terpasang (entri asli).
- Entri dev bukan batas keamanan.
- Saat kunci hilang, menautkan ulang WhatsApp menyisakan berkas sesi tidak terenkripsi di disk
  sampai ada kunci. Reviewer keamanan perlu menilai ini.
