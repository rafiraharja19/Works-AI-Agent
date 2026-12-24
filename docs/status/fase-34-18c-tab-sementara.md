# Fase 34.18c: tab sementara dan pembuka berkas

Acuan: `docs/design/rencana-pratinjau-berkas-tab.md` (PB-1 sampai PB-7, §4, baris 34.18c di §5).
Branch `fase-34-18c-tab-sementara`. Sesi 1 dan 2 selesai. Sesi 3 berhenti di batas 2 kali compact: butir 1 selesai, butir 2 sampai 4 belum. PR belum dibuka.

## Sesi 1: yang selesai

| Butir | Commit | Isi |
|---|---|---|
| 1. Model tab | `4dc30d42` | `isPreview` di `lib/workspace/{types,model,persistence,store}.ts`; satu tab sementara per grup; `keepTab` |
| 2. Tampilan tab | `d64b5692` | Nama miring, klik dua kali, menu "Keep open" |
| 3. Pembuka berkas | `0add2723` | `openFileInTab` di `lib/file-preview.ts`; nomor baris memaksa Source, menggulir, menyorot; Browse dan jalur ketikan = tab tetap |
| 4. Kartu Files dan modal | `0d17d848` | Kartu Files membuka tab sementara; modal berkas dan modal diff punya "Open in tab" (tab tetap) |

## Verifikasi

- Vitest `lib/workspace`, `lib/file-preview*`, `components/{file-preview,workspace,inspector}`, modal pratinjau, `text-sweep`, `design-tokens`: 419/419, 34 berkas.
- `npm run typecheck` di `apps/ui`: exit 0.
- ESLint berkas yang diubah: 0 galat, 1 peringatan `react-refresh/only-export-components` di `files-card.tsx`.
- `npm run build` di `apps/ui`: exit 0, dengan peringatan CSS `::highlight(explain-note)` dan ukuran chunk.
- Electron dan screenshot: tidak dijalankan (bagian sesi 3). CI: belum berjalan karena belum ada PR.

## Keputusan yang perlu diketahui

- Permintaan nomor baris tidak disimpan; hilang setelah aplikasi dimuat ulang.
- Audio, video, notebook, dan lingkungan tanpa jembatan berkas desktop tetap memakai modal.
- Kartu Files sekarang membuka isi berkas saat ini, bukan modal diff, untuk berkas yang punya jalur disk. Sejak sesi 2 tab itu langsung membuka tampilan Changes.
- Tab sementara yang digantikan kehilangan judul dan warna kustomnya. Hanya tahan atau sematkan yang melindunginya.
- Jalur Windows dibandingkan tanpa beda huruf besar dan arah garis miring. Jalur relatif dan absolut untuk berkas yang sama masih bisa menghasilkan dua tab.
- Memindahkan tab sementara ke grup yang sudah punya satu akan menahannya.

## Sesi 2: yang selesai

| Butir | Commit | Isi |
|---|---|---|
| 1. Tampilan Changes | `4aff23fb` | Pilihan di menu tampilan, hanya bila agen mengubah berkas itu di percakapan ini; kartu Files dan Changed files membuka tab langsung di Changes; "Copy changes" di menu |
| 2. Tautan berkas di chat | `841d3107` | `lib/file-link.ts` dan `components/chat-file-link.tsx`; tautan markdown dan jalur di backtick membuka tab sementara |
| 3. Celah mockup | `8b3789ad` | "Double-click to keep open" di kartu hover tab; nama tab dicoret untuk berkas terhapus; baris aktif di kartu Files |
| Perbaikan butir 1 | `f5d93173` | Label "Changes by the agent" (teks mockup) diganti "Changes by Works" mengikuti keputusan pemilik KT-1 |

Baris tambahan untuk berkas terhapus sudah ada sejak 34.18b (banner "deleted from disk"), jadi tidak diubah.

### Verifikasi sesi 2

- Tes ditulis lebih dulu dan gagal sebelum perbaikan (butir 2: 14 gagal dari 17; butir 3: 3 gagal).
- Vitest `lib/file*`, `lib/checkpoint*`, `components/{chat*,file-preview,inspector,workspace,side-chat*}`, `text-sweep`, `design-tokens`: 859/860 pada putaran pertama; satu gagal (`text-sweep`, label di atas). Sesudah perbaikan, `text-sweep`, `design-tokens`, `components/file-preview`: 220/220. Seluruh himpunan besar tidak diulang.
- `npm run typecheck` di `apps/ui`: exit 0.
- ESLint berkas yang diubah: 0 galat; peringatan `react-refresh/only-export-components` di `files-card.tsx`, `chat-markdown.tsx`, `chat-diff-view.tsx`.
- `npm run build` di `apps/ui`: exit 0, dengan peringatan ukuran chunk.
- Electron, screenshot, CI: tidak dijalankan.

### Aturan tautan berkas

- Jalur tidak pernah menjadi `href`. Tautan selain `http(s)`, `mailto`, `irc`, `xmpp`, dan jangkar dirender sebagai tombol atau teks biasa.
- UNC, jalur perangkat, dan skema selain `file:` lokal tidak dijadikan tautan. Tidak ada pemeriksaan disk saat teks mengalir.
- Backtick hanya jadi tautan untuk ekstensi yang dikenal; jalur berspasi harus diawali huruf drive.
- Isi berkas (penampil Markdown, notebook, cadangan artifact) memakai `fileLinks={false}`.

### Batas yang diketahui

