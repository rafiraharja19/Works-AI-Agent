# Desain baru, tahap E1: token warna dan font Geist

- Status: berjalan, berhenti di batas 2 kali compact (2026-12-23). Perlu sesi lanjutan.
- Branch: `desain-e1-token-font` · Worktree: `D:\Works-AI-Agent\desain-e1-token-font` · PR: belum dibuka.
- Selesai: skrip Electron dan screenshot "sebelum" (commit `c0c3d9bb`, 36 layar, 0 kegagalan).
- Belum: **tidak ada kode UI sumber yang diubah.** typecheck, lint, Vitest, screenshot "sesudah" belum jalan.
- Lanjut dari: token di `apps/ui/src/styles.css` (langkah 1 di bawah).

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

- Geist **sudah** dibundel: `@font-face "Geist"` di `styles.css` (~L37-44, `@fontsource-variable/geist`, sudah di
  `THIRD_PARTY_NOTICES.md`). Tidak perlu dependensi baru. Inter lewat `apps/ui/src/main.tsx:8`.
- Aplikasi tidak pernah menyetel `data-contrast` sendiri; jalur nyata kontras tinggi adalah
  `@media (prefers-contrast: more)`. Ubah **dua** salinan blok (atribut dan media).
- Risiko regresi terang: `--bg-elev` menjadi putih, jadi sekitar 40 `hover:bg-surface` (31 berkas) kehilangan
  umpan balik hover dan isian `bg-surface` hilang di atas putih. Saran: `hover:bg-surface-2`. Periksa pasangan yang
  dasarnya sudah surface: `bot-first-screen.tsx:379`, `cross-team-activity-popover.tsx:180`,
  `chat-file-preview-panel.tsx:624,635`, `question-card.tsx:824,856`, `rule-panel.tsx:187`,
  `local-model-catalog.tsx:502`, `providers-section.tsx:632`, `subagents-section.tsx:190`.
- `--border-emphasis` terang `#8e8e93` hanya 2,99 di atas `#f5f5f5`: kontrol berbatas garis diletakkan di atas putih.

## Sisa langkah

1. **Token** (`styles.css`): nilai tabel `works-design.md` §2 untuk terang dan gelap; token baru `--shell`,
   `--shell-hover`, `--shell-selected`, `--chat-bg`, `--chat-fg`, `--chat-surface`, latar kode inline (terang
   `#f5f5f5`, gelap `#1e1e1e`); petakan di `@theme inline` (L96-200); `.chat-prose` (~L1451) memakai `--chat-fg`;
   cek `font-feature-settings "cv11","ss01"` (fitur Inter) di `body`.
   - tasku-light: shell `#f3ecdc`, shell-hover `#ece3cd`, shell-selected `#e9dfc8`, chat-bg `#faf3e1`,
     chat-fg `#353129`, chat-surface `#fffaee`.
   - Kontras tinggi (tidak dilunakkan): gelap `--shell: var(--bg-elev)`, `--shell-hover: var(--bg-elev-2)`,
     `--shell-selected: var(--selected)`, `--chat-bg: var(--bg)`, `--chat-fg: var(--fg)`,
     `--chat-surface: var(--bg-elev)`; terang `--fg: #000000`, `--chat-fg: var(--fg)`; tasku `--chat-fg: var(--fg)`.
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
   - `inline-code.tsx` latar kode inline; bubble pengguna `--color-chat-bubble` ke `--bg-elev-2`.
3. **Font:** `--font-sans`/`--font-display` menjadi `"Geist", "Inter Variable", "Inter", ...`;
   `lib/appearance.ts:64` `DEFAULT_SANS_FALLBACK` sama, tetapi pilihan eksplisit "Inter" harus tetap menjadi
   Inter Variable; `appearance-section.tsx:63` "Default (Geist)" dan ~L167-205 sembunyikan "geist" (bukan
   "inter") dari daftar lokal. Font jawaban chat tidak berubah (`"sans"` tetap Inter, `"match"` ikut antarmuka).
4. **Desktop:** `apps/desktop/src/theme.mjs` terang fg `#0a0a0a`, muted `#696969` (bg tetap, tidak ada kedip).
   Cek `apps/desktop/test/units.test.mjs`.
5. **Tes:** `fonts.test.ts` (~L94 mengharapkan "Inter Variable"), `appearance-section.test.tsx`,
   `lib/appearance.test.ts`; `design-tokens.test.ts` tambah token baru ke REQUIRED/TEXT_PAIRS, garis kontrol 3:1,
   dan kontras chat ≤ sidebar (terang dan gelap).
6. **Dokumen:** `works-design.md` §2 (hapus catatan "belum ada di kode"), keputusan tasku-light dan kontras tinggi
   + Lampiran A §11; baris E1 di `pemasangan-desain-baru.md`.
7. **Verifikasi:** typecheck, lint, Vitest (`--maxWorkers=2`), build; jalankan skrip `after`; lihat semua
   screenshot; bandingkan `truncated-before.json` dengan `truncated-after.json`.
8. Baca `docs/contracts/git-ci-release.md` (belum dibaca), buka PR ke `main` (jangan merge), kawal `ci-ok`.

`chat-artifact-webapp.tsx` memuat Inter dari Google Fonts di iframe widget: di luar cakupan, sebutkan di PR.

## Saran pemecahan

- Sesi A: langkah 1, 3, 4, 5 (token, font, tes). Sesi B: langkah 2, 6, 7, 8 (komponen, dokumen, Electron, PR).
  Berurutan di branch ini.
