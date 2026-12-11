# Fase 28.9b: patch temuan audit Fase 28

- Status: **kode + uji selesai; menunggu CI dan bukti Electron di PR**
- Branch / worktree: `fase-28-9b-patch-audit` di `D:\Works-AI-Agent\fase-28-9b-patch-audit`
- Item papan: 74

## Selesai
- `S1`: `--selected: #353535` di blok gelap `styles.css`; `--color-selected: var(--selected)` di `@theme`; terang/`tasku-light` mendefinisikan `--selected: var(--bg-elev-2)` (identik nilai lama; tanpa ini `:root` gelap bocor ke terang, tertangkap uji Electron). Dipakai `app-sidebar.tsx` (baris aktif) dan `chat-history-search-modal.tsx` (baris aktif). `design-tokens.test.ts` memakai token nyata; klaim `R2` disempitkan lewat uji 2.59:1.
- `S2`: diterima sebagai risiko sisa KC-1 (`works-design.md` §14); tidak diubah.
- `S3`: tabel set ikon + atribusi di `THIRD_PARTY_NOTICES.md` dari README arsip v3.5.1 (arsip diunduh ke direktori terpisah, hanya dibaca).
- `R1` (garis bawah `button.text-accent-link.hover:underline` di tema gelap), `R3` (`Object.hasOwn` + uji).

## Dibiarkan
`R4`–`R8` (kosmetik/kinerja/di luar lingkup).
