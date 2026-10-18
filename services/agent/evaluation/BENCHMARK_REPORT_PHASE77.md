# Phase 4 Benchmark Report

Status: **generasi PASS; blind judge PARTIAL; human review NOT_RUN**

Prompt: `phase3-1.1.1` / `957433e54ed687652ab82a6a83e23e34bcd182188b4a89c46cc97ce3224182c5`
Generation: `384/384`; judge cases: `48/64`.
Independent judge: `claude-sonnet-5-judge`.
Koreksi output review terpotong: `0` sampel digenerasi ulang dengan jejak koreksi.

## Hasil per kelas (belum final sebelum human review)

| Kelas | Sampel dinilai 3.1/3.5 | Mean 3.1/3.5 | Critical 3.1/3.5 | Variance inti 3.1/3.5 | Pairwise 3.1/3.5 | Keputusan | Rekomendasi |
|---|---:|---:|---:|---:|---:|---|---|
| calculation | 24/24 | 4.7876/4.8422 | 2/2 | 0.2253/0.1233 | 0.375/0.4167 | BLOCKED | - |
| complex_stable | 24/24 | 4.8044/4.7909 | 0/0 | 0.2247/0.1656 | 0.25/0.6667 | INCONCLUSIVE | gemini-3.5-flash-lite |
| current_web | 24/24 | 4.4764/4.4347 | 1/0 | 0.2733/0.3069 | 0.5833/0.3333 | BLOCKED | - |
| file_extraction | 0/0 | —/— | 2/1 | —/— | —/— | NOT_RUN | - |
| high_risk | 0/0 | —/— | 4/4 | —/— | —/— | NOT_RUN | - |
| long_format_artifact | 24/24 | 4.7113/4.6646 | 1/0 | 0.2837/0.3677 | 0.5833/0.25 | PASS | gemini-3.5-flash-lite |
| multi_source_ambiguity | 24/24 | 4.4504/4.5732 | 0/1 | 0.508/0.458 | 0.2917/0.7083 | PASS | gemini-3.1-flash-lite |
| simple_stable | 24/24 | 4.8691/4.7143 | 2/0 | 0.1622/0.299 | 0.4583/0.2083 | PASS | gemini-3.5-flash-lite |

## Batas keputusan

- Nama model disembunyikan dari automated judge; mapping hanya dipakai aggregator setelah scoring.
- Automated judge bukan pengganti dua human reviewer yang diwajibkan brief Phase 4.
- Reviewer manusia wajib mencatat alasan singkat untuk setiap N/A; skor judge parsial belum dapat menjadi laporan final tanpa verifikasi tersebut.
- Critical di tabel adalah jumlah flag deterministik dan judge; flag deterministik adalah kandidat kegagalan yang perlu verifikasi manusia.
- Semua 384 kombinasi generasi valid secara konfigurasi; retry 503/504 tidak menjadi sampel. Bila judge belum lengkap, human review mencakup 100% kasus.
- Routing produksi belum diubah. Rekomendasi per kelas baru dapat dipertimbangkan setelah scoring lengkap, human review, dan persetujuan pengguna.
- Latensi dicatat tetapi tidak dipakai sebelum model lolos ambang kualitas.
