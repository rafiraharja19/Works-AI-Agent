# Rencana 26.2: aturan dari kartu izin (backend)

Sumber: baris 26.2 di [rencana-fase-25-34.md](rencana-fase-25-34.md), mockup `mockup-fase-25-34.html` tab A1. Irisan 🔒: tinjauan keamanan pemilik sebelum merge.

## Rancangan

- `POST /api/approvals/{id}/rule` (`pattern`, `scope` = `folder` / `everywhere`): validasi semua, simpan aturan allow, lalu setujui kartu lewat jalur resume yang ada (`ask-user-response`, jawaban `approve`, balasan SSE). Bila klaim kartu gagal, aturan dihapus lagi.
- `GET` pada kartu yang sama: saran pola dan pratinjau "Matches" untuk UI 26.4.
- Pola dari kartu berbentuk glob; server mengubahnya menjadi regex berjangkar. `*` tidak boleh melewati pemisah shell (`; | & \n`, redirect, backtick, `$(`).
- Ditolak: `*` saja, kosong, tool di luar `run_shell` / `file` / `mcp_call`, panggilan browser, tulis Google, `move_files` ke luar folder, argumen ber-`secrets`, hard block dan perintah merusak, kartu kedaluwarsa, `args_sha` tidak cocok, pola yang tidak cocok dengan target kartu itu sendiri.
- Rute tidak dimasukkan ke `remote_access.ALLOWED`, jadi semua perangkat remote ditolak sampai `can_approve` ada (27.1).
- Agent tidak mendapat tool baru.

## Tinjauan keamanan diff (securitymaxxing:diff, 2026-12-03)

Diperbaiki sebelum PR (dengan test): pola `. *`, `env -S *`, `mshta`/`rundll32`/`regsvr32`/`runas`/`conhost`/`wmic`/`forfiles`/`schtasks`/`sajb`/`ii *`, `pow"er"shell *`, `powershell.exe. *`, `python -X dev *`, `node -r x *`, `uv run *`/`npm exec *`/`bun x *`.

Sisa risiko, diterima kecuali pemilik minta lain:

- `*` pada program yang bisa menjalankan program lain lewat argumen (`git *`, `find . *`, `npm run test *`) tetap diizinkan; daftar peluncur tidak bisa lengkap. Hanya hard block dan aturan deny yang diperiksa ulang pada perintah berikutnya, perintah merusak tidak.
- "This folder" membatasi folder kerja shell, bukan path di dalam argumen.
- Aturan bisa dibuat dari kartu giliran tercemar; tetap diabaikan selama giliran tercemar, berlaku sesudahnya.
- `npm test*` (tanpa spasi) juga cocok `npm test:unit`.
- Allow rule lama kini tidak berlaku untuk perintah shell di atas 2000 karakter (sebelumnya hanya awal perintah yang diperiksa).
- Temuan lama di UI (tidak disentuh): `apps/ui/src/lib/approval-rule.ts` membiarkan `*` melewati `( ) { }`, yang dievaluasi PowerShell.

## Keputusan pemilik: penyimpanan cakupan "This folder" (opsi A, 2026-12-03)

Migrasi `0080` menambah `approval_rules.folder TEXT NOT NULL DEFAULT ''`. Aturan lama (`''`) berlaku di mana saja. "This folder" berlaku untuk shell dan tool berkas; `mcp_call` tidak punya folder, jadi hanya `everywhere`.

Temuan: `approval_rules` (migrasi 0021) tidak punya kolom folder, dan target `run_shell` hanya teks perintah, bukan folder kerja. Mockup menuntut "run commands matching `npm test*` in `D:\Code\invoices`". Dengan skema sekarang, itu tidak bisa disimpan.

| Opsi | Isi | Akibat |
|---|---|---|
| A (rekomendasi) | Migrasi `0080`: `approval_rules.folder TEXT NOT NULL DEFAULT ''`. Aturan berfolder hanya cocok bila folder kerja atau path target (dinormalisasi, symlink dan `..` diselesaikan) berada di dalamnya. | Aturan lama tidak berubah. Pane yang ada menampilkan pola tanpa folder, jadi folder ditulis juga di `note`. |
| B | Tanpa migrasi: `folder` hanya untuk tool berkas (regex awalan path). `run_shell` dan `mcp_call` hanya `everywhere`. | Mockup A1 tidak bisa dipenuhi untuk perintah shell. |

Menyisipkan folder ke dalam regex `pattern` ditolak: target shell tidak memuat folder, dan mengubah target akan mengubah arti aturan deny yang sudah ada.
