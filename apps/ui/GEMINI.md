# apps/ui

Sumber kebenaran desain: [docs/design/works-design.md](../../docs/design/works-design.md).

- Setiap perubahan di `apps/ui` dan UI `apps/desktop` (menu, jendela, tray) **wajib mengikuti aturan di dokumen tersebut**. Kasus baru dicatat di Lampiran A §11 Keputusan, bukan lewat rencana baru.
- Sebelum selesai, jalankan checklist §13 dan: `npm run typecheck -w @works/ui && npm run lint -w @works/ui` lalu vitest per folder yang terdampak dengan `--maxWorkers=2` (suite penuh diserahkan ke CI).
- Teks UI bahasa Inggris, sentence case. Hanya token (`apps/ui/src/styles.css`) dan komponen bersama; dilarang memakai hex, `text-[Npx]`, `rounded-[`, warna palet mentah, atau `transition-all`.
- Setiap sub-fase UI wajib diuji interaksi nyata di Electron (terang + gelap, verifikasi `data-theme`, multi-ukuran) dan melampirkan screenshot berdampingan dengan mockup di PR.
