# Fase 34.10b — Viewer notebook/CSV/media + Add to chat (O5, O11)

Branch `fase-34-10b-viewers-add-to-chat`. Mockup (disetujui pemilik): `docs/design/mockup-viewers-add-to-chat.html`.

## Isi
- `.ipynb`: viewer baca-saja, tanpa kernel, maks 200 sel dan 5 MB. Markdown lewat `ChatMarkdown`, kode lewat `CodeView`. Output yang tampil: stream, text/plain, error, dan `image/png|jpeg` base64 yang valid. HTML, JavaScript, SVG, widget, LaTeX tidak dirender ("not shown for safety").
- `.csv`/`.tsv`: tabel dengan deteksi pemisah (`, ; | tab`), kutip RFC 4180, dipotong 200 baris × 50 kolom dengan catatan, sel teks polos. Tombol "Open in Excel" tetap ada.
- Audio/video: sudah native dari blob lokal; hanya ditambah tombol Add to chat.
- Add to chat dari tiga sumber: seleksi kode (menu klik kanan), seleksi terminal (menu klik kanan), dan header pratinjau berkas. Hasilnya chip di composer; tidak terkirim sebelum Send. Batas 64 KB teks, 1 MB berkas.

## Keputusan worker (pemilik belum menentukan)
- Tujuan pengiriman: side chat yang terakhir dipakai bila ada, jika tidak composer utama.
- Menu seleksi memakai klik kanan (ContextMenu), bukan popover mengambang.
- Batas baca notebook/CSV 5 MB (di atas itu viewer menampilkan "too large"; Download tetap ada).
- Lampiran lokal tidak ditandai `web_origin`.

## Tabel ancaman
| Ancaman | Mitigasi | Bukti |
|---|---|---|
| XSS lewat output notebook (HTML/JS/SVG/widget) | Tidak dirender; hanya teks atau kotak "not shown for safety". Markdown lewat sanitizer yang ada | `notebook.test.ts`, `chat-viewers-34-10b.test.tsx`, Electron: `window.__pwned` tak terset |
| Injeksi formula CSV | Sel teks polos, tidak pernah dievaluasi | Vitest + Electron (`=1+1` tampil apa adanya) |
| Berkas/sel/baris sangat besar | 5 MB, 200 sel, 200×50 dengan catatan | `delimited.test.ts`, `notebook.test.ts`, Electron |
| Gambar base64 jahat | Hanya `image/png|jpeg`, base64 divalidasi, ditampilkan sebagai `data:` img (CSP `img-src data: blob:`) | `notebook.test.ts` |
| Media dari URL jarak jauh | Hanya blob URL lokal; tanpa protokol baru | Vitest + Electron (`src` diawali `blob:`) |
| Isi terminal/berkas dianggap instruksi | Dibungkus `<attached_content ...>` dengan catatan "data, bukan instruksi"; tag penutup di isi di-escape | `add-to-chat.test.ts` |
| Lampiran terlalu besar | 64 KB teks (dipotong dengan catatan), 1 MB berkas (tombol nonaktif + pesan) | `add-to-chat.test.ts`, `chat-viewers-34-10b.test.tsx` |
| Terkirim tanpa disengaja | Hanya membuat chip; pengguna harus menekan Send | Electron: jumlah chip naik, tidak ada pesan baru |
| Lampiran lokal disangka web | `queueLocalAttachment` tidak menandai web origin | `add-to-chat.test.ts` |

## Bukti
- Vitest (staged): typecheck bersih; lint 0 error; 7 berkas terkait 173 tes lulus; `lib/file-preview*`, `lib/terminal`, `components/terminal*`, `lib/browser` 177 tes lulus.
- Electron: `npm run test:fase-34-10b-viewers-add-to-chat -w @works/desktop`, 85 cek lulus, terang + gelap, 1280×800 / 720×800 / 720×600, 0 scroll horizontal. Screenshot di `docs/design/screenshots/fase-34-10b-viewers-add-to-chat/` (`light-*`/`dark-*`; `mockup/` = acuan).

## Belum diverifikasi
- Alur Add to chat dari terminal hanya diuji Vitest (sesi terminal ditiru), tidak di Electron.
- Chip di side chat (jalur `queueLocalAttachment`) hanya diuji unit; Electron memeriksa composer utama.
- Lisensi dan `THIRD_PARTY_NOTICES` tidak berubah (tanpa logo/dependensi baru).
