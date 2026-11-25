# apps/ui

@../../docs/design/works-design.md

- Setiap perubahan di `apps/ui` dan UI `apps/desktop` (menu, jendela, tray) **wajib mengikuti aturan di atas**. Kasus baru dicatat di Lampiran A §11 Keputusan, bukan lewat rencana baru.
- Sebelum selesai, jalankan checklist §13 dan: `npm run typecheck -w @works/ui && npm run lint -w @works/ui && npm run test -w @works/ui`.
- Teks UI bahasa Inggris, sentence case. Hanya token dan komponen bersama; tanpa hex, `text-[Npx]`, `rounded-[`, atau `transition-all`.
