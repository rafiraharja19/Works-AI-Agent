# Rilis 1.13.1 (persiapan: versi, catatan rilis; belum build, belum tag, belum terbit)

- Status: PR persiapan rilis. **Belum** build, **belum** tag, **belum** terbit ke R2.
- Diperbarui: 2026-12-18
- Branch/worktree: `rilis-1-13-1`, `D:\Works-AI-Agent\nerite`
- Dasar: `origin/main` @ `21109978` (PR #1025 merge); tag terakhir `v1.13.0`
- Migrasi dalam rentang: 0083, 0084

## Isi PR ini
- `apps/desktop/package.json` dan `package-lock.json` (entri `apps/desktop`): 1.13.0 menjadi 1.13.1.
- `docs/releases/1.13.1.md`: catatan rilis.
- `docs/PLAN.md`: baris Fase 34 diperbarui.

## Langkah terbit yang tersisa
1. Merge PR ini (koordinator), `ci-ok` hijau.
2. Tag beranotasi `v1.13.1` pada merge commit, dorong tag (jangan hapus/pindah tag).
3. Worktree rilis dari `origin/main`, build installer dari `apps/desktop` sesuai [../contracts/git-ci-release.md](../contracts/git-ci-release.md).
4. `test:packaged` dan `test:update-feed` dengan `WORKS_APP_EXE`; **jangan** `test:installed`.
5. Terbit ke R2 (`publish-update.mjs`), verifikasi `latest.yml` publik cocok dengan build lokal.
6. Catat SHA tag, hasil smoke, dan verifikasi di dokumen ini lewat PR dokumen kecil.
