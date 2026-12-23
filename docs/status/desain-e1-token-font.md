# Desain baru, tahap E1: token warna dan font Geist

- Status: sesi A selesai (2026-12-23). Menunggu sesi B (komponen, dokumen, Electron "sesudah", PR).
- Branch: `desain-e1-token-font` · Worktree: `D:\Works-AI-Agent\desain-e1-token-font` · PR: belum dibuka.
- Selesai: langkah 1, 3, 4, 5 (commit `983ea143` token, `f718ca69` font, `e0b42b78` desktop); skrip Electron dan
  screenshot "sebelum" (`c0c3d9bb`).
- Gerbang lokal pada `e0b42b78`: Vitest terfokus 258 lulus (6 berkas), typecheck lulus, lint 0 error / 86 warning,
  build lulus, tes unit desktop 309/309.
- Lanjut dari: langkah 2 di bawah.

## Token baru (sudah ada di `styles.css`)

| Token | Utilitas Tailwind | Status pemasangan |
|---|---|---|
| `--shell`, `--shell-hover`, `--shell-selected` | `bg-shell`, `bg-shell-hover`, `bg-shell-selected` | sesi B (langkah 2) |
| `--chat-bg` | `bg-chat-bg` | sesi B |
| `--chat-fg` | `text-chat-fg` | sudah dipakai `.chat-prose` dan teks bubble pengguna |
| `--chat-surface` | `bg-chat-surface` | composer sudah (`--color-composer`); kartu panel kanan sesi B |
| `--ctl-line` | `border-ctl-line` | sesi B / E2 (belum dipakai) |
| `--code-inline-bg` | `bg-code-inline` | sesi B (`inline-code.tsx`, sekarang `bg-surface`) |
| `--surface-fill` | `bg-surface` (dan `hover:bg-surface`) | sudah, tanpa menyunting komponen |

- `--surface-fill`: terang `#f2f2f2` supaya sorotan dan isian `bg-surface` tidak hilang saat `--bg-elev` putih;
  gelap dan tasku-light tetap `var(--bg-elev)`.
- Bubble pengguna: `--color-chat-bubble` sekarang `var(--bg-elev-2)`.
- tasku-light: `--muted` `#6b6358` menjadi `#6a6257` (yang lama 4,46:1 di atas `--shell-selected`), sama di `theme.mjs`.
- Geist bawaan; stack ada di tiga tempat yang harus sama: `styles.css`, `lib/appearance.ts`, `public/theme-init.js`.

## Belum diperiksa

- Tidak ada pemeriksaan visual atau Electron sesudah perubahan; kontras tinggi hanya lewat tes token.
- Tema terang: hover `bg-surface` (`#f2f2f2`) sedikit lebih gelap daripada `active:bg-surface-2` (`#f5f5f5`).
- Kartu ber-`bg-surface` tetap abu muda di tema terang (bentuk kartu adalah E2).
- Pengguna yang dulu memilih preset "Default (Inter)" tidak bisa dibedakan dari yang tidak pernah memilih: mendapat Geist.

## Yang sudah ada

- `apps/desktop/test/desain-e1-interaksi.mjs <before|after> [outDir]`. Perlu `apps/ui/dist` yang sudah dibangun.
  `after` memeriksa token, font sebenarnya (CDP `CSS.getPlatformFontsForNode`), titik belum dibaca, gulir
  horizontal, dan error renderer. `E1_TABS_ONLY=1` hanya layar tab.
- `after` butuh atribut **`data-chat-canvas`** pada kanvas chat. Atribut itu belum ada; tambahkan di langkah 2.
- `docs/design/screenshots/desain-e1/before/` dan `truncated-before.json` (pembanding teks terpotong).
- Teks terpotong yang sudah ada sebelum perubahan: chip filter sidebar ("D...", "Wh...", "Tel...").
- Tidak ada tab editor di aplikasi (`WORKSPACE_TAB_KINDS`); "editor" hanya bisa dicek lewat tab file-preview,
  yang isinya "This tab view will be enabled in a future update."

## Temuan

- `--border-emphasis`/`--ctl-line` terang `#8e8e93` hanya 2,99 di atas `#f5f5f5`: kontrol berbatas garis diletakkan di
  atas putih.

## Sisa langkah (sesi B)

- Keputusan koordinator (2026-12-23): pertahankan `--accent-link` gelap `#e5e5e5` dan overlay gelap `.72`
  (`works-design.md` §2.1 K28-1 Opsi A adalah acuan tunggal). Pada langkah 6, betulkan dua baris tabel §2 yang masih
  `#4da3ff` (`--accent-link`) dan `rgba(0,0,0,.6)` (`--color-scrim`).

2. **Komponen:**
   - `app-sidebar.tsx`: aside ~L370 dan overlay ~L302 `bg-shell`; rowClass ~L135 pakai shell-hover/selected;
     cek InboxBadge ~L163.
   - `sidebar-recents.tsx`: ~L229 titik unread `bg-status-info-text`; ~L253 baris shell-hover/selected; judul
     unread `font-semibold text-foreground` (~L290).
   - `bots/team-list.tsx:308,359` `bg-shell-selected`.
   - `routes/settings.tsx:227` nav `bg-shell`, "Back to app" hover shell-hover.
   - Kanvas chat: `chat-pane-content.tsx:1076` `bg-chat-bg` + `data-chat-canvas`; juga
     `side-chat-content.tsx:103`, `bots/bot-first-screen.tsx:308`, `chat-landing-state.tsx`. Tab bar tetap
     `bg-background` (mockup), jadi overlay tombol jendela tidak berubah.
   - Composer (`chat-composer.tsx` ~L954, `--color-composer`) dan kartu panel kanan
     (`inspector/session-rail.tsx` ~L108-140) `chat-surface`; tema terang: panel kanan `--shell` + garis kiri.
   - `inline-code.tsx` `bg-surface` menjadi `bg-code-inline` (bubble pengguna sudah selesai lewat token).
6. **Dokumen:** `works-design.md` §2 (hapus catatan "belum ada di kode"), keputusan tasku-light dan kontras tinggi
   + Lampiran A §11; baris E1 di `pemasangan-desain-baru.md`.
7. **Verifikasi:** typecheck, lint, Vitest (`--maxWorkers=2`), build; jalankan skrip `after`; lihat semua
   screenshot; bandingkan `truncated-before.json` dengan `truncated-after.json`.
8. Baca `docs/contracts/git-ci-release.md` (belum dibaca), buka PR ke `main` (jangan merge), kawal `ci-ok`.

`chat-artifact-webapp.tsx` memuat Inter dari Google Fonts di iframe widget: di luar cakupan, sebutkan di PR.
