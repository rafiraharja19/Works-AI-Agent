# Rencana L8 end-to-end: 2 jalur + cabang integrasi

Disetujui pemilik 2026-11-16 ("Ya, mulai L8"; pilihan: cabang integrasi, 2 sesi tetap, `localeCompare` → `"en"`). Alur sama dengan [rencana-3c-jalur.md](rencana-3c-jalur.md).

## Alur
1. Semua PR sub-fase L8 ber-base **`fase-14b-l8-integrasi`** (dibuat dari `main` `5c2fb4e4` + dokumen ini).
2. Main chat me-merge PR ke cabang integrasi begitu `ci-ok` pass.
3. Setelah semua antrean selesai dan CI hijau: pemilik meninjau dan merevisi → revisi dikerjakan → satu PR `fase-14b-l8-integrasi` → `main`, di-merge hanya atas izin pemilik.
4. **Keputusan** di tengah jalan: pilih opsi rekomendasi (paling dekat rencana, cakupan paling sempit), catat di `docs/status/keputusan-l8/<id>.md` (satu berkas per sub-fase) dengan tangkapan layar bila visual. Berhenti dan lapor hanya bila keputusan bisa merusak data atau keamanan, atau bila tugas ternyata terlalu besar.
5. **2 sesi tetap** mengerjakan antreannya berurutan (pengecualian "satu sesi = satu sub-fase" disetujui pemilik untuk alur ini). Laporan per sub-fase: `docs/status/uji-14b-l/<id>/laporan.md`.

## Aturan per sub-fase
Sama dengan [rencana-3c-jalur.md](rencana-3c-jalur.md) §"Aturan per sub-fase", dengan base `fase-14b-l8-integrasi`:
- Mulai: `git fetch origin && git checkout -b fase-14b-<id>-<slug> origin/fase-14b-l8-integrasi`.
- Uji bertahap wajib: per berkas, lalu vitest per folder `--maxWorkers=2` satu per satu; suite penuh = CI. Electron per skenario, satu jendela, terang + gelap 1280. Maks. 2 sesi uji Electron bersamaan.
- Sebelum push: `design-tokens.test.ts`, `motion.test.ts`, `npm run typecheck`, `npm run lint` (apps/ui).
- PR `--base fase-14b-l8-integrasi`, judul `14b-L <id>: ...`. Tunggu `gh pr checks <N> --watch --interval 60`; gagal → perbaiki akar (tes tidak dilonggarkan). Hijau → laporkan "PR N hijau" dan tunggu "lanjut" dari main chat.
- Jangan merge sendiri, jangan push ke `main`, tanpa force push; bentrok → `git merge origin/fase-14b-l8-integrasi`.
- DB nyata dan kunci API pemilik tidak disentuh. Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

## Antrean jalur

| Jalur | Antrean (berurutan) |
|---|---|
| K Kebersihan token | L8.1 → L8.3 → L8.2 → L8.4 |
| I Perataan i18n | L8.5 → (tunggu semua K merge) → L8.6a → L8.6b → L8.6c → L8.6d → L8.6e → L8.7 → L8.8 |

### Jalur K (sumber: [rencana-14b-19-kebersihan-token.md](rencana-14b-19-kebersihan-token.md) §19c, §19e, §19d; [rencana-14b.md](rencana-14b.md) N14b-35)
- **L8.1 Pesan lint radius + komentar font (19c).** `eslint.config.js` pesan radius sesuai token di `styles.css` (hitung ulang nilai token; jangan salin angka rencana mentah); komentar font basi di `styles.css`; tes ringan di `design-tokens.test.ts` yang menegaskan pesan cocok dengan token.
- **L8.3 Tautan markdown tema gelap → token `accent-link` (N14b-35).** Selesai bila kontras tautan terhadap latar chat gelap ≥ 4,5:1 (diukur dari warna yang dirender di Electron) dan terang tidak turun; tes token.
- **L8.2 Skenario sapuan `kontras-render` (19e).** Di `apps/desktop/test/ui-sweep-scenarios.mjs`: warna teks + latar efektif dinormalkan ke sRGB lewat canvas (oklab, color-mix, alfa), komposisi leluhur; ambang 4,5:1 / 3:1; pengecualian beralasan di `ui-sweep-known.json`; uji alat sendiri (warna oklab dengan rasio diketahui). Alat ukur, belum gerbang CI. Temuan kontras baru dicatat, tidak diperbaiki di sini kecuali satu baris token yang jelas.
- **L8.4 Penutup dokumen (19d).** Koreksi laporan uji 2026-11-03 (T6-6 selesai, T6-7 → 17f, T6-8 → L8.2), `komparasi/14b-6.md` (baris (d), angka z), tutup N14b-23 di `rencana-14b.md` dan `status/fase-14b.md`. Dokumen saja; jalankan `test_docs_sync`.

### Jalur I (sumber: [rencana-14b-18-perataan-i18n.md](rencana-14b-18-perataan-i18n.md); ikuti §3 aturan per kasus dan §7 risiko)
- **L8.5 Persiapan (18a).** Hitung ulang angka §2; skrip potret teks `apps/ui/test/potret-teks.mjs` (Electron nyata, terang, semua route + dialog + menu utama, seed tetap) → `docs/design/potret-teks/sebelum.json`, dijalankan dua kali harus identik; hapus kunci mati; inventaris kasus tangan di laporan. Potret `sebelum.json` final diambil ulang **setelah semua jalur K merge** (L8.3 mengubah warna, bukan teks, tapi ambil dari kode terakhir).
- **L8.6a–e Codemod (18b),** satu PR per kelompok folder sesuai §4 18b, berurutan. Skrip `apps/ui/scripts/flatten-i18n.mjs` diuji pada fixture tiap kasus dulu (di PR L8.6a). Tiap PR: potret teks layar yang disentuh, selisih nol.
- **L8.7 Kasus tangan (18c).** Termasuk keputusan pemilik: `chat-artifact-table.tsx` `localeCompare(b, "id")` → `"en"` (urutan boleh berubah; catat di keputusan).
- **L8.8 Hapus lapisan + gerbang (18d).** Hapus `lib/i18n.tsx`, lint `no-restricted-imports`/`no-restricted-syntax` + mutasi tangan, potret sesudah = sebelum (selisih nol, kecuali urutan tabel dari L8.7 bila terlihat), dokumen (6f selesai, N14b-22 ditutup).
- Selama L8.6–L8.8 jalur K sudah selesai, jadi tidak ada PR UI lain di integrasi.

## Selesai bila
Semua antrean merge ke `fase-14b-l8-integrasi`, potret teks sebelum = sesudah, CI hijau pada PR integrasi → `main` (draf), `docs/status/keputusan-l8/` lengkap. Lalu berhenti untuk revisi pemilik.
