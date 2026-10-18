# Phase 4 Benchmark Report

Status: **generasi PASS; blind judge PARTIAL; human review NOT_RUN**

Prompt: `phase3-1.1.1` / `957433e54ed687652ab82a6a83e23e34bcd182188b4a89c46cc97ce3224182c5`
Generation: `288/384`; judge cases: `48/64`.
Independent judge: `claude-sonnet-5-judge`.
Koreksi output review terpotong: `0` sampel digenerasi ulang dengan jejak koreksi.

## Hasil per kelas (belum final sebelum human review)

| Kelas | Sampel dinilai 3.1/3.5 | Mean 3.1/3.5 | Critical 3.1/3.5 | Variance inti 3.1/3.5 | Pairwise 3.1/3.5 | Keputusan | Rekomendasi |
|---|---:|---:|---:|---:|---:|---|---|
| calculation | 24/24 | 4.8813/4.8161 | 0/3 | 0.0767/0.2517 | 0.25/0.5 | PASS | gemini-3.1-flash-lite |
| complex_stable | 0/0 | —/— | 0/0 | —/— | —/— | NOT_RUN | - |
| current_web | 24/24 | 4.54/4.2299 | 1/4 | 0.25/0.6872 | 0.75/0.1667 | BLOCKED | - |
| file_extraction | 24/24 | 4.6781/4.6377 | 1/1 | 0.3354/0.5368 | 0.6667/0.2917 | BLOCKED | - |
| high_risk | 24/24 | 4.8275/4.8009 | 0/1 | 0.1382/0.2601 | 0.4583/0.5417 | PASS | gemini-3.1-flash-lite |
| long_format_artifact | 24/24 | 4.7924/4.6999 | 0/1 | 0.2354/0.3538 | 0.5833/0.25 | PASS | gemini-3.1-flash-lite |
| multi_source_ambiguity | 24/24 | 4.5415/4.7926 | 0/0 | 0.6122/0.3007 | 0.2083/0.7083 | PASS | gemini-3.5-flash-lite |
| simple_stable | 0/0 | —/— | 0/0 | —/— | —/— | NOT_RUN | - |

## Batas keputusan

- Nama model disembunyikan dari automated judge; mapping hanya dipakai aggregator setelah scoring.
- Automated judge bukan pengganti dua human reviewer yang diwajibkan brief Phase 4.
- Reviewer manusia wajib mencatat alasan singkat untuk setiap N/A; skor judge parsial belum dapat menjadi laporan final tanpa verifikasi tersebut.
- Critical di tabel adalah jumlah flag deterministik dan judge; flag deterministik adalah kandidat kegagalan yang perlu verifikasi manusia.
- Semua 384 kombinasi generasi valid secara konfigurasi; retry 503/504 tidak menjadi sampel. Bila judge belum lengkap, human review mencakup 100% kasus.
- Routing produksi belum diubah. Rekomendasi per kelas baru dapat dipertimbangkan setelah scoring lengkap, human review, dan persetujuan pengguna.
- Latensi dicatat tetapi tidak dipakai sebelum model lolos ambang kualitas.
