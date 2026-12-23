# Desain baru, tahap E1: token warna dan font Geist

- Status: sesi B terhenti pada batas 2 kali compact (2026-12-23). Komponen, dokumen, dan Electron "sesudah" selesai.
  PR #1091 terbuka; `ci-ok` dipantau.
- Branch: `desain-e1-token-font` · Worktree: `D:\Works-AI-Agent\desain-e1-token-font` · PR: #1091.
- Sesi A: `983ea143` token, `f718ca69` font, `e0b42b78` desktop; skrip Electron dan screenshot "sebelum" `c0c3d9bb`.
- Sesi B: shell kiri dan Settings (`bg-shell`), baris aktif/hover, unread tebal dengan titik biru, kanvas chat
  (`data-chat-canvas`, `bg-chat-bg`), panel kanan tema terang satu warna dengan sidebar (`[data-rail-column]` di
  `styles.css`), kartu `bg-chat-surface`, kode inline `bg-code-inline`, `works-design.md` §2 dan Lampiran A, baris E1 di
  `pemasangan-desain-baru.md` (nomor PR belum diisi).

## Gerbang lokal sesi B

| Gerbang | Hasil |
|---|---|
| Vitest terfokus (`--maxWorkers=2`, 27 berkas) | 406 lulus, 1 gagal (`inline-code.test.tsx`, asersi kelas lama) |
| `inline-code.test.tsx` sesudah asersi dibetulkan | lulus; 27 berkas tidak diulang penuh |
| Typecheck | lulus |
| Lint | 0 error, 86 warning |
| Build UI | lulus |
| Tes unit desktop (`units.test.mjs`) | lulus (exit 0) |
| `desain-e1-interaksi.mjs after` | 42 layar, 0 kegagalan; font terpakai Geist, Source Serif 4, JetBrains Mono |

## Sisa langkah

1. **Tanya pemilik/koordinator (sumber bentrok):** brief meminta "fokus keyboard tetap terlihat", tetapi
   `works-design.md` (KC-1, T7 opsi B, 2026-11-27) melarang cincin fokus dan penggantinya, dan `styles.css` memasang
   `outline: none`. Sesi B tidak mengubah perilaku fokus.
2. Baca `docs/contracts/git-ci-release.md` (belum dibaca), buka PR ke `main` (jangan merge), kawal `ci-ok`. Isi PR:
   daftar periksa `works-design.md` §13, ringkasan banding mockup, dan catatan bahwa `chat-artifact-webapp.tsx` masih
   memuat Inter dari Google Fonts di iframe widget (di luar cakupan).
3. Isi nomor PR di `pemasangan-desain-baru.md`.
4. Kirim screenshot ke pemilik sebelum merge. Enam pasangan (`docs/design/screenshots/desain-e1/before|after/`):
   `light-landing-1280`, `dark-landing-1280`, `light-chat-code-1280`, `dark-chat-code-1280`, `light-rail-1280`,
   `dark-rail-1280`.

## Cacat yang masih terlihat

- Chip filter sidebar terpotong ("De...", "Wha..."); sudah ada sebelum E1. `truncated-after.json` hanya berkurang
  dibanding `before` (Geist lebih sempit), selain teks data seed dan path sementara di tab berkas. Tema kontras tidak
  punya pembanding `before`.
- Tema terang: composer dan chip saran sangat samar (sesuai mockup: putih, garis `#e5e5e5`).
- Gelap dan tasku-light: tab bar dan kanvas chat dua warna (tab bar tetap `--bg`, sesuai mockup).
- Tema terang: header blok kode dan kartu `bg-surface` masih abu (bentuk kartu adalah E2).

## Belum diperiksa

- Tombol jendela native (tidak tertangkap screenshot CDP; hanya tes unit).
- Kilatan saat membuka aplikasi (tidak direkam; hanya tes unit).
- Fokus keyboard (lihat sisa langkah 1).
- Tab editor tidak ada di aplikasi (`WORKSPACE_TAB_KINDS`); hanya tab file-preview yang dicek.
- Zoom garis panel kanan sesudah inset fade diubah 6px ke 7px tidak dilihat ulang (skrip lulus).

## Catatan teknis

- Token: `--shell*`, `--chat-bg`, `--chat-fg`, `--chat-surface`, `--code-inline-bg`, `--surface-fill` terpasang.
  `--ctl-line` belum dipakai (E2).
- Geist bawaan; stack ada di tiga tempat yang harus sama: `styles.css`, `lib/appearance.ts`, `public/theme-init.js`.
  Pengguna yang dulu memilih "Default (Inter)" sekarang mendapat Geist.
- tasku-light: `--muted` `#6a6257`. `--border-emphasis`/`--ctl-line` terang `#8e8e93` hanya 2,99 di atas `#f5f5f5`.
- Skrip: `apps/desktop/test/desain-e1-interaksi.mjs <before|after> [outDir]`, perlu `apps/ui/dist` yang sudah dibangun;
  `E1_TABS_ONLY=1` hanya layar tab.
- Keputusan koordinator (2026-12-23): `--accent-link` gelap `#e5e5e5` dan overlay gelap `.72` dipertahankan.
- Perbaikan sesudah PR (permintaan koordinator): kartu Subagents di panel kanan memakai `border-rail bg-chat-surface`; screenshot rail terang dan gelap diambil ulang.
- Revisi pemilik: kolom latar di belakang rail (`[data-rail-column]`) dihapus; panel kanan tidak lagi sewarna sidebar.
- Revisi pemilik kedua: di tema terang, latar kartu Session rail = `--shell`; isi sorotan `--shell-selected` (`[data-rail-slot]` di `styles.css`).
