# 11.1d Perbaiki seed gerbang + sweep ulang 5 seksi

- Tanggal: 2026-11-13. Dasar: `origin/main` c3edff7e. Tidak ada perubahan `apps/ui/src`.
- Perubahan: `services/agent/scripts/manual/seed_ui_audit.py` (3 varian approval bentuk nyata: `kind`, `tool`, `target`, `expires_at`, `detail`, `reason`, id opsi `approve`/`approve_session`/`deny`, label Inggris tanpa deskripsi; "[Demo] Berbintang" `pinned=1` langsung di seed), `seed_p8_5.py` (`approve_session`; job "Archive backups" beramplop `write_folders` + shell), `test_seed_ui_audit.py`.
- Cara: `npm run gerbang:mockup` seksi `kartu-inline`, `sidebar-kanal`, `inbox`, `activity-stream`, `sidebar`, `--state all --widths 1280,1488,1712,1920 --themes light,dark`. Mentah di `D:\VSCode\Works-p11-1d-raw` (di luar repo). Sweep penuh memakai seed sebelum koreksi terakhir (`tool: execute_code` dan `reason`); 4 keadaan kartu (`approval`, `approvalLong`, `approvalFile`, `expired`) diulang di 1280/1712 terang+gelap sesudah koreksi. Keadaan lain tidak tersentuh koreksi itu.
- Hasil: `run_offline_tests.py` 5041 tes, 0 gagal, 0 error (8 skip; dijalankan sebelum koreksi `execute_code`/`reason`, yang sesudahnya hanya diuji ulang lewat `test_seed_ui_audit` 8 tes OK). **Galat konsol: 0** (`console.json` kelima seksi `[]`). Gerbang `--list` berjalan.
- PNG berdampingan (works + mockup) di folder ini: kartu approval/approvalLong/approvalFile/expired, sidebar-kanal `all`, inbox `awal`; 1280 dan 1712, terang dan gelap.

## Status beda lama

| Beda | Status | Bukti |
|---|---|---|
| B1 | **gugur** | Header "Run command"/"Run code" + ikon, kotak kode bernomor, "17 lines · Copy"/"1 line", pil "Expires in 59:52", 3 opsi ringkas. `kartu-inline-approval-*`, `approvalLong-*` |
| B2 | **gugur** | Header "Edit file a.txt", diff bernomor "+2 −1 lines · Copy", 3 opsi. `kartu-inline-approvalFile-*` |
| B3 | **tetap (Sedang)** | Seed `pilihan tunggal` memuat 3 opsi + Other + Submit; mockup Confirm = 2 tombol ("Open the PR now?"). Bentuk data seed (pasangan 2 opsi) belum ada; UI `confirmPair` ada. Perlu seed `confirm` terpisah (bukan diperbaiki di 11.1d) |
| B4 | **tetap (Sedang)** | Foto Works kartu saja 768 px; kolom chat + pil + composer tidak ikut (metode gerbang, selector `ask()`) |
| S1 | **gugur** | Starred ("[Demo] Berbintang") dan grup kanal Desktop 26 tampil; filter All/Desktop/WhatsApp/Telegram/Email. `sidebar-kanal-all-*` |
| S2 | **gugur** | Bilah filter tampil, klik tiap kanal mengubah daftar (`sidebar-kanal-{whatsapp,telegram,email,desktop}-*`; `satu-a` memang mockup saja) |
| S3 | **tetap (Sedang)** | Badge Inbox biru solid, tombol tutup sidebar, judul "Works" lebih besar: desain, bukan seed |
| S4 | **tetap (Kecil)** | Titik status: hanya oranye di Works; seed tidak memuat generating/unread |
| I1 | **gugur** | Kartu job: Allow once · Add to job permissions · Deny · Review (job beramplop); izin lain: Allow once · Allow for this chat · Deny · Review. `inbox-awal-*` |
| I2 | **tetap (Sedang)** | 22 kartu keputusan vs 4 di mockup (data seed gabungan, bukan UI); judul Updates/tombol Details beda |
| I3 | **tetap (Sedang)** | Sidebar Works penuh Recents + toolbar; mockup bersih |
| I4 | **tetap (Kecil)** | "Allow once" biru solid di Works, netral di mockup |
| AS2 | **gugur** | Deskripsi `reason` tampil di bawah header ("Image: python:3.12-slim · no network …"); kotak kode bernomor sesuai mockup. `kartu-inline-approval-*` |
| SB1 | **sebagian gugur** | Starred tampil. Tetap Kecil: tombol tutup sidebar + hint "Ctrl K" (desain) |

## Beda baru
- **N1 (Kecil)** `sidebar-kanal`/`sidebar`: label filter kanal terpotong ("Des…", "Wha…", "Tele…") karena sidebar Works 240 px vs ±266 px mockup. Berkas: `apps/ui/src/components/sidebar-recents.tsx`. Bukan seed.
- **N2 (Kecil)** `inbox`: kartu skill hanya "Review and install", mockup juga "Not now"; kartu "Question in:" belum bertombol sama dengan mockup "Chat is waiting" (Open chat).
- **N3 (Kecil, seed)** Judul kartu Works menurut `tool` (`TOOL_TITLES` di `card-utils.ts`: `execute_code` → "Run code"); mockup memakai "Run command" untuk semua kode/shell. Mockup mencampur; bukan bug.

## Catatan seed
- Amplop job memakai folder `docs` repo (`write_folders` menolak folder Temp sebagai terlindungi) dan perintah pendek `npm run build`: pola amplop dibatasi 200 karakter dan jalur worktree panjang.
- Sweep penuh pertama berlangsung dengan seed pra-koreksi untuk `approval` (header "Allow this action?", tanpa deskripsi); hanya karena `tool: run_python` dan `summary` salah nama. Sudah diperbaiki dan diukur ulang.
