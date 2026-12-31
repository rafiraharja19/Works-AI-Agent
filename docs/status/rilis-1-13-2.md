# Rilis 1.13.2 (persiapan)

- Status: menunggu pemilik (PR persiapan terbuka, jangan merge: menunggu keputusan saran pesan PR #1253 dan hasil build percobaan)
- Branch: `rilis-1-13-2`
- Langkah berikutnya: build percobaan, keputusan saran, merge, tag, unggah dengan izin pemilik

## Isi PR persiapan
Versi 1.13.2, [catatan rilis](../releases/1.13.2.md), PLAN.md, dan status irisan yang sudah digabung. Belum ada build, smoke, tag, atau unggahan.

## Sisa
1. Keputusan saran pesan berikutnya (PR #1253 terbuka). Bila berubah, sunting butir "Suggest next message" di catatan rilis.
2. Build dari worktree (`git-ci-release.md`): `build -w @works/ui`, `bundle:python`, `dist` di `apps/desktop`.
3. Smoke: `test:packaged` dan `test:update-feed` (`WORKS_APP_EXE` = `win-unpacked\Works.exe`). Coba juga pembaruan salinan data 1.13.1 (skema 84).
4. Merge PR (persetujuan pemilik), lalu tag `v1.13.2`.
5. Unggah ke R2 dengan izin pemilik; cocokkan `latest.yml` publik dengan lokal.