- Tab yang dibuka lewat Browse (tanpa `conversationId`) tetap dipakai ulang oleh tautan dari percakapan mana pun dan memakai percakapan yang tercatat saat tab dipasang.
- Jendela side chat yang dilepas (pop-out) menampilkan jalur berkas sebagai teks biasa.
- Tab dari jalur relatif tidak menyorot baris di kartu Files.
- Nama dicoret hanya sesudah tab itu pernah dimuat; tidak ada pemeriksaan disk untuk tab yang belum dibuka.
- Nama berkas tanpa folder di backtick tetap jadi tautan walau berkasnya tidak ada; tab menampilkan "File not found".

## Sesi 3: yang selesai

Butir 1 (merge dan gerbang): `origin/main` sama dengan merge-base `25340d2b`, jadi tidak ada yang di-merge.

- Vitest himpunan terkait: 904/904, 103 berkas, `--maxWorkers=2`.
- `npm run typecheck`: exit 0. `npm run lint`: 0 galat, 87 peringatan, semuanya `react-refresh/only-export-components`.
- `npm run build`: exit 0, dengan peringatan ukuran chunk.

Perbaikan `645efbc4`: tautan berkas di chat tidak membawa percakapan pemilik teks, sehingga chat Bot dan side chat bisa membuka berkas dari folder percakapan aktif lain. Sekarang `FileLinkScope` membawa `conversationId`, dan tab milik percakapan berbeda tidak dipakai ulang.

- Tiga tes baru gagal sebelum perbaikan (24/27).
- Sesudahnya: `lib/workspace`, `lib/file*`, `components/{chat*,side-chat*,file-preview}`, `text-sweep`, `design-tokens`: 748/748, 82 berkas. Typecheck lulus, ESLint 8 berkas exit 0, build exit 0.
- Belum dibuktikan di Electron.

## Sesi 3b: PR dan bukti Electron (butir 1-2 selesai)

PR [#1114](https://github.com/rafiraharja19/Works-AI-Agent/pull/1114). `ci-ok` hijau pada `a3ac289f`. JANGAN merge.

Skrip `apps/desktop/test/34-18c-tab-sementara-interaksi.mjs` (data dan folder sementara; `shell.*` dan `ipcMain.handle` dicatat lewat `electron -r`).

Hasil: run penuh terakhir 43/44. Satu GAGAL adalah waktu tunggu skrip (teks "Orchard reply" dibaca sebelum termuat); sesudah diperbaiki, butir side chat dan chat Bot 4/4. Run penuh tidak diulang sesudah perbaikan itu.

| Butir | Hasil |
|---|---|
| Tiga klik di kartu Files satu tab, klik dua kali menahan, nama miring | Lulus |
| Tautan markdown, jalur Windows, backtick: tab, gulir, sorot baris 60/40/20 | Lulus |
| `.env` (lewat kartu Files), `.pem`, luar folder, berkas tidak ada: ditolak, isi tidak bocor | Lulus |
| `javascript:`, `data:`, UNC: bukan tautan; tanpa tab, navigasi, `openPath`, jaringan (dengan kontrol positif) | Lulus |
| Side chat dan chat Bot membuka berkas dari folder percakapannya sendiri | Lulus |
| Changes hanya untuk berkas yang diubah percakapan itu; Roll back (tombol `Undo all` di kartu) tercapai | Lulus |
| Tata letak tanpa `isPreview` tetap terbuka sebagai tab tetap | Lulus |
| Berkas terhapus dicoret; 720 px tanpa gulir mendatar (gelap dan terang) | Lulus |

Tidak ada cacat produk yang ditemukan, kode fitur tidak diubah. Keraguan lama soal `.env` di dalam folder kerja terjawab: ditolak (`is_secret_filename`).

Pengamatan (dugaan, tidak diselidiki): tanpa penyedia AI, klik pertama pada tautan di pane yang belum aktif bisa meleset, kemungkinan karena `SetupBanner` hanya dipasang di pane aktif dan menggeser isi. Skrip mengaktifkan pane dulu.

## Sisa

1. Butir 3: screenshot gelap dan terang (1280 px, satu tampilan 720 px), dua lembar PNG berlabel Indonesia ke `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/tab-berkas-{gelap,terang}.png`. Gambar tidak di-commit. Skrip sudah mengambil 7 gambar per tema: `FP_OUT=<folder> node apps/desktop/test/34-18c-tab-sementara-interaksi.mjs`, lalu gabungkan dengan PIL dari `services/agent/.venv`. Gambar belum diperiksa.
2. Daftar periksa `works-design.md` §13 dan ringkasan banding mockup ke isi PR, sesudah gambar diperiksa.
3. `ci-ok` hijau pada SHA terakhir. Irisan 34.18d di luar fase ini.

## Sesi 4: dua koreksi tampilan

- Garis sorot baris tidak lagi menimpa nomor baris (`code-view.tsx`, hanya varian non-`card`).
- "Changes by Works" dan modal diff menampilkan baris lama (-) sebelum baris baru (+) (`invertRestoreDiff`). Satu tes lama mengunci urutan lama dan diperbarui.
- Vitest terkait 111/111, typecheck, eslint berkas diubah, build: lulus. Skrip Electron penuh 44/44. Lembar gelap/terang dirakit ulang.
- Pengamatan di luar cakupan: `invertRestoreDiff` menganggap baris badan hunk berawalan `--- ` / `+++ ` sebagai header, jadi tandanya tidak ditukar (sudah ada sebelumnya).
