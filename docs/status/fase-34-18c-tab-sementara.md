# Fase 34.18c: tab sementara dan pembuka berkas

Acuan: `docs/design/rencana-pratinjau-berkas-tab.md` (PB-1 sampai PB-7, §4, baris 34.18c di §5).
Branch `fase-34-18c-tab-sementara`. Sesi 1 dan 2 dari 3 selesai. PR belum dibuka (bagian sesi 3).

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

- Tautan dari chat tidak membawa `conversationId`; tab memakai percakapan aktif. Di bot chat atau side chat belum dicoba.
- Tab dari jalur relatif tidak menyorot baris di kartu Files.
- Nama dicoret hanya sesudah tab itu pernah dimuat; tidak ada pemeriksaan disk untuk tab yang belum dibuka.
- Nama berkas tanpa folder di backtick tetap jadi tautan walau berkasnya tidak ada; tab menampilkan "File not found".

## Sesi 3: sisa

Uji interaksi Electron (tema terang dan gelap), screenshot, dan PR. Yang perlu dicoba nyata: tautan relatif, `D:\...`, dan `file:` dari jawaban chat; tampilan Changes sesudah agen mengubah berkas; hapus berkas yang tabnya terbuka. Irisan 34.18d di luar fase ini.
