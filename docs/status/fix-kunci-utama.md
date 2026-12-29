# 🔒 fix-kunci-utama: kunci utama tidak boleh berganti diam-diam

Status 2026-12-29: **kode dan review keamanan selesai; PR dibuka. Jangan merge.**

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

## Review keamanan (sesi 2)
Vonis: aman di-merge dengan catatan. Tidak ada temuan yang menghalangi.
Diperbaiki (tes merah dulu):
- Sidik jari tidak pernah tercatat bila masih ada rahasia lama yang tidak terbaca, sehingga pergantian kunci berikutnya tidak dikenali.
- Galat Credential Manager dilaporkan "kunci hilang" (menawarkan kunci baru); kini "unreadable".
- Peringatan menyuruh mengisi ulang rahasia Google/Telegram "di halaman ini"; kini menyebut halaman yang benar.

Diperiksa, tidak ada masalah: hanya jalur simpan yang membuat kunci; rute kunci baru butuh token sesi, tidak ada di `ALLOWED`
remote, dan token tidak diberikan ke proses anak; sidik jari adalah SHA-256 terpotong dari kunci acak 256-bit;
pengenalan aplikasi terpasang cocok dengan tata letak `extraResources`.

Jalur pembaruan dari 1.13.1: startup penuh (lifespan) atas data buatan dan backend tiruan. Ciphertext dan kunci tidak
berubah, 21 item ditandai, rahasia baru terbaca, permintaan kunci baru 409.

Catatan (tidak diperbaiki):
- Saat kunci hilang, sesi WhatsApp tetap polos di disk sampai ada kunci. Dinilai rendah: pembaca berkas pada akun yang sama juga bisa membaca Credential Manager.
- Entri Credential Manager yang rusak tidak punya jalan pulih lewat UI (tidak pernah ditimpa).
- Menjalankan dari source pada data asli lalu mengisi ulang rahasia menulis ciphertext kunci dev; aplikasi terpasang akan menandainya tidak terbaca.

## Catatan untuk PR dan pemilik
- Menurut temuan sumber, kunci Gemini di database asli tidak bisa dibuka dengan kunci saat ini.
  Setelah rilis, pemilik akan melihat peringatan dan harus mengisinya ulang.
- Menjalankan dari source kini memakai entri dev, sehingga data asli tampil dengan peringatan.
  Build `win-unpacked` dihitung terpasang (entri asli).
- Entri dev bukan batas keamanan.
- Saat kunci hilang, menautkan ulang WhatsApp menyisakan berkas sesi tidak terenkripsi di disk
  sampai ada kunci. Reviewer keamanan perlu menilai ini.

## Perbaikan CI (SHA 08b6a4e20 merah)

- `a11y-14-5-b`: tombol konfirmasi "Start new key" (3 kata) menjadi "Create key"; screenshot diambil ulang.
- `test_chat_turn_recording`: proses anak `--dump` kini memakai `MemoryBackend` (sebelumnya menyentuh Credential Manager, di main entri `Works/master-key`); baris `master_key.fingerprint` dikeluarkan dari snapshot, rekaman emas tidak diubah.
