# Laporan 14b-L L7.4: judul memudar saat menunggu input

Keputusan pemilik (2026-11-15, opsi 2): judul baris riwayat sidebar **dan** judul toolbar chat yang berstatus waiting memakai `title-fade` (opacity 1 → .45 → 1, 1,2 dtk, ease-in-out, infinite). Reduced motion: judul statis; penanda = titik waiting (sidebar) dan "Waiting for you" (toolbar). Mockup tidak menggambar animasi ini.

## Perubahan
- `lib/motion.ts`: `TITLE_FADE_DURATION = 1200` (dicocokkan dengan `--title-fade-duration` di `motion.test.ts`).
- `styles.css` (**keyframe baru, dicatat sesuai brief**): `--title-fade-duration`, kelas `.title-fade`, `@keyframes title-fade`, dan matikan animasi pada `:root[data-motion="reduced"]` serta `prefers-reduced-motion` (pola sama dengan `.conv-lamp--awaiting_input`; ini pengganti `motion-safe:` karena pengaturan Motion aplikasi juga harus dihormati).
- `components/sidebar-recents.tsx`: tombol judul diberi `title-fade` saat lamp `awaiting_input`.
- `components/app-toolbar.tsx`: prop `titleFade` → `title-fade` pada `h1` (cabang `status`).
- `routes/chat.tsx` (izin pemilik, hanya judul toolbar): `titleFade={waitingForAnswer}`; satu baris.

## Uji
- vitest penuh: 196 berkas / 1538 tes hijau (termasuk tes baru: sidebar-recents, app-toolbar, motion). Lint: 0 galat.
- Electron nyata (`apps/desktop/test/l7-4-pudar-judul-interaksi.mjs`, DB sementara, 1280, terang + gelap): 8/8 OK.
  - full: sidebar + toolbar `animation-name: title-fade`, 1,2 s; opacity terukur bergerak 0,5↔1.
  - reduced: `animation: none`, opacity 1, titik waiting tetap.
  - chat baru (tidak waiting): tanpa `title-fade`.
- Tangkapan: `{light,dark}-{full,reduced}-waiting.png` (PNG statis, tanpa rekaman).

## Belum dicek
- Rekaman gerak; kontras judul pada titik terendah opacity .45 hanya dinilai visual.
- Judul toolbar non-chat dan cabang `h1` tanpa `status` tidak diberi animasi.
- Waiting dari Approval/Plan di luar kartu Choice tidak diuji terpisah (memakai `waitingForAnswer` yang sudah ada).
