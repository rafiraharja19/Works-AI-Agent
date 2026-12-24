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

## Status (serah terima, compact pertama terjadi sebelum butir 4)

| Butir | Keadaan |
|---|---|
| 1 peta jalan | Selesai (`4b44fc69`) |
| 2 bukti konfirmasi | Sisi backend selesai (`aa50ce3a`). Sisi Electron BELUM |
| 3 backend menolak tanpa bukti | Selesai (`aa50ce3a`), ditambah paket A (`2e10cf2a`, `f315093d`) |
| 4 UI | BELUM (hanya daftar folder yang dilewati saat pulihan) |
| 5 dokumen | `docs/security-model.md` §23 dan berkas ini; perbarui sesudah butir 2 dan 4 |

**Jangan gabung cabang ini dulu:** aplikasi belum mengirim bukti, jadi menambah folder dari UI ditolak `folder_confirmation_required`.

## Sisa pekerjaan

1. **Electron (butir 2), tes dulu.**
   - `apps/desktop/src/backend.mjs`: buat rahasia di `BackendProcess` (pola `generateToken`), `backendEnv` mengisi `WORKS_FOLDER_CONFIRM_SECRET` dan tetap membuang `WORKS_DISABLE_LOCAL_ACCESS`. Uji: jalan pintas tidak aktif di aplikasi terpasang.
   - Berkas baru `apps/desktop/src/folder-confirm.mjs` (sudah dirujuk docstring `folder_gate.py`): IPC `desktop:grant-folder` `{kind, path, access, conversationId}`. Urutan: `assertTrusted`; `POST /api/permissions/folders/prepare` -> `{path, subject, needs_confirmation}`; bila perlu, `dialog.showMessageBox` (`["Cancel","Allow"]`, `defaultId` 0, `cancelId` 0, tampilkan `path` dan akses, satu dialog pada satu waktu); batal -> `POST .../declined`; izinkan -> tanda tangani, lalu **proses utama sendiri** memanggil `POST /api/permissions/folders` atau `PUT .../work-folder`. Bukti tidak boleh sampai ke renderer.
   - Format: `mac = HMAC_SHA256(rahasia, [kind, access, subject, conversationId || "", exp, nonce].join("\n"))` heksadesimal; `proof = {nonce, exp, mac}`; `exp` detik Unix, +60.
   - Preload dan tipe jembatan di `apps/ui/src/lib/api.ts`.
2. **UI (butir 4):** `components/settings/access-section.tsx` (`foldersApi.add`), `components/inspector/environment-card.tsx` dan `git-row.tsx` (PUT work-folder, git/worktree) memakai jembatan itu. Batal tidak menampilkan galat. Tanpa jembatan, tampilkan pesan backend.
3. **Uji Electron singkat** dengan dialog dipalsukan.
4. **Paket B (keputusan pemilik 24 Desember 2026, commit terpisah).** Kartu akses berkas di luar folder izin hanya bisa disetujui lewat dialog Windows di komputer.
   - Bukti sekali pakai yang sama, terikat pada id kartu, jalur akhir, jenis akses, dan lingkup (sekali atau per percakapan); backend menolak persetujuan tanpa bukti.
   - Kartu tetap tampil di semua kanal dengan keterangan singkat bahwa persetujuan hanya bisa di komputer; menolak bisa dari mana saja. Web Remote, Telegram, WhatsApp, dan email hanya bisa menolak.
   - Kartu jenis lain tidak berubah. Kartu mesin CLI (PR #1115) yang menyentuh jalur di luar folder: pekerjaan lanjutan sesudah PR itu digabung.
   - Aturan izinkan, Auto, dan Full access tidak boleh menjadi jalan memutar.
   - Titik awal: `tools_local.run_approval`, `permissions.grant_once/grant_session`, `channels.py answer_approval`, `telegram_gateway.py` sekitar baris 817.
5. PR, CI, dan audit terpisah.

## Verifikasi sejauh ini

- Backend (unittest terfokus, data sementara): 411 tes di modul terkait, 410 lulus. Satu gagal (`test_legacy_fallback`) karena dijalankan tanpa runner offline; lewat `run_offline_tests.py -k test_legacy_fallback` 13/13 lulus. Sesudah perubahan dokumen: 67 tes (docs_sync, folder_confirm, job_envelope, repo_hygiene) lulus. Suite penuh belum dijalankan.
- Unit desktop: 344 tes, 343 lulus, 0 gagal.
- Vitest `data-section.test.tsx` 2/2; `typecheck` dan eslint berkas yang diubah lulus.
- Belum dijalankan: build UI, Electron, CI.
- Dialog pemulihan database di `main.mjs` hanya diperiksa sintaksnya, tidak punya tes.
