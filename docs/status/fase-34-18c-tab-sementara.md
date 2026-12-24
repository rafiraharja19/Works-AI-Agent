# Fase 34.18c: tab sementara dan pembuka berkas

Acuan: `docs/design/rencana-pratinjau-berkas-tab.md` (PB-1 sampai PB-7, §4, baris 34.18c di §5).
Branch `fase-34-18c-tab-sementara`. Sesi 1 dari 2 selesai. PR belum dibuka.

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
- Electron dan screenshot: tidak dijalankan (bagian sesi 2). CI: belum berjalan karena belum ada PR.

## Keputusan yang perlu diketahui

- Permintaan nomor baris tidak disimpan; hilang setelah aplikasi dimuat ulang.
- Audio, video, notebook, dan lingkungan tanpa jembatan berkas desktop tetap memakai modal.
- Kartu Files sekarang membuka isi berkas saat ini, bukan modal diff, untuk berkas yang punya jalur disk. Tampilan Changes ada di sesi 2.
- Tab sementara yang digantikan kehilangan judul dan warna kustomnya. Hanya tahan atau sematkan yang melindunginya.
- Jalur Windows dibandingkan tanpa beda huruf besar dan arah garis miring. Jalur relatif dan absolut untuk berkas yang sama masih bisa menghasilkan dua tab.
- Memindahkan tab sementara ke grup yang sudah punya satu akan menahannya.

## Belum dikerjakan (celah terhadap mockup)

- Tooltip tab "· double-click to keep open".
- Nama tab dicoret dan baris tambahan untuk berkas yang terhapus.
- Sorotan baris aktif di kartu Files belum mengikuti tab berkas.

## Temuan untuk sesi 2: path di teks jawaban chat

Dibaca dari kode saja, belum dicoba di aplikasi. Tidak ada yang diubah.

- `components/chat-markdown.tsx` memakai `ReactMarkdown` tanpa `urlTransform`.
- Tautan markdown ke jalur Windows (`D:\a.ts`, `D:/a.ts`) kemungkinan besar dikosongkan `urlTransform` bawaan, karena `D:` dibaca sebagai protokol. Perlu `urlTransform` yang meloloskan jalur berkas saja.
- Komponen `a` hanya menangani `[[val:…]]`, sitasi `#cite-N`, dan tautan http(s). Jalur relatif jatuh ke `<a href>` biasa.
- Jalur dalam backtick dirender `InlineCode` (`components/inline-code.tsx`) dan tidak bisa diklik.
- Pendeteksi jalur yang sudah ada: `detectOmniboxFilePath` di `lib/workspace/tab-registry.ts`. Ia tidak memisahkan akhiran `:baris`.
- Pembukanya: `openFileInTab(path, { line, preview: true, conversationId })`, cek dulu `canOpenInTab(path)`. Aturan akses tetap di proses utama.
