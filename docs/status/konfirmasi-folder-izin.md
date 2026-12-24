# Konfirmasi Windows saat menambah folder izin

Branch `konfirmasi-folder-izin`. Keputusan pemilik 24 Desember 2026: folder izin dan folder kerja baru hanya bisa ditambah sesudah dikonfirmasi lewat dialog Windows.

## Butir 1: peta jalan yang menambah atau melebarkan akses folder

| # | Jalan | Tempat | Konfirmasi |
|---|---|---|---|
| 1 | Tambah folder izin, atau naikkan `read` ke `readwrite` | `POST /api/permissions/folders` (`routers/admin.py`, `store/audit.add_folder`) | Perlu untuk baris baru (juga subfolder dari induk yang diizinkan) dan naik akses. Turun ke `read`: tidak |
| 2 | Folder kerja percakapan (dihitung baca-tulis) | `PUT /api/conversations/{id}/work-folder` | Perlu, kecuali di dalam folder izin `readwrite` |
| 3 | Pindah worktree | `POST /api/conversations/{id}/git/worktree` | Sama dengan 2 |
| 4 | Folder kerja bawaan (folder izin `readwrite` pertama) | `store/chat_data.get_work_folder` | Tidak |
| 5 | Cabut folder | `DELETE /api/permissions/folders` | Tidak |
| 6 | Team, Bot, template, import markdown/Orca, kickoff | `bot_policy._narrow_folders` memangkas ke folder global | Tidak (subset) |
| 7 | Instruksi proyek | `instruction_folders` | Tidak (hanya folder yang sudah diizinkan) |
| 8 | Onboarding, import agen/MCP/skill, tool agen, kanal chat | Tidak ada penulisan `allowed_folders` atau `work_folder` | - |
| 9 | Web Remote | `remote_access.ALLOWED` tidak meneruskan rute folder, folder kerja, atau amplop | - |
| 10 | Pulihkan cadangan atau database rusak | `store/maintenance`, `store/bundle`, `store/recovery` mengganti DB | Ditutup (`2e10cf2a`): yang tidak sedang diizinkan tidak diaktifkan |
| 11 | Amplop jadwal | `PUT .../envelope` + `POST .../envelope/approve`, `job_envelope.validate` menerima folder apa pun yang tidak terlindungi | Ditutup (`f315093d`): folder baru atau diperlebar harus di dalam folder izin |
| 12 | Kartu akses luar folder (sekali, atau per percakapan; aktif bawaan) | `tools_local.run_approval`, `permissions.grant_once/grant_session`; juga `move_files` | **Terbuka**: paket B, lihat bawah |

Catatan: jalan 12 bisa dipakai skrip UI (kirim pesan, lalu jawab kartunya sendiri). Hal serupa berlaku untuk kartu shell, mode Auto/Full access, dan tab terminal; dialog folder tidak menutup jalan-jalan itu.

## Status (sesi 2 selesai: Electron dan UI)

| Butir | Keadaan |
|---|---|
| 1 peta jalan | Selesai (`4b44fc69`) |
| 2 bukti konfirmasi | Selesai: backend `aa50ce3a`, Electron `9078f4d9` |
| 3 backend menolak tanpa bukti | Selesai (`aa50ce3a`), ditambah paket A (`2e10cf2a`, `f315093d`) |
| 4 UI | Selesai (`5756b141`) |
| Uji Electron, dialog dipalsukan | Selesai (`cb8b7938`): `npm run test:konfirmasi-folder -w @works/desktop` |
| 5 dokumen | `docs/security-model.md` §23 dan berkas ini |

`origin/main` sudah digabung (`136992ec`).

## Sisa pekerjaan

1. **Paket B (keputusan pemilik 24 Desember 2026, commit terpisah).** Kartu akses berkas di luar folder izin hanya bisa disetujui lewat dialog Windows di komputer.
   - Bukti sekali pakai yang sama, terikat pada id kartu, jalur akhir, jenis akses, dan lingkup (sekali atau per percakapan); backend menolak persetujuan tanpa bukti.
   - Kartu tetap tampil di semua kanal dengan keterangan singkat bahwa persetujuan hanya bisa di komputer; menolak bisa dari mana saja. Web Remote, Telegram, WhatsApp, dan email hanya bisa menolak.
   - Kartu jenis lain tidak berubah. Kartu mesin CLI (PR #1115) yang menyentuh jalur di luar folder: pekerjaan lanjutan sesudah PR itu digabung.
   - Aturan izinkan, Auto, dan Full access tidak boleh menjadi jalan memutar.
   - Titik awal: `tools_local.run_approval`, `permissions.grant_once/grant_session`, `channels.py answer_approval`, `telegram_gateway.py` sekitar baris 817.
2. PR, CI, dan audit terpisah. Tampilan dialog Windows asli belum dilihat; periksa sekali dengan tangan sebelum digabung.

Catatan untuk sesi berikutnya: skrip uji Electron manual yang menambah folder atau folder kerja lewat API memakai token renderer (`p5-6`, `p6-1`, `p6-2`, `p11-2i`, `desain-e2`, `o-e2e-shell-output`, `fase-34-15-uji-*`) sekarang akan ditolak bila jalurnya di luar folder izin `readwrite`. Tidak satu pun dijalankan CI dan belum dicoba. Perbaikannya: panggil `window.works.desktop.grantFolder` dengan `WORKS_TEST_FOLDER_CONFIRM=1`.

## Verifikasi sejauh ini

- Backend lewat `run_offline_tests.py -k`: folder_confirm 18, job_envelope 36, route_inventory 3, remote_access 37, docs_sync 4; semua lulus. Suite penuh diserahkan ke CI.
- Unit desktop: 355 tes, 354 lulus, 0 gagal, 1 dilewati (sebelum jenis `worktree` dibuang; sesudahnya `folder-confirm.test.mjs` 11/11).
- Vitest 19 berkas terkait: 186/186. `typecheck` lulus, eslint 0 galat, build UI selesai.
- Uji Electron `konfirmasi-folder-interaksi.mjs`: 22/22.
- Belum dijalankan: CI (belum ada PR). Dialog pemulihan database di `main.mjs` hanya diperiksa sintaksnya, tidak punya tes.
- Tidak ada perubahan tampilan UI, jadi tidak ada screenshot.
