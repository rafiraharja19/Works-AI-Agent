# Rilis 1.13.0 (persiapan: versi, catatan rilis; belum build, belum tag, belum terbit)

- Status: PR persiapan rilis siap ditinjau pemilik. **Belum** build, **belum** tag, **belum** terbit ke R2.
- Diperbarui: 2026-12-12
- Branch/worktree: `fase-32-8-rilis-1-13-0`, `D:\Works-AI-Agent\fase-32-8-rilis`
- Dasar: `origin/main` @ `54dff416` (PR #957 merge); tag terakhir `v1.12.4`
- Audit pendamping: [../design/audit-fase-32.md](../design/audit-fase-32.md) (PR terpisah)

## Isi PR ini
- `apps/desktop/package.json` dan `package-lock.json` (entri `apps/desktop`): 1.12.4 menjadi 1.13.0.
- `docs/releases/1.13.0.md`: catatan rilis (Fase 32 rinci, Fase 26 sampai 31 ringkas, migrasi 0080 sampai 0082).
- `docs/PLAN.md`: baris Fase 32 selesai, baris Fase 31 selesai.

## Langkah terbit yang tersisa (dikerjakan Works Ops setelah pemilik setuju)
1. Pemilik meninjau audit Fase 32 dan PR ini, lalu memutuskan temuan sedang `S1` (keadaan view-only di halaman jarak jauh) dan `S2` (syarat Brave soal penyimpanan hasil): perbaiki dulu atau terbit dengan catatan batasan.
2. Merge PR audit dan PR rilis ke `main` (`gh pr merge --merge`, hanya dengan persetujuan pemilik). `ci-ok` harus hijau.
3. Di worktree rilis baru dari `main` terbaru: pasang junction `node_modules` dan `services/agent/.venv` (atau `npm ci` dan venv sendiri), lalu build installer dari `apps/desktop` sesuai [../contracts/git-ci-release.md](../contracts/git-ci-release.md). Hasil: `Works-Setup-1.13.0.exe`, `.blockmap`, `latest.yml`.
4. Uji paket: `npm run test:packaged` dan `npm run test:update-feed`. **Jangan** jalankan `test:installed` (menyentuh data pengguna).
5. Catat ukuran, SHA-256, dan SHA-512 berkas di dokumen ini (format seperti `rilis-1-12-4.md`).
6. Beri tag `v1.13.0` pada commit merge rilis dan dorong tag. Jangan hapus atau timpa tag.
7. Terbitkan dari `apps/desktop`: `node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/`. Perlu kredensial R2 milik Works Ops.
8. Verifikasi `latest.yml` publik: `version: 1.13.0`, `path` dan `sha512` cocok dengan installer. Uji pembaruan otomatis dari 1.12.4 di mesin pemilik.
9. Perbarui dokumen ini menjadi "selesai" dengan hasil build dan uji.

## Kebutuhan
- Izin pemilik untuk merge dan terbit; kredensial R2 (Works Ops).
- Installer tidak ditandatangani (SmartScreen); sama seperti rilis sebelumnya.
- Cadangan `%APPDATA%\Works\works.db` disarankan sebelum pengujian pembaruan di mesin pemilik karena ada migrasi 0080 sampai 0082.

## Keputusan pemilik 2026-12-12 (item 139)
- **S2 (Brave):** risiko syarat layanan diterima; rincian dan syarat tinjau ulang di [fase-32-5-brave-search.md](fase-32-5-brave-search.md).
- **S1 (view-only di halaman remote):** dijadikan irisan lanjutan **setelah** rilis 1.13.0 (ukuran S-s): teks dan tombol nonaktif untuk perangkat tanpa izin. Tidak dikerjakan sebelum rilis; tidak ada baris baru di `PLAN.md`.

## Tidak dilakukan
- Tidak ada build, tag, atau `publish-update.mjs` di sesi ini.
- Tidak ada perubahan kode produk. `THIRD_PARTY_NOTICES` tidak diubah; temuan rendah `R10` (tautan sumber MPL-2.0 untuk pywebpush dan py-vapid) tercatat di audit.
