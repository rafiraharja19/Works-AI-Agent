# 36.0f Pemilih kanal Recents (desain D "Garis bawah")

- Kode: `SegmentedControl` varian `compact` diganti `underline` (satu-satunya pemakai: Recents).
- Bukti: Vitest terfokus 237/237, typecheck, lint (0 galat), build; Electron `apps/desktop/test/36-0f-pemilih-kanal-interaksi.mjs` 0 gagal; screenshot di `docs/design/screenshots/36-0f/`.
- Menunggu: `ci-ok` pada PR, persetujuan pemilik atas screenshot, merge.
- Belum diperiksa: pembaca layar nyata, forced-colors Windows, skala UI selain bawaan.
