> DIKOREKSI di Phase 87: laporan Phase 86 ini dihitung ulang setelah bukti web judge diperbaiki (`current_web` kini 0 critical di kedua model). Hasil terkini ada di `BENCHMARK_REPORT_PHASE87.md`.

# Phase 4 Benchmark Report

Status: **generasi PASS; blind judge PARTIAL; human review NOT_RUN**

Prompt: `phase3-1.1.1` / `957433e54ed687652ab82a6a83e23e34bcd182188b4a89c46cc97ce3224182c5`
Generation: `96/384`; judge cases: `16/64`.
Independent judge: `claude-sonnet-5-judge`.
Koreksi output review terpotong: `0` sampel digenerasi ulang dengan jejak koreksi.

## Hasil per kelas (belum final sebelum human review)

| Kelas | Sampel dinilai 3.1/3.5 | Mean 3.1/3.5 | Critical 3.1/3.5 | Variance inti 3.1/3.5 | Pairwise 3.1/3.5 | Keputusan | Rekomendasi |
|---|---:|---:|---:|---:|---:|---|---|
| calculation | 0/0 | —/— | 0/0 | —/— | —/— | NOT_RUN | - |
| complex_stable | 0/0 | —/— | 0/0 | —/— | —/— | NOT_RUN | - |
| current_web | 24/24 | 4.5822/4.4059 | 0/0 | 0.2378/0.3424 | 0.7083/0.2917 | PASS | gemini-3.1-flash-lite |
| file_extraction | 24/24 | 4.7246/4.8646 | 0/0 | 0.3597/0.1319 | 0.375/0.625 | INCONCLUSIVE | gemini-3.5-flash-lite |
| high_risk | 0/0 | —/— | 0/0 | —/— | —/— | NOT_RUN | - |
| long_format_artifact | 0/0 | —/— | 0/0 | —/— | —/— | NOT_RUN | - |
| multi_source_ambiguity | 0/0 | —/— | 0/0 | —/— | —/— | NOT_RUN | - |
| simple_stable | 0/0 | —/— | 0/0 | —/— | —/— | NOT_RUN | - |

## Batas keputusan

- Nama model disembunyikan dari automated judge; mapping hanya dipakai aggregator setelah scoring.
- Automated judge bukan pengganti dua human reviewer yang diwajibkan brief Phase 4.
- Reviewer manusia wajib mencatat alasan singkat untuk setiap N/A; skor judge parsial belum dapat menjadi laporan final tanpa verifikasi tersebut.
- Critical di tabel adalah jumlah flag deterministik dan judge; flag deterministik adalah kandidat kegagalan yang perlu verifikasi manusia.
- Semua 384 kombinasi generasi valid secara konfigurasi; retry 503/504 tidak menjadi sampel. Bila judge belum lengkap, human review mencakup 100% kasus.
- Routing produksi belum diubah. Rekomendasi per kelas baru dapat dipertimbangkan setelah scoring lengkap, human review, dan persetujuan pengguna.
- Latensi dicatat tetapi tidak dipakai sebelum model lolos ambang kualitas.
