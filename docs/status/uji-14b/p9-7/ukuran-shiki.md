# 14b 9.7a: ukuran Shiki (gzip, KB)

Pengukuran saja; belum ada kode `code-themes.ts`/`code-highlight.ts`, Prism belum diganti. **Menunggu batas ukuran dari pemilik** (rencana §12 nomor 3).

Versi: `shiki` **4.6.0** (terpin, `apps/ui/package.json`; `latest` npm = 4.6.0). Diukur 2026-11-11.

## Ringkasan

| Item | gzip KB |
|---|---|
| Core Shiki saja | 33,56 |
| Core + engine JS (regex JS, tanpa wasm) | **53,22** |
| Core + engine Oniguruma (wasm inline) | 191,80 |
| Chunk awal terpisah-malas (core + engine JS + glue; tema & grammar via `import()`) | **53,78** |
| Tema terkecil / median / terbesar (30 tema ada) | 1,66 (min-dark) / ~3,0 / 8,22 (catppuccin-latte, catppuccin-mocha) |
| Total 30 tema ada (bila semua dibundel) | 97,24 |
| Satu tema terang + satu gelap per mode (mis. github-light + github-dark) | 4,89 (terburuk: 16,44) |
| Semua 46 grammar Shiki untuk bahasa Works, dibundel bersama | 289,86 |
| **Prism sekarang** (`prism-light.ts`: PrismLight + 49 bahasa) | **48,23** |

Bacaan:
- Awal (sebelum bahasa): Shiki engine JS + 1 tema terang + 1 gelap = ±53,2 + 4,9 ≈ **58 KB** (terburuk ≈ 70) vs Prism 48,2 KB (sudah termasuk semua bahasa). Mesin sendiri ±5 KB lebih besar dari seluruh Prism, belum termasuk grammar.
- Grammar per bahasa dimuat malas: tidak masuk chunk awal. Kalau semua dibundel statis: +289,9 KB (6x Prism); karena itu pemuatan malas per bahasa wajib.
- Engine Oniguruma (wasm) +138 KB gzip lebih besar dari engine JS; tidak disarankan.
- Prism terukur di sini 48,2 KB (komentar di `prism-light.ts` menyebut 43 KB; angka lama).

## Verifikasi nama

- **Tema `pierre-light` dan `pierre-dark` TIDAK ADA** di `@shikijs/themes` 4.6.0 (132 berkas; tidak ada `pierre*`). Ada paket terpisah `@pierre/theme` (npm, v2.0.0, "Pierre theme for Shiki, VS Code, and more"), belum dipasang: dependensi baru, butuh keputusan pemilik. 30 dari 32 nama lain ada. (Claude Light/Dark buatan sendiri, tidak di pustaka.) Ini titik berhenti di brief.
- **Grammar tidak ada di Shiki**: `abnf`, `dot`, `ebnf`, `plantuml` (4 dari 49 bahasa Works). `regex` → id Shiki `regexp`; `bash`/`dotenv`/`svg` dipetakan ke `bash`/`dotenv`/`xml`. Bahasa ini tetap perlu jalur polos atau grammar buatan sendiri.
- Tidak diuji: kompatibilitas engine JS terhadap semua grammar (ada grammar yang memerlukan Oniguruma).

## Perintah

```
npm install --save-exact shiki          # di apps/ui; mengubah apps/ui/package.json + package-lock.json
node docs/status/uji-14b/p9-7/ukur-shiki.mjs   # dari akar repo; esbuild minify + gzip level 9
cd apps/ui && npx vite build            # build produksi (baseline Prism; tetap sukses)
```

Kolom grammar: **sendiri** = modul itu saja (import relatif eksternal; stub alias ±0,07), **mandiri** = termasuk dependensi yang ikut terbundel (biaya nyata bila dimuat sendirian; mis. ruby 175,65 karena menyertakan html/sql/dll.). Baseline build produksi `apps/ui` (Prism): chunk `chat` 453,99 KB gz, entri `index` 376,63 KB gz; total semua js 2721 KB gz.

## Keluaran mentah skrip

