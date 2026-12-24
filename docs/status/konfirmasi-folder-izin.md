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

## Sesi 3: serah terima (24 Desember 2026)

Sesi berhenti karena compact pertama terjadi sebelum butir 4 dimulai (aturan tugas). Butir 2 sudah separuh ditulis saat itu diketahui, jadi diselesaikan dulu sampai hijau. PR: https://github.com/rafiraharja19/Works-AI-Agent/pull/1124.

**PR #1124 JANGAN digabung dalam keadaan ini:** backend sudah menolak persetujuan kartu luar folder, tetapi aplikasi belum punya dialognya, jadi kartu itu belum bisa disetujui sama sekali.

| Butir tugas | Keadaan |
|---|---|
| 1 PR | Selesai |
| 2 Backend paket B | Selesai (`c69ed45f`), tes `test_card_confirm.py` 18/18 |
| 3 Dialog desktop dan tombol UI | Belum |
| 4 Teks kanal (Web Remote, Telegram, WhatsApp, email) | Belum |
| 5 Uji Electron dan screenshot | Belum |
| 6 `docs/security-model.md`, badan PR | Belum |

### Kontrak backend yang dipakai butir 3

- `GET /api/permissions/cards/{pending_id}` → `{action, paths, folder, access, subject, scopes}`; 404 = kartu tidak butuh dialog. `paths` untuk `move_files` berbentuk `asal -> tujuan`; `scopes` = `once`, ditambah `session` hanya untuk `outside_access`.
- Bukti: pesan HMAC yang sama dengan folder (`kind`, `access`, `subject`, id, `exp`, `nonce`), dengan `kind` = `card:once` atau `card:session` dan id = id kartu (bukan id percakapan).
- `POST /api/permissions/cards/{pending_id}/confirm` `{scope, proof}`; sesudah 200, UI mengirim jawaban kartu seperti biasa. Tanpa itu jawaban setuju ditolak 403 `desktop_confirmation_required`, kartu tetap menunggu.
- Pertanyaan kartu membawa `desktop_only: true` (juga sesudah dimuat ulang). Tipe di UI belum mengenalnya.

### Rencana butir 3 sampai 6

- **Desktop:** `apps/desktop/src/folder-confirm.mjs` tambah jalan kartu (`prepare` GET, dialog, tanda tangan, POST confirm); daftarkan di `main.mjs` di samping `desktop:grant-folder`, lalu preload. Batal di dialog tidak mengirim jawaban apa pun. Bila jalur banyak: jumlah dan beberapa pertama; kartu sudah memuat semuanya.
- **UI:** `apps/ui/src/lib/api.ts` (tipe jembatan, `isRemoteBrowser`), `components/question-card/question-card.tsx`, `card-utils.ts`, `components/activity/approval-row.tsx`. Tanpa jembatan desktop: tampilkan "Approve this on your computer." dan hanya Deny.
- **Kanal:** `telegram_gateway.py` (sekitar baris 800-820 dan pengiriman kartu), `whatsapp_gateway.py` (sekitar 545-600; 403 sekarang menjadi "Could not process that approval right now."), `email_gateway.py` `APPROVAL_NOTE` (email memang tidak bisa menjawab kartu).

### Temuan dan batas

