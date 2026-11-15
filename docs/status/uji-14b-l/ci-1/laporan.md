# Laporan CI-1: percepat CI (2026-11-15)

## Pengukuran (6 run PR terakhir, runner self-hosted, `CI_RUNNER=self`)
| Run (branch) | Antre job (dari run dibuat) | Tes backend | Build UI | UI+desktop |
|---|---|---|---|---|
| l4-1-landing | 5–32 dtk | 770 dtk | – | 325 dtk |
| l5-6-webapp-frame-ui | backend 3 mnt, ui 24 mnt | 1270 dtk | 63 dtk | 418 dtk |
| l3-1-pemilih-ikon | backend 8 mnt, ui 38 mnt | 1291 dtk | 64 dtk | 453 dtk |
| l3-4-tool-activity | backend 55 mnt, ui 36 mnt | 690 dtk | 84 dtk | 353 dtk |
| l5-3-baris-delegasi | ui 7 mnt, backend 9 mnt | 1365 dtk | 69 dtk | 375 dtk |
| stage-app-ikon | ui 0, backend 2 mnt | 1593 dtk | 102 dtk | 659 dtk |

Median: tes backend ±1280 dtk (±21 mnt; kisaran 11–27 mnt), UI+desktop ±400 dtk (±7 mnt). Satu-satunya langkah panjang selain dua itu: build UI 1–2 mnt. Waktu habis di **antre** (sampai 55 mnt, karena 4 runner dipakai bersama banyak PR + push main) lalu di tes backend.

Keadaan lain: ada 4 runner online (`LENOVOLOQ15IRX9`, `-2`, `-3`, `-4`), semua label `self-hosted,Windows,X64`. Branch protection dan ruleset tidak bisa dibaca/dibuat (repo privat plan gratis, HTTP 403), jadi tidak ada status check wajib. Variabel repo `CI_RUNNER=self`.

Temuan: `concurrency` lama `cancel-in-progress: true` untuk semua ref, termasuk `main`. Akibatnya run push `main` berurutan saling membatalkan (2 run `cancelled` pada 02:34 dan 02:49).

## Perubahan
- `.github/workflows/ci.yml`
  - Job `changes` (`dorny/paths-filter@v3`, runner yang sama dengan job lain; percobaan pertama di ubuntu-latest gagal start: "recent account payments have failed or your spending limit needs to be increased" — GitHub-hosted tidak tersedia, perlu diketahui pemilik) menentukan lapisan di PR. `backend`: `services/**` + berkas lintas lapisan. `ui`: `apps/**` + berkas lintas lapisan. Lintas lapisan (memicu keduanya): `.github/workflows/**`, `scripts/**`, `package.json`, `package-lock.json`, `apps/ui/src/lib/api.ts`, `apps/desktop/electron-builder.yml`, `services/agent/**/*.json`. Push `main` dan `workflow_dispatch` selalu keduanya.
  - Job `ci-ok` (`if: always()`, shell bash) selalu melapor: gagal bila ada job `failure`/`cancelled`, lulus bila hanya `skipped`.
  - `cancel-in-progress` hanya untuk `pull_request`.
  - Push `main` kini menjalankan tes penuh (smoke lama dihapus).
- `.githooks/pre-push` (opsional, pasang dengan `cp .githooks/pre-push "$(git rev-parse --git-common-dir)/hooks/pre-push"`; tidak memakai `core.hooksPath` agar hook graphify tetap jalan). Bila `apps/ui/` berubah: lint + `design-tokens.test.ts` + `a11y-14-5-a.test.tsx`. Tanpa `node_modules` atau `origin/main`: lewati dengan pesan, exit 0. Diuji: tanpa `node_modules` keluar 0 dengan pesan.

## Median sebelum/sesudah
Sebelum: lihat tabel (PR apa pun: backend ±21 mnt + ui ±7 mnt paralel, ditambah antre). Sesudah: PR UI saja = ±7 mnt dan tanpa slot backend; PR backend saja = ±21 mnt tanpa slot ui; lintas lapisan = sama seperti sebelumnya. Angka sesudah di PR nyata: **belum diukur** (menunggu run PR ini dan PR berikutnya; isi di sini setelah ada).

## Bukti PR percobaan
PR ini sendiri menyentuh `.github/workflows/**` (lintas lapisan), jadi harus memicu `backend` dan `ui-desktop` + `ci-ok`. Terbukti: run 43673529915, job `changes` lulus 11 dtk, `backend` dan `ui-desktop` keduanya terpicu (filter + anchor YAML bekerja). Run pertama: `ci-ok` gagal karena `shell: bash` di runner Windows = stub WSL; diganti step tanpa shell khusus (`if: contains(needs.*.result, ...)` + `exit 1`). Run 43675054639 hijau semua: changes 10 dtk, backend 13m19s, ui-desktop 6m46s, ci-ok 11 dtk.

## Catatan untuk main chat
- Watcher auto-merge harus membedakan `cancelled`/`skipped` dari `failure`; gunakan job `ci-ok` sebagai satu-satunya sinyal.
- PR yang hanya mengubah `docs/**` atau `*.md` akar tetap tidak memicu CI sama sekali (`paths-ignore` lama), jadi `ci-ok` juga tidak ada di PR itu.
- Merge PR ini butuh izin pemilik (perubahan workflow).

## Usulan lanjutan (tidak dikerjakan)
Tes backend (±21 mnt) paling besar: pecah per matrix (2–3 shard `run_offline_tests.py`) memakai lebih banyak runner paralel dari 4 yang ada; efektif hanya bila runner tidak penuh. Retry tes goyah maks 1x tercatat; cache dependensi tidak perlu (venv/node_modules sudah di disk runner).

## Belum/Tidak dicek
- Skip PR UI-saja/backend-saja belum dibuktikan di run nyata (hanya kasus lintas lapisan).
- Median sesudah belum ada. Tidak menyentuh runner, branch protection, `CI_RUNNER`.
