# Fase 32.8: audit Fase 32 dan persiapan rilis 1.13.0

- Status: audit selesai, PR audit dan PR persiapan rilis terbuka, menunggu tinjauan pemilik. Belum ada build, tag, atau penerbitan.
- Diperbarui: 2026-12-12
- Branch audit: `fase-32-8-audit-rilis`; branch rilis: `fase-32-8-rilis-1-13-0` (PR #958)
- Hasil audit: [../design/audit-fase-32.md](../design/audit-fase-32.md). Temuan: 0 kritis, 0 tinggi, 2 sedang (`S1` keadaan view-only di halaman jarak jauh, `S2` syarat Brave soal penyimpanan hasil), 10 rendah (`R1` sampai `R10`).

## Langkah terbit yang tersisa (Works Ops, setelah pemilik setuju)
Rincian dan kebutuhan ada di [rilis-1-13-0.md](rilis-1-13-0.md). Ringkasnya:
1. Pemilik memutuskan `S1` dan `S2` (perbaiki dulu atau terbit dengan catatan batasan), lalu menyetujui kedua PR.
2. Merge PR audit dan PR #958 ke `main`; `ci-ok` hijau.
3. Build installer dari `apps/desktop` (`Works-Setup-1.13.0.exe`, `.blockmap`, `latest.yml`); uji `test:packaged` dan `test:update-feed`, bukan `test:installed`.
4. Tag `v1.13.0` pada commit merge rilis.
5. `node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/` dari `apps/desktop` (kredensial R2 Works Ops).
6. Verifikasi `latest.yml` publik dan auto-update dari 1.12.4; catat hasil di `rilis-1-13-0.md`.

## Tidak dilakukan
Tidak ada perubahan kode produk, build, tag, atau `publish-update.mjs`. Temuan tidak diperbaiki; usulan irisan ada di bagian akhir audit.
