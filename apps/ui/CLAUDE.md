# apps/ui

@../../docs/design/apple-design.md

- Setiap perubahan di `apps/ui` dan UI `apps/desktop` (menu, jendela, tray) **wajib mengikuti aturan di atas**. Kasus baru diputuskan dengan HIG lalu dicatat di §11 Keputusan, bukan lewat rencana baru.
- Sebelum selesai, jalankan checklist §10 dan: `npm run typecheck -w @works/ui && npm run lint -w @works/ui && npm run test -w @works/ui`.
- Teks UI bahasa Inggris, sentence case. Hanya token dan komponen bersama; tanpa hex, `text-[Npx]`, `rounded-[`, atau `transition-all`.
