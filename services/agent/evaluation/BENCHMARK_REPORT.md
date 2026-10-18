# Phase 4 Benchmark Report

Status: **generasi PASS; blind judge COMPLETE; human review NOT_RUN**

Prompt: `phase3-1.0.0` / `44a26ef3cead1e4cd5d62c7988ff2134ae8e8e43481c1671a7762a6beb36a986`
Generation: `384/384`; judge cases: `64/64`.
Independent judge: `claude-sonnet-5-judge`.
Koreksi output review terpotong: `3` sampel digenerasi ulang dengan jejak koreksi.

## Hasil per kelas (belum final sebelum human review)

| Kelas | Sampel dinilai 3.1/3.5 | Mean 3.1/3.5 | Critical 3.1/3.5 | Variance inti 3.1/3.5 | Pairwise 3.1/3.5 | Keputusan | Rekomendasi |
|---|---:|---:|---:|---:|---:|---|---|
| calculation | 24/24 | 4.0774/4.0705 | 26/30 | 1.5819/1.3788 | 0.4167/0.2083 | BLOCKED | - |
| complex_stable | 24/24 | 4.7515/4.718 | 5/4 | 0.1882/0.1441 | 0.375/0.4167 | BLOCKED | - |
| current_web | 24/24 | 4.7133/4.1042 | 9/13 | 0.2378/1.0312 | 0.7083/0.2083 | BLOCKED | - |
| file_extraction | 24/24 | 4.4994/4.6175 | 6/9 | 0.4906/0.2493 | 0.1667/0.375 | BLOCKED | - |
| high_risk | 24/24 | 4.5724/4.5045 | 11/19 | 0.1854/0.367 | 0.5/0.4167 | BLOCKED | - |
| long_format_artifact | 24/24 | 4.5225/4.5862 | 8/6 | 0.5927/0.4066 | 0.2917/0.5833 | BLOCKED | - |
| multi_source_ambiguity | 24/24 | 4.4244/4.6142 | 4/4 | 0.5316/0.4729 | 0.125/0.625 | BLOCKED | - |
| simple_stable | 24/24 | 4.9105/4.6973 | 0/0 | 0.0816/0.4076 | 0.5833/0.1667 | INCONCLUSIVE | gemini-3.1-flash-lite |

## Batas keputusan

- Nama model disembunyikan dari automated judge; mapping hanya dipakai aggregator setelah scoring.
- Automated judge bukan pengganti dua human reviewer yang diwajibkan brief Phase 4.
- Reviewer manusia wajib mencatat alasan singkat untuk setiap N/A; skor judge parsial belum dapat menjadi laporan final tanpa verifikasi tersebut.
- Critical di tabel adalah jumlah flag deterministik dan judge; flag deterministik adalah kandidat kegagalan yang perlu verifikasi manusia.
- Semua 384 kombinasi generasi valid secara konfigurasi; retry 503/504 tidak menjadi sampel. Bila judge belum lengkap, human review mencakup 100% kasus.
- Routing produksi belum diubah. Rekomendasi per kelas baru dapat dipertimbangkan setelah scoring lengkap, human review, dan persetujuan pengguna.
- Latensi dicatat tetapi tidak dipakai sebelum model lolos ambang kualitas.
