# Komparasi 14b.qf Perbaikan cepat kontras dan Esc (PR #210) · 2026-11-04
Commit dipotret: 7542f48 (`origin/fase-14b-audit-gabung` + `origin/main` 441b534) · dibangun: 2026-11-04 20:19 (`npm run build` di `apps/ui`, sesudah `npm ci`) · seed: `seed_ui_audit.py` (data sementara, port debug acak, `Emulation.setFocusEmulationEnabled`, 1280×800) · cabang memuat origin/main ya

Laporan **retroaktif**, hanya baca. PR #210: 7 berkas, +63/−4 (`cn()`/`lib/utils.ts` + tes, `--destructive-text` terang, fokus awal popover Explain, tinggi chip filter kanal, tes token, catatan di `laporan-uji-14b-16-2-5-6.md` §8). qf tidak punya tabel rencana di `rencana-14b.md`; **daftar butir PR** (sumber: laporan uji §8) dipakai sebagai "rencana", masing-masing satu baris. Keadaan yang dinilai adalah `main` sekarang. **Kontras diukur ulang terhadap token yang berlaku di commit ini**, yang memuat token 14b.6 (`9db4d51`, `fcac00e`), penyederhanaan 14b.10e (`a666bb1`), 14b.17a (`dbf86df`), dan 14b.17e (`986b6b2`). Commit 17a/17e di `styles.css` hanya menambah `--switch-on/--switch-off` dan batas fokus kotak centang; pasangan qf (`--primary`, `--primary-foreground`, `--destructive`, `--destructive-text`, `--bg`, `--bg-elev`) tidak diubah sejak qf, dan nilainya dibaca langsung dari DOM Electron (`hasil.json` `tokens`).

Pengukuran: `apps/desktop/test/audit-14b-a.mjs` (skrip audit kelompok A, hanya membaca) → [hasil mentah](../uji-14b/audit-a-hasil.json). Tes vitest yang dijalankan (semua lulus, 143 tes di 13 berkas bersama 10a/S2-7/10a-R/10e): `utils.test`, `design-tokens.test`, dll.

Pembanding mockup: `mockup-14b.html` tidak punya bagian khusus qf (perbaikan kontras dan Esc mengikuti token `apple-design.md`); tidak ada tampilan berdampingan.

Legenda status: ✅ sesuai rencana · ◐ beda atau sebagian · ❌ belum/tidak dikerjakan · ➕ tambahan di luar rencana.

