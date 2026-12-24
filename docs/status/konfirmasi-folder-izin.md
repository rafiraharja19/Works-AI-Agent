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
| 12 | Kartu akses luar folder (sekali, atau per percakapan; aktif bawaan) | `tools_local.run_approval`, `permissions.grant_once/grant_session`; juga `move_files` | Ditutup (paket B): setuju hanya lewat dialog Windows |

Catatan: jalan yang sama seperti jalan 12 sebelum ditutup masih berlaku untuk kartu shell, mode Auto/Full access, dan tab terminal; dialog folder tidak menutup jalan-jalan itu.

## Status (sesi 5, 25 Desember 2026)

Kode, uji Electron, dan dokumen selesai. PR https://github.com/rafiraharja19/Works-AI-Agent/pull/1124 menunggu auditor terpisah; jangan digabung sebelum itu. Kontrak dan batas: `docs/security-model.md` §23.

- Uji Electron `npm run test:konfirmasi-kartu -w @works/desktop`: 29/29, tiga jalan berturut (`USET_OUT` = folder gambar; perlu `apps/ui/dist` terbaru).
- `timeout CDP Runtime.evaluate` di tahap Web Remote (sesi 4) tidak terulang. **Sebabnya tidak diketahui**: skrip atau aplikasi belum bisa dibuktikan. Pesan galatnya kini menyebut ekspresi yang macet.
- Teramati, mungkin terkait tetapi belum terbukti: sesudah `taskkill /F`, proses Electron uji bisa tersisa sebagai proses mati yang belum dilepas Windows (1 thread, `taskkill` menjawab "no running instance", memori masih terpakai).
- Gambar: `docs/design/screenshots/konfirmasi-folder-izin/`. Web Remote di sana adalah UI tanpa jembatan lewat proxy uji, bukan listener remote asli.
- Belum diverifikasi, untuk auditor: butir Bot di akhir §23.
- Lanjutan: kartu mesin CLI (PR #1115) yang menyentuh jalur luar folder. Skrip Electron manual lama yang menambah folder lewat token renderer (`p5-6`, `p6-1`, `p6-2`, `p11-2i`, `desain-e2`, `o-e2e-shell-output`, `fase-34-15-uji-*`) kini ditolak untuk jalur di luar folder `readwrite`; perbaikannya `window.works.desktop.grantFolder` dengan `WORKS_TEST_FOLDER_CONFIRM=1`.
