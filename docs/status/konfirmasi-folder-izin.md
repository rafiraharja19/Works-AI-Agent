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

## Status (sesi 6, 25 Desember 2026): temuan audit ditutup

PR https://github.com/rafiraharja19/Works-AI-Agent/pull/1124, jangan digabung oleh worker. Kontrak dan batas: `docs/security-model.md` §23.

- F1 + dialog tahan tipu: semua jalur luar tampil, maksimal 10, teks maksimal 30 baris; lebih dari itu ditolak.
- F4: amplop bertanda `g:` disaring saat dijalankan; mencabut folder membuangnya dari semua amplop dan memberi tahu pemilik. Batas: folder yang dicabut SEBELUM pembaruan ini masih dipakai jadwal lama.
- F2 (MCP stdio) dan F3 (Run code): tidak ditutup, ditulis di §23 "Batas".
- Kartu Bot yang tidak akan berhasil: dicatat saja (menolak lebih awal perlu menyegarkan kebijakan Bot di tengah giliran).
- Uji Electron `npm run test:konfirmasi-kartu -w @works/desktop` 31/31. Satu dari tiga jalan 30/31: kartu pertama tidak muncul dalam batas tunggu (sebab tidak diketahui).
- Dialog 10 jalur luar (25 baris) diukur 542 px logis. Batas 30 baris diperkirakan sekitar 620 px, tidak diukur.
