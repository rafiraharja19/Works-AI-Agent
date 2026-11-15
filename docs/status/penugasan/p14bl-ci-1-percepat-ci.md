# p14bl-ci-1-percepat-ci

- **Judul:** 14b-L CI-1 Percepat CI
- **Branch:** `fase-14b-l-ci-1-percepat-ci`
- **Model / effort:** claude-sonnet-5-5 / high
- **Batch:** 14b-L, setelah semua PR gelombang 3a/3b (559, 560, 561, 564, 565, 566) merge dan sebelum gelombang 3c (keputusan pemilik 2026-11-15)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca: `docs/design/rencana-14b-l-paralel.md` (baris CI-1); `.github/workflows/*`; memori/aturan runner: saklar `CI_RUNNER` (runner self-hosted lokal, hanya pemilik yang menyalakan/mematikan runner).

Kerjakan berurutan:
1. **Ukur dulu (baca saja):** durasi per job dan per langkah dari 5–10 run terakhir (`gh run view <id> --json jobs`), status checks wajib di branch protection, label runner, antrean. Tulis di laporan: di mana waktu habis (antre vs. jalan; backend vs. ui-desktop; langkah terlama).
2. **Path filter** (`dorny/paths-filter` atau `paths`): PR yang hanya menyentuh UI melewati backend, dan sebaliknya. Berkas lintas lapisan (`apps/ui/src/lib/api.ts`, `services/agent/**/*.json`, `apps/desktop/electron-builder.yml`, `scripts/`, `.github/workflows/`) memicu keduanya. Tambah job ringkasan yang selalu melapor, agar status wajib tidak menggantung saat job dilewati.
3. **`concurrency`** dengan `cancel-in-progress` hanya untuk ref PR (bukan `main`).
4. **Hook pre-push** (lint + `design-tokens.test.ts` + `a11y-14-5-a.test.tsx` untuk berkas UI yang berubah); aman bila `node_modules` tidak ada (lewati dengan pesan, jangan gagal).
5. **Mitigasi:**
   - tes penuh tetap jalan di push `main` (atau jadwal malam);
   - satu PR percobaan lintas lapisan membuktikan kedua job terpicu;
   - catat median waktu CI sebelum/sesudah di laporan; bila tidak turun, kembalikan perubahan;
   - catat untuk main chat bahwa watcher auto-merge harus membedakan `cancelled`/`skipped` dari `fail` (skrip watcher ada di luar repo; jangan buat di repo kecuali diminta).
6. **Opsi lanjutan, hanya bila pengukuran menunjukkan perlu:** potong tes backend per matrix, retry tes goyah maksimal 1x dan tercatat, cache dependensi. Tulis usulan di laporan; kerjakan hanya yang jelas membantu.

Selesai bila: laporan `docs/status/uji-14b-l/ci-1/laporan.md` (pengukuran, perubahan, median sebelum/sesudah, bukti PR percobaan, Belum/Tidak dicek); PR terbuka.

Batas: `.github/workflows/**`, hook pre-push (mis. `.githooks/` atau `scripts/`), dokumen. Jangan menyalakan/mematikan runner, mengubah branch protection, atau mengubah `CI_RUNNER`; bila perlu, tulis usulannya untuk pemilik.

**Titik berhenti:** perubahan workflow = gerbang merge. **Izin pemilik wajib sebelum merge PR CI**; laporkan ke main chat setelah PR terbuka. Berhenti juga bila perlu mengubah branch protection atau runner.

Aturan:
- DB nyata dan kunci API pemilik tidak disentuh;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit; push tiap kemajuan; tanpa force push. Bila PR bentrok dengan `main`: `git merge origin/main`, bukan rebase.

**Titik berhenti akhir:** PR terbuka. **Jangan merge.**

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b-L menuju rilis 1.10.0. CI (job `backend` ±18–28 menit dan `ui-desktop`) di runner self-hosted menjadi penghambat utama alur paralel: banyak PR menunggu antrean, tes goyah memicu rerun. Pemilik (2026-11-15) meminta CI dipercepat sebelum gelombang 3c. Main chat (Opus) memeriksa laporan + CI; merge hanya atas izin pemilik. Balas bahasa Indonesia, ringkas.
