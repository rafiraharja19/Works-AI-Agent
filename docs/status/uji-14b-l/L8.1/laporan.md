# L8.1 Pesan lint radius + komentar font (19c)

- `apps/ui/eslint.config.js`: pesan radius dihitung ulang dari `styles.css`: xs 2, sm 4 (detail kecil), md 8 kontrol, lg 12 kartu, xl 12 popover, 2xl 16 composer samping/bubble, 3xl 20 composer chat. Angka rencana (md 8/lg 12/xl 12/2xl 16) tidak memuat 3xl; ditambahkan karena token ada.
- `apps/ui/src/styles.css`: komentar Source Serif 4 tidak lagi berkata "sebelum berkas ada" (berkas `public/fonts/source-serif-4.woff2` ada).
- `apps/ui/src/design-tokens.test.ts`: tes baru "pesan lint radius ... cocok dengan nilai token" (setiap `rounded-X Npx` di pesan = `--radius-X` di CSS). Pesan lama (6px/10px) akan gagal.

Uji: `design-tokens.test.ts` + `motion.test.ts` 126 lulus; typecheck bersih; lint 0 galat (39 peringatan lama).
Electron/PNG: tidak ada perubahan tampilan (pesan lint + komentar CSS), jadi tidak diambil.
