# Status: statistik-aktivitas (36.5, PR #1248)

Berhenti karena batas 3 kali compact (keputusan pemilik 2026-12-29). Sisa satu perbaikan kecil (task_a755cbb171b1).

## Sudah
- PR #1248 hijau di `a0acdf85f`.
- Tes untuk perbaikan sudah ditulis di `apps/ui/src/components/settings/activity-insights.test.tsx` dan **masih merah** (3 gagal, 5 lolos). CI PR akan merah sampai sumber diubah.

## Sisa (tidak ada perubahan lain)
1. `apps/ui/src/components/settings/activity-insights.tsx`: baris di bawah "Automated runs" (sekitar baris 241) menjadi "N failed", hanya `row.kind !== "chat"`; bila 0 "None failed". Hapus `failedOf` (baris 33).
2. `docs/design/mockup-statistik-aktivitas.html` baris 119: teks dan hitungan yang sama.
3. `docs/design/rencana-statistik-aktivitas.md`: catatan singkat cakupan angka itu.
4. Vitest `activity-insights`, `settings-index`, `text-sweep`; typecheck; lint.
5. `npm run build` di apps/ui, lalu dari apps/desktop: `BUKTI_DIR=<tmp> MODES=full,few node test/36-5-activity-interaksi.mjs`. Salin hanya `full-page-*` dan `few-page-*` ke `docs/design/screenshots/statistik-aktivitas/`. PNG `b-*` (gambar mockup) masih memuat teks lama; di luar tugas.
6. `git merge origin/main`, push `HEAD:statistik-aktivitas` (tanpa force), tunggu `ci-ok`, `worker_done`. Jangan merge PR.