- Temuan sesi ini, sudah ditutup: folder amplop jadwal tidak diperiksa ulang saat run, sehingga folder yang sudah dicabut tetap terbuka lewat jadwal (`job_envelope.still_allowed`).
- Konfirmasi disimpan di memori: restart backend berarti dialog diulang. Tanpa rahasia bukti dan dengan akses lokal dimatikan (pengembangan/tes), gerbang dilewati, sama seperti folder.
- Belum ada tes khusus delegasi ke Bot (subagen dan amplop jadwal sudah).
- Kartu mesin CLI (PR #1115) yang menyentuh jalur luar folder: pekerjaan lanjutan sesudah PR itu digabung.
- Tampilan dialog Windows asli belum dilihat; periksa sekali dengan tangan sebelum digabung.

Catatan untuk sesi berikutnya: skrip uji Electron manual yang menambah folder atau folder kerja lewat API memakai token renderer (`p5-6`, `p6-1`, `p6-2`, `p11-2i`, `desain-e2`, `o-e2e-shell-output`, `fase-34-15-uji-*`) sekarang akan ditolak bila jalurnya di luar folder izin `readwrite`. Tidak satu pun dijalankan CI dan belum dicoba. Perbaikannya: panggil `window.works.desktop.grantFolder` dengan `WORKS_TEST_FOLDER_CONFIRM=1`.

## Verifikasi sejauh ini

- Backend lewat `run_offline_tests.py -k`: folder_confirm 18, job_envelope 36, route_inventory 3, remote_access 37, docs_sync 4; semua lulus. Suite penuh diserahkan ke CI.
- Unit desktop: 355 tes, 354 lulus, 0 gagal, 1 dilewati (sebelum jenis `worktree` dibuang; sesudahnya `folder-confirm.test.mjs` 11/11).
- Vitest 19 berkas terkait: 186/186. `typecheck` lulus, eslint 0 galat, build UI selesai.
- Uji Electron `konfirmasi-folder-interaksi.mjs`: 22/22.
- Sesi 3, sesudah perubahan backend paket B (`-k`, semua 0 gagal): test_card_confirm 18, folder_confirm 18, approval_policy 26, approval_rule_card 15, full_access 74, remote_access 37, telegram 111, whatsapp 46, job_envelope 36, route_inventory 3, docs_sync 4, resume 75, ask_user 14, pending 39, subagent 112, approval 65, move 2, repo_hygiene 10, email 62, schedul 70. Desktop, Vitest, typecheck, eslint, build tidak dijalankan ulang (tidak ada perubahan di sana).
- Belum dijalankan: Dialog pemulihan database di `main.mjs` hanya diperiksa sintaksnya, tidak punya tes.
- Tidak ada perubahan tampilan UI, jadi tidak ada screenshot.

## Sesi 4: serah terima (25 Desember 2026)

Sesi berhenti karena batas 2 kali compact (aturan tugas). Bagian ini menggantikan tabel "Sesi 3" di atas. PR #1124 **belum boleh digabung**: butir 4 belum hijau, butir 5 belum dikerjakan, dan auditor belum memeriksa.

| Butir tugas sesi 4 | Keadaan |
|---|---|
| 1 Merge `origin/main`, dialog kartu (desktop dan UI) | Selesai (`a2f22bfe`, `fbcfc47a`) |
| 2 Teks kanal, hanya menolak (Telegram, WhatsApp, email, Inbox) | Selesai (`8877c672`). Web Remote memakai UI yang sama (hanya Deny) |
| 3 Tes delegasi ke Bot | Selesai (`9c7178d9`) |
| 4 Uji Electron dan screenshot | **Belum selesai**, lihat di bawah |
| 5 `docs/security-model.md`, badan PR, `ci-ok` | **Belum** |

### Butir 4: keadaan uji Electron

Skrip: `npm run test:konfirmasi-kartu -w @works/desktop` (`apps/desktop/test/konfirmasi-kartu-interaksi.mjs`), dengan `USET_OUT` = folder screenshot. Perlu `apps/ui/dist` terbaru.

- Jalan terakhir 17/18. Semua cek desktop dan dialog Windows asli lulus. Di tahap Web Remote skrip berhenti dengan `timeout CDP Runtime.evaluate` sesudah cek "403 desktop_confirmation_required". Sebabnya belum diperiksa.
- Jalan sebelumnya (25/28) melewati semua cek Web Remote (hanya Deny, teks "Approve this on your computer.", tanpa tombol Allow, tanpa scroll horizontal, Deny diterima, berkas tidak ditulis). Tiga gagal di jalan itu sudah diperbaiki di jalan terakhir.
- Sesudah disetujui, baris kartu berstatus `running` (tanpa penyedia AI). Cek hanya memastikan tidak lagi `pending`; berkas sudah ditulis.
- Tahap "Web Remote" adalah UI tanpa jembatan di balik proxy uji, **bukan** listener remote asli.
- Kalau skrip gagal di tengah, proses Electron bisa tertinggal (satu renderer dihentikan manual di sesi ini).

Gambar di `docs/design/screenshots/konfirmasi-folder-izin/`: `desktop-light-1280.png`, `desktop-dark-1280.png`, `dialog-windows.png` (dialog Windows asli, sudah dilihat: judul, jalur, akses, Cancel dan Allow) dari jalan terakhir; `remote-light-720.png`, `remote-dark-720.png` dari jalan sebelumnya, belum dilihat.

### Sisa pekerjaan

1. Selesaikan butir 4: jalankan ulang skrip sampai hijau, lalu buat satu lembar berlabel bahasa Indonesia (kartu desktop gelap dan terang 1280 px, kartu Web Remote) di `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/kartu-luar-folder.png` (PIL ada di `services/agent/.venv`).
2. `docs/security-model.md`: tulis batas, yaitu tidak melindungi kartu shell, mode Auto, Full access, atau tab terminal.
3. Badan PR #1124 dengan tabel diuji dan belum diuji; kawal `ci-ok` hijau pada SHA terakhir. Jangan merge.
4. Verifikasi yang belum diulang sesudah perubahan sesi 4: folder_confirm, remote_access, route_inventory, docs_sync, Vitest `text-sweep`, unit desktop (sesudah perubahan `package.json`).

### Verifikasi sesi 4

- card_confirm 19/19, telegram 112, whatsapp 47, email 63, test_inbox 21/21.
- Unit desktop 360 tes: 359 lulus, 0 gagal, 1 dilewati; sesudahnya `units.test.mjs` 89/0.
- Vitest question-card, approval-row, inbox: 63/63. `typecheck` lulus, eslint exit 0, build UI selesai.

### Belum dipastikan

- Di konteks Bot, grant luar folder buatan tangan (bukan hasil irisan dengan folder global) menghasilkan kartu tanpa `desktop_only`. Dugaan jalur nyata: folder dicabut di tengah giliran. Belum diverifikasi; auditor perlu memeriksanya.
