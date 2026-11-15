# L2.6 Skeleton, Spinner, EmptyState, keadaan gagal

Branch `fase-14b-l2-6-skeleton-empty`. Acuan: `docs/status/uji-14b-l/l0-4/laporan.md` (keputusan pemilik 2026-11-15).

## Dikerjakan (`apps/ui/src/components/ui/`)
- `empty-state.tsx`: ubin 30 px (`rounded-lg bg-surface`, ikon 17 px) + kalimat 13 px (`text-footnote`) + satu aksi. Ikon 20 px polos diganti.
- `skeleton.tsx` (baru): `Skeleton`, bilah 9 px `bg-surface-2` (= `--surface-0` mockup), denyut 1,2 dtk, hanya `motion-safe`. Lebar lewat `className`.
- `load-failed.tsx` (baru): `ImageLoadFailed` (kotak `bg-surface` + pesan + Retry) dan `ArtifactLoadFailed` (kartu berjudul berisi kartu galat + Retry). Teks dan `onRetry` diberikan pemanggil.
- `spinner.tsx`: tidak diubah (sudah sama dengan mockup).
- `states.test.tsx`: tes ubin, Skeleton, dua keadaan gagal (11 tes lulus).

## Tidak dikerjakan (sengaja)
- Pemasangan (galeri gambar `chat-image-gallery.tsx`, skeleton riwayat/percakapan, string i18n "Couldn't load this image." dst.): L6.2.
- Tanpa uji Electron; tanpa tangkapan layar; terang/gelap tidak dicek visual (token yang sudah ada).
- `styles.css` tidak disentuh; keyframes `pulse` memakai bawaan Tailwind (opasitas 0,5 vs 0,45 mockup).
