# Fase 25b.18: Token (irisan P3 audit 25b.13)
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi worktree, Sonnet 5.5)
- Branch / worktree: `fase-25b-18-token` di `D:/Works-AI-Agent/fase-25b-18-token`
- Langkah terakhir selesai: merge `main` (termasuk #839); banner dan judul strip memakai `text-foreground`; kontras tint aksen gelap .18 dihitung.
- Langkah berikutnya: tunggu keputusan tint .18, lalu terapkan, ulangi Electron 25b.18 dan 25b.10.
- Menunggu: keputusan atas pasangan di bawah AA (lihat "Tint aksen gelap .18").
- Rencana disetujui: laporan `docs/status/fase-25b-13-audit.md` (branch `fase-25b-13-audit`), baris irisan P3
- Aturan khusus alur: `chat-calc.tsx` milik P2; A2 ditutup (P-2 b).

## Keputusan pemilik (diteruskan main chat, 2026-12-02)
- (a) Latar status gelap tetap .18; teks catatan resep (`chat-artifact-recipe.tsx`) memakai `text-status-info-text`.
- Teks accent di `subagents-section.tsx` diganti dari `text-accent` ke `text-accent-link`.
- Banner "Subagents are turned off" dan judul strip "Suggested by Works" memakai `text-foreground`.
- Tint aksen tema gelap naik .12 menjadi .18 (mengikuti mockup `--bg-accent`), terang tetap .12. Belum diterapkan: menunggu keputusan atas angka di bawah.

## Perubahan
- A6: `styles.css`, empat `--status-*-bg` tema gelap .12 menjadi .18. Terang tetap .12.
- A13: `kit.tsx` (pil `bad`) dan `icon-button.tsx` memakai `bg-status-danger-bg`; `provider-quick-add.tsx` dan `subagents-section.tsx` (dua tempat) memakai `bg-accent/12`.
- `design-tokens.test.ts`: pasangan pil destruktif dan nilai alpha .18/.12 dijaga.

## Kontras WCAG, tema gelap, hitungan token (teks di atas tint yang dikomposit)

| Pasangan | Alpha | `--bg` #1c1c1e | `--card` / `--bg-elev` #2c2c2e | `--bg-elev-2` #3a3a3c | `--pop` #111113 |
|---|---|---|---|---|---|
| success | .12 | 6,77 | 5,51 | 4,55 | 7,69 |
| success | .18 | 5,94 | 4,87 | 4,07 | 6,75 |
| warning | .12 | 6,65 | 5,41 | 4,47 | 7,56 |
| warning | .18 | 5,83 | 4,78 | 4,00 | 6,64 |
| danger | .12 | 5,90 | 4,86 | 4,03 | 6,61 |
| danger | .18 | 5,44 | 4,52 | 3,80 | 6,10 |
| info | .12 | 6,11 | 5,02 | 4,16 | 6,86 |
| info | .18 | 5,63 | 4,66 | 3,91 | 6,33 |
| `--accent-link` di info-bg (catatan resep, sebelum keputusan) | .18 | 5,22 | 4,32 | 3,62 | 5,87 |

- Empat pasangan status lolos AA di atas `--bg` dan `--card`. Di atas `--bg-elev-2` semua gagal di .18; belum diperiksa apakah ada latar status di sana.
- Catatan resep sesudah keputusan (`--status-info-text` di info-bg .18): 5,63 di `--bg`, 4,66 di `--card`.

## Kontras terukur di Electron (latar dikomposit dari seluruh leluhur)

| Elemen | Terang | Gelap |
|---|---|---|
| Callout kuis salah | 5,40 | 5,53 (sama persis dengan mockup) |
| Catatan resep | 5,69 | 5,68 |
| Judul strip "Suggested by Works" (accent .12) | 4,84 | **4,40** |
| Banner "Subagents are turned off" (accent .12) | **4,39** | 5,39 |
| Pilihan provider tercentang (teks utama) | 17,52 | 14,15 |

## Sisa di bawah AA
- Banner terang 4,39:1 dan strip gelap 4,40:1 ditutup dengan `text-foreground`.
- Koreksi: klaim sebelumnya bahwa `text-accent` di tempat itu lebih rendah (3,35 / 3,26) salah. `--color-accent` menunjuk `--accent-link`, jadi `text-accent` dan `text-accent-link` sewarna. Pergantian itu tidak mengubah tampilan, dan latar /8 ke /12 sedikit menurunkan kontras dibanding sebelum PR.

## Tint aksen gelap .18 (hitungan, belum diterapkan)

| Teks | Tint | `--bg` | `--card` | `--bg-elev-2` | `--pop` |
|---|---|---|---|---|---|
| `--accent-link` | .12 `#4da3ff` (sekarang) | 5,37 | 4,38 | 3,62 | 6,08 |
| `--accent-link` | .18 `#4da3ff` | 4,81 | 3,94 | 3,30 | 5,45 |
| `--accent-link` | .18 `#0a84ff` (mockup) | 5,22 | **4,32** | 3,62 | 5,87 |
| `--muted` | .18 `#0a84ff` | 5,18 | 4,57 | 4,04 | 5,57 |
| teks utama | .18 `#0a84ff` | 13,70 | 11,34 | 9,51 | 15,40 |

- Di atas `--card`, teks `--accent-link` gagal AA pada .18 dengan warna tint mana pun. Pada .12 sekarang juga sudah 4,38.

## Beda dengan mockup (bukan milik irisan ini)
- Callout terang: latar aplikasi `rgba(255,59,48,.12)`, mockup `rgba(215,0,21,.12)` (token terang global; sudah dicatat sejak 25b.4). Warna teks sama.
- Di luar temuan, belum diubah: `bg-destructive/15` (`key-import-dialog`, `keys-section`, `local-model-catalog`) dan `bg-accent/8` (`app-sidebar.tsx`, `routes/settings.tsx`).

## Uji
- Guard `design-tokens`, `controls-gate`, `primary-buttons`: 160/160 lulus.
- vitest `src/components/` (termasuk `settings`): 1331/1331 lulus. Typecheck lulus; lint 0 galat (62 peringatan).
- Electron: `node apps/desktop/test/25b-18-token-interaksi.mjs docs/status/komparasi/bukti/fase-25b-18`, 29/29 cek, terang+gelap, 720+1280, `WORKS_DATA_DIR` terisolasi.
- Pil `bad` dan IconButton destruktif tidak difoto (butuh keadaan galat nyata); dijaga `design-tokens.test.ts`.
- Bukti: `docs/status/komparasi/bukti/fase-25b-18/`.
