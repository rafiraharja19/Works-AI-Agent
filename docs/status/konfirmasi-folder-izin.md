# Konfirmasi Windows saat menambah folder izin

Branch `konfirmasi-folder-izin`. Keputusan pemilik 24 Desember 2026: folder izin dan folder kerja baru hanya bisa ditambah sesudah dikonfirmasi lewat dialog Windows.

## Butir 1: peta jalan yang menambah atau melebarkan akses folder

| # | Jalan | Tempat | Konfirmasi |
|---|---|---|---|
| 1 | Tambah folder izin, atau naikkan `read` ke `readwrite` | `POST /api/permissions/folders` (`routers/admin.py`, `store/audit.add_folder`) | Perlu. Turun ke `read`, atau subfolder dari folder yang sudah diizinkan dengan akses cukup: tidak |
| 2 | Folder kerja percakapan (dihitung baca-tulis) | `PUT /api/conversations/{id}/work-folder` | Perlu, kecuali di dalam folder izin `readwrite` |
| 3 | Pindah worktree | `POST /api/conversations/{id}/git/worktree` | Sama dengan 2 |
| 4 | Folder kerja bawaan (folder izin `readwrite` pertama) | `store/chat_data.get_work_folder` | Tidak |
| 5 | Cabut folder | `DELETE /api/permissions/folders` | Tidak |
| 6 | Team, Bot, template, import markdown/Orca, kickoff | `bot_policy._narrow_folders` memangkas ke folder global | Tidak (subset) |
| 7 | Instruksi proyek | `instruction_folders` | Tidak (hanya folder yang sudah diizinkan) |
| 8 | Onboarding, import agen/MCP/skill, tool agen, kanal chat | Tidak ada penulisan `allowed_folders` atau `work_folder` | - |
| 9 | Web Remote | `remote_access.ALLOWED` tidak meneruskan rute folder, folder kerja, atau amplop | - |
| 10 | Pulihkan cadangan atau database rusak | `store/maintenance`, `store/bundle`, `store/recovery` mengganti DB | **Terbuka**: folder yang sudah dicabut bisa hidup lagi |
| 11 | Amplop jadwal | `PUT .../envelope` + `POST .../envelope/approve`, `job_envelope.validate` menerima folder apa pun yang tidak terlindungi | **Terbuka**: folder di luar izin, hanya dari UI desktop |
| 12 | Kartu akses luar folder (sekali, atau per percakapan; aktif bawaan) | `tools_local.run_approval`, `permissions.grant_once/grant_session`; juga `move_files` | **Terbuka**: bisa dijawab dari UI, Web Remote (`can_approve`), dan Telegram |

Catatan: jalan 12 bisa dipakai skrip UI (kirim pesan, lalu jawab kartunya sendiri). Hal serupa berlaku untuk kartu shell, mode Auto/Full access, dan tab terminal; dialog folder tidak menutup jalan-jalan itu.

## Status
- Butir 1 selesai. Butir 2-5 menunggu jawaban koordinator atas jalan 10, 11, 12.