| # | ID / irisan | Rencana atau mockup menjanjikan | Hasil di Works (penjelasan) | Bukti | Status | Koreksi pemilik |
|---|---|---|---|---|---|---|
| 1 | T6-1 | Kontras tombol primer terang naik dari 3,87:1; akar masalah `tailwind-merge` menganggap `text-footnote` kelas warna dan menghapus `text-primary-foreground` | `cn()` memakai `extendTailwindMerge` dengan 7 ukuran huruf kustom + `inline`/`initial` (semua `--text-*` di `styles.css:45-58` tercakup; tidak ada ukuran kustom yang terlewat). Di Electron "Add provider" (`text-footnote`, 12 px) memakai `rgb(255,255,255)` di atas `rgb(0,102,214)` di terang dan gelap; ukuran ulang putih di atas `#0066d6` = **5,42:1** (≥ 4,5) | [terang](../uji-14b/14b-qf/qf-settings-light.png) · [gelap](../uji-14b/14b-qf/qf-settings-dark.png); `lib/utils.test.ts` (2 tes); `hasil.json` `primaryButtons` | ✅ | |
| 2 | T6-1 (tes) | `lib/utils.test.ts`: warna dipertahankan saat ukuran ditambah; ukuran/warna yang bertabrakan tetap digabung | Dua tes ada dan lulus. Tes tidak menyapu seluruh pohon untuk mendeteksi tombol berukuran kecil tanpa warna teks; perlindungan bergantung pada daftar manual ukuran di `utils.ts` | `utils.test.ts` lulus | ✅  **40:** Dipindah ke 14b.19 (tabel komparasi: tes daftar `--text-*` vs 19a pemeriksa token). |
| 3 | T6-2 | `--destructive-text` terang `#bc1b11` → `#ab170e` (5,03:1 di atas pil `destructive/15`) | Token sekarang `#ab170e`. Diukur ulang terhadap token `main` sekarang: terang di atas `--bg` `#fff` **5,58:1**, di atas `--bg-elev` `#f2f2f7` **5,03:1**; gelap `#ff7a72` di atas `#1c1c1e` **6,30:1**, di atas `#2c2c2e` **5,30:1**. Nilai lama `#bc1b11` dihitung ulang: 4,83:1 di `--bg` dan 4,36:1 di `--bg-elev` (angka "4,04" di PR tidak cocok dengan token ini, kemungkinan diukur di atas komposit lain); angka "5,03:1" PR sama dengan hasil ukur ulang di atas `--bg-elev` | perhitungan di skrip (kontras WCAG); `design-tokens.test.ts` | ✅ | |
| 4 | T6-2 (tes) | Pasangan baru di `design-tokens.test.ts` untuk pil destruktif | Ada: `text-destructive-text` di atas `destructive/15` pada `--bg` dan `--bg-elev`, terang dan gelap (4 kasus) | `design-tokens.test.ts` lulus | ✅ | |
| 5 | R5-1 / R5-2 | Fokus awal popover Explain ke kartu, bukan tombol Copy, supaya tooltip tidak terbuka dan Esc pertama menutup popover | `chat-explain-markers.tsx`: `onOpenAutoFocus` memanggil `preventDefault()` lalu `contentRef.current?.focus()` (kartu fokus). Perilaku Esc pertama tidak saya ulang di Electron sesi ini (seed "I9 · Explain tanpa…" ada, tetapi pemicu marker tidak saya bangun); mengandalkan kode, tes komponen `chat-explain-markers.test`, dan laporan PR (diverifikasi di Electron terang dan gelap) | kode; vitest lulus | ◐  **41:** Dikerjakan di R11: skenario Electron Esc popover Explain (seed "I9 · Explain"). Yang dimaksud popover `chat-explain-markers.tsx` (14b.5), bukan `AiExplainPopover` (dihapus di 42). |
| 6 | R5-1 | "Kotak biru" yang dilaporkan ternyata tooltip bergaya `bg-primary`, teksnya aneh karena T6-1 | Tooltip tidak lagi terbuka saat popover dibuka (fokus ke kartu). Dengan T6-1 teks tooltip kini putih di atas biru (baris 1) | kode; baris 1 | ✅ | |
| 7 | S2-1 / T6-6 | Chip filter kanal 21 px → 28 px | `sidebar-recents.tsx:323`: `inline-flex min-h-7 items-center` (28 px). Seed audit tidak punya percakapan multi-kanal, jadi chip filter tidak tampil dan tinggi 28 px tidak dapat diukur di Electron; yang terukur: tombol `min-h-7` lain 28 px | kode; `hasil.json` `chips` | ◐ | |
| 8 | S2-1 | Chip masih membungkus ke beberapa baris (selisih dengan mockup, menunggu keputusan S2-3) | Tidak berubah; keputusan S2-3 (kepadatan sidebar) belum dicatat di laporan ini. Sidebar sudah dirombak 14b.2 sesudah qf; perilaku bungkus tidak saya ukur ulang | kode | ◐ | |
| 9 | Uji PR | `typecheck`, `lint`, vitest, `build`, `test:ui-sweep --tier quick` 0 kegagalan baru | Vitest terarah lulus (143/143). Build ulang sukses (20:19). Sapuan penuh dan typecheck tidak dijalankan ulang di sesi ini | vitest; build | ◐ | |
| 10 | Tidak diperbaiki | S2-7 (daftar riwayat sidebar kosong) dicatat untuk PR lain | Ditutup di PR #213: lihat [S2-7](S2-7.md) | [S2-7](S2-7.md) | ✅ | |
| 11 | Tidak diperbaiki | Pemeriksaan tata letak rail yang kadang gagal pada jendela uji tak terlihat (A-1, dugaan artefak rAF) | Tidak ada perbaikan dan tidak ada catatan lanjutan di `fase-14b.md`; belum dibuktikan artefak atau nyata. Skrip audit sekarang memakai `Emulation.setFocusEmulationEnabled` dan tidak mengulang toggle rail | laporan uji §8 | ❌ | |

## Beda dari rencana (disengaja)
- Tidak ada. (Catatan, bukan penyimpangan: baris 3, angka "5,03:1" PR berlaku di atas `--bg-elev`; di atas `--bg` 5,58:1 dan nilai lama 4,36:1 di `--bg-elev`, bukan 4,04:1.)

## Belum dikerjakan
- Baris 11 (A-1): belum ada keputusan apakah toggle rail berpadding tertunda itu nyata.

## Tambahan di luar rencana
- Tidak ada.

## Temuan terbuka (N14b-n)
- **N14b-40** Tidak ada uji otomatis yang memastikan tidak ada tombol/elemen berukuran font kustom kehilangan warna teksnya (hanya dua tes unit `cn()`). Daftar ukuran di `utils.ts` ditulis tangan; bila `styles.css` menambah ukuran `--text-*`, bug T6-1 bisa kembali tanpa tes merah. Usul: tes yang membaca `--text-*` dari `styles.css` dan membandingkannya dengan daftar di `utils.ts`.
- **N14b-41** Esc pertama popover Explain tidak punya tes interaksi Electron di repo (hanya kode + verifikasi sekali di PR). Seed memuat percakapan "I9 · Explain tanpa…", jadi skenario bisa ditambahkan ke harness.

### Ringkasan keputusan pemilik 2026-11-04
Sumber: [rencana-revisi-audit-14b.md](../../design/rencana-revisi-audit-14b.md).

- **N14b-40:** Dipindah ke 14b.19 (tabel komparasi: tes daftar `--text-*` vs 19a pemeriksa token).
- **N14b-41:** Dikerjakan di R11: skenario Electron Esc popover Explain (seed "I9 · Explain"). Yang dimaksud popover `chat-explain-markers.tsx` (14b.5), bukan `AiExplainPopover` (dihapus di 42).

## Tidak teruji dan alasannya
- **Esc pertama popover Explain (baris 5) di Electron:** tidak membangun pemicu marker di skrip audit; bukti kode dan tes komponen saja.
- **Tinggi chip filter kanal (baris 7):** seed tidak memuat percakapan multi-kanal.
- **Sapuan UI penuh dan `typecheck`/`lint` (baris 9):** tidak dijalankan ulang; hanya vitest terarah dan build.
- **Backend:** PR tidak menyentuh backend; suite dijalankan bersama (lihat laporan 10a).
