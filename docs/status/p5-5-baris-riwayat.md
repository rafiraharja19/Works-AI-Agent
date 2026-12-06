# 14b 5.5 Baris riwayat terpilih dan titik status
- Status: selesai (ditutup batch hygiene 2026-12-06)

- Branch: `claude/fase-14b-p5-5-baris-riwayat-fb5cb5` (worktree dari `origin/main` 5a47324c)
- Brief: `docs/status/penugasan/p5-5-baris-riwayat.md` (branch `fase-14b-g4b-catatan`)

## Perubahan

- Baris terpilih: `bg-surface-2 text-foreground` (rata). `bg-accent/10` dan `shadow-active-bar` dihapus.
- Token `--shadow-active-bar` dihapus dari `styles.css` (tidak dipakai di tempat lain); tes token diperbarui.
- Titik status 8px di kanan judul (`data-conv-dot`), menggantikan spinner dan lampu kiri di sidebar:
  - generating: `bg-accent-link` (= `--text-accent`);
  - awaiting_input (waiting): `bg-warning` (= `--text-warning`), tanpa kedip;
  - unread: `bg-muted-foreground` (= `--text-secondary`).
- Padanan token: `surface-0` → `surface-2`, `text-accent` → `accent-link`, `text-warning` → `warning`.
- `ConversationStatusDot` tidak lagi dipakai sidebar; tetap dipakai `chat-archive-dialog.tsx`.

## Uji

- `npm run typecheck -w @works/ui`: 0 galat.
- `npm run lint -w @works/ui`: 0 error (warning react-refresh yang sudah ada).
- `npx vitest run` (apps/ui): 157 berkas, 1067 tes, semua lulus.
- Electron `apps/desktop/test/p5-5-riwayat-interaksi.mjs` (data seed sementara): 20/20 lulus. Terang dan gelap, 1280 dan 1712: tiga keadaan titik, 8px, di kanan judul, tanpa animasi, baris terpilih tanpa box-shadow.
- Screenshot: `docs/status/uji-14b/p5-5/p5-5-riwayat-{light,dark}-{1280,1712}.png`.
- Gerbang `gerbang-mockup.mjs --section sidebar-kanal --only mockup --widths 1280,1712 --themes light,dark`: 24 foto mockup di `docs/status/uji-14b/p5-5/gerbang/`. Sisi Works tidak dihasilkan (`--only mockup`).

## Beda tersisa

- Sisi Works belum disandingkan lewat gerbang: gerbang `sidebar-kanal` tidak punya keadaan titik. Screenshot Works di atas dibuat terpisah.
- Keadaan dot "waiting" memakai `awaiting_input`; mockup menyebutnya "waiting for you".
- Di luar brief: `apps/desktop/test/audit-14b-c-activity.mjs` (cek spinner/lampu lama, sekarang cek `data-conv-dot`) dan `apps/ui/src/design-tokens.test.ts` (daftar token shadow).