```
## Mesin
| core (createHighlighterCore) saja | 105.09 | 33.56 |
| core + engine JS (regex JS) | 162.43 | 53.22 |
| core + engine Oniguruma (wasm inline) | 318.55 | 191.80 |

## Tema (gzip KB)
| tema | raw KB | gzip KB |
| github-light | 10.92 | 2.43 |
| github-light-high-contrast | 13.94 | 2.92 |
| pierre-light | - | TIDAK ADA |
| light-plus | 9.71 | 2.21 |
| one-light | 24.71 | 3.53 |
| catppuccin-latte | 49.66 | 8.22 |
| solarized-light | 6.77 | 1.76 |
| vitesse-light | 13.29 | 2.95 |
| min-light | 6.80 | 1.83 |
| rose-pine-dawn | 21.24 | 3.77 |
| slack-ochin | 9.21 | 2.03 |
| github-dark | 11.14 | 2.46 |
| github-dark-dimmed | 14.09 | 3.02 |
| github-dark-high-contrast | 14.25 | 2.98 |
| pierre-dark | - | TIDAK ADA |
| dark-plus | 8.88 | 2.04 |
| one-dark-pro | 36.19 | 5.92 |
| dracula | 20.57 | 3.88 |
| dracula-soft | 20.58 | 3.91 |
| catppuccin-mocha | 49.66 | 8.22 |
| nord | 26.09 | 4.26 |
| solarized-dark | 7.22 | 1.85 |
| vitesse-dark | 13.43 | 2.97 |
| min-dark | 6.14 | 1.66 |
| monokai | 8.06 | 1.93 |
| tokyo-night | 34.83 | 6.03 |
| night-owl | 28.23 | 5.00 |
| rose-pine | 21.23 | 3.76 |
| ayu-dark | 19.61 | 3.81 |
| slack-dark | 8.90 | 1.91 |
total tema ada: 97.24 KB gzip

## Grammar (gzip KB)
| bahasa Works | id Shiki | sendiri raw KB | sendiri gzip KB | mandiri gzip KB |
| javascript | javascript | 170.73 | 15.76 | 15.76 |
| typescript | typescript | 176.83 | 15.33 | 15.33 |
| jsx | jsx | 173.62 | 15.85 | 15.85 |
| tsx | tsx | 171.42 | 15.76 | 15.76 |
| python | python | 68.31 | 8.83 | 8.83 |
| bash | bash | 0.06 | 0.07 | 5.89 |
| sql | sql | 23.11 | 7.29 | 7.29 |
| json | json | 2.76 | 0.76 | 0.76 |
| yaml | yaml | 10.26 | 2.21 | 2.21 |
| toml | toml | 6.27 | 1.25 | 1.25 |
| html | html | 56.28 | 11.30 | 38.57 |
| xml | xml | 5.25 | 1.17 | 4.98 |
| css | css | 52.11 | 12.11 | 12.11 |
| scss | scss | 26.56 | 4.06 | 15.59 |
| markdown | markdown | 57.94 | 5.46 | 5.46 |
| java | java | 26.58 | 4.14 | 4.14 |
| kotlin | kotlin | 8.58 | 2.08 | 2.08 |
| swift | swift | 86.55 | 14.29 | 14.29 |
| c | c | 70.42 | 10.17 | 10.17 |
| cpp | cpp | 489.51 | 31.84 | 62.50 |
| csharp | csharp | 89.30 | 10.43 | 10.43 |
| go | go | 45.72 | 4.93 | 4.93 |
| rust | rust | 14.81 | 2.64 | 2.64 |
| php | php | 110.40 | 27.87 | 78.23 |
| ruby | ruby | 45.40 | 5.43 | 175.65 |
| dart | dart | 8.41 | 1.94 | 1.94 |
| r | r | 6.58 | 1.78 | 1.78 |
| powershell | powershell | 19.76 | 3.94 | 3.94 |
| docker | docker | 1.70 | 0.58 | 0.58 |
| diff | diff | 2.51 | 0.67 | 0.67 |
| graphql | graphql | 17.55 | 2.37 | 62.21 |
| lua | lua | 15.16 | 3.06 | 12.90 |
| svg | xml | 5.25 | 1.17 | 4.98 |
| dotenv | dotenv | 1.71 | 0.60 | 0.60 |
| ini | ini | 1.49 | 0.49 | 0.49 |
| properties | properties | 0.06 | 0.07 | 0.49 |
| http | http | 4.27 | 0.99 | 73.23 |
| regex | regexp | 7.80 | 1.38 | 1.38 |
| latex | latex | 71.52 | 6.55 | 10.66 |
| csv | csv | 1.11 | 0.36 | 0.36 |
| hcl | hcl | 9.82 | 1.88 | 1.88 |
| matlab | matlab | 15.71 | 2.97 | 2.97 |
| makefile | makefile | 0.06 | 0.07 | 1.72 |
| nginx | nginx | 34.51 | 4.28 | 16.93 |
| batch | batch | 0.06 | 0.07 | 3.14 |
| log | log | 2.78 | 0.88 | 0.88 |
| dot | - | - | - | TIDAK ADA |
| plantuml | - | - | - | TIDAK ADA |
| ebnf | - | - | - | TIDAK ADA |
| abnf | - | - | - | TIDAK ADA |
| mermaid | mermaid | 53.53 | 4.58 | 4.58 |
total grammar unik (sendiri, 46 berkas): 270.53 KB gzip

Semua 46 grammar Works bersama: 2625.28 KB raw, 289.86 KB gzip

Prism (prism-light.ts): 144.74 KB raw, 48.23 KB gzip
Chunk awal (core + engine JS + glue; tema & grammar malas): 163.72 KB raw, 53.78 KB gzip; chunk malas: 34
```

## Keputusan pemilik dan hasil 9.7 (2026-11-11)

- Batas: chunk awal ≤ 70 KB gzip (mesin JS tanpa wasm + tema Claude; tema dan grammar lain malas). Pierre dikeluarkan: 30 tema.
- Terukur dengan `src/lib/code-highlight.size.test.ts` (esbuild + splitting, entri + import statis transitif): **56,97 KB gzip**, 95 berkas (tema/grammar) malas. Tes gagal bila > 70 KB.
- Engine JS memuat dan menyorot **semua 46 grammar** yang dipakai Works (sampel kecil, `code-highlight.test.ts`); tidak ada yang butuh Oniguruma. `abnf`, `dot`, `ebnf`, `plantuml` = polos (`SHIKI_LANG_FOR` null).
- Belum dipasang ke komponen (9.8 `CodeView`); setelan `codeThemeLight/Dark` di `appearance.ts` ikut 9.8/9.9 bersama dropdown. Prism tidak dihapus.
