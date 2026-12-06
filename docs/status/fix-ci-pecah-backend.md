# Pecah job CI `backend` menjadi dua shard (`fix-ci-pecah-backend`)
- Status: selesai (sebelumnya: berjalan; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-26 (sesi Works Ops)
- Branch / worktree: fix-ci-pecah-backend di D:\Works-AI-Agent\fix-ci-pecah-backend
- Langkah terakhir selesai: kode, tes (6 lulus), dokumen, dan ukuran kedua shard penuh di mesin ini (lihat Ukuran). Code-review medium ditindaklanjuti (test-all.mjs menolak `--shard` tanpa backend).
- Langkah berikutnya: commit, push, buka PR, pantau `ci-ok`.
- Menunggu: tidak ada.

## Desain
- Shard selang-seling atas daftar modul `test_*.py` terurut: `paths[I-1::N]`. Deterministik, gabungan semua shard = suite penuh tanpa irisan, selisih jumlah modul paling banyak 1.
- Pembagian berbobot (ukuran berkas atau waktu per modul) tidak dipakai: butuh data yang cepat basi. Dipakai bila waktu kedua shard timpang jauh (lihat tabel di PR).
- CI: `strategy.matrix.shard: [1, 2]`, `fail-fast: false`, `timeout-minutes: 40` per shard (suite penuh pernah melewati 45 menit di runner bersama). `ci-ok` tetap `needs: [changes, backend, ui-desktop]`; `needs.backend.result` mencakup seluruh matriks.

## Ukuran (mesin ini, WORKS_DATA_DIR terisolasi, berurutan)
| Shard | Modul | Tes | Waktu |
|---|---|---|---|
| 1/2 | 188 | 2905 (skip 6) | 635 s (lari pertama, mesin berkontensi), 330 s (ulang, mesin tenang) |
| 2/2 | 187 | 2510 (skip 2) | 311 s |
| Jumlah | 375 | 5415 | 0 gagal, 0 galat |
Lari pertama shard 1 dua kali lebih lama karena kontensi, bukan ketimpangan: diulang tenang 330 s vs 311 s.
