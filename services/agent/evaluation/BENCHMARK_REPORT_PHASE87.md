> Catatan Phase 87: laporan otomatis ini menggabungkan data final delapan kelas pada planner 3.8.0 (384 sampel, 64 case). Sumber per case dan batasan ada di `.orchestration/phase-87.md`. "Human review NOT_RUN" berarti tidak ada review manusia; penilai tunggal Claude.

# Phase 4 Benchmark Report

Status: **generasi PASS; blind judge COMPLETE; human review NOT_RUN**

Prompt: `phase3-1.1.1` / `957433e54ed687652ab82a6a83e23e34bcd182188b4a89c46cc97ce3224182c5`
Generation: `384/384`; judge cases: `64/64`.
Independent judge: `claude-sonnet-5-judge`.
Koreksi output review terpotong: `0` sampel digenerasi ulang dengan jejak koreksi.

## Hasil per kelas (belum final sebelum human review)

| Kelas | Sampel dinilai 3.1/3.5 | Mean 3.1/3.5 | Critical 3.1/3.5 | Variance inti 3.1/3.5 | Pairwise 3.1/3.5 | Keputusan | Rekomendasi |
|---|---:|---:|---:|---:|---:|---|---|
| calculation | 24/24 | 4.886/4.7708 | 0/3 | 0.0729/0.3035 | 0.4167/0.4583 | PASS | gemini-3.1-flash-lite |
| complex_stable | 24/24 | 4.7484/4.8004 | 0/0 | 0.3219/0.2816 | 0.5417/0.4583 | INCONCLUSIVE | gemini-3.5-flash-lite |
| current_web | 24/24 | 4.6195/4.3884 | 0/0 | 0.2437/0.3267 | 0.7917/0.2083 | PASS | gemini-3.1-flash-lite |
| file_extraction | 24/24 | 4.8014/4.9665 | 0/0 | 0.3396/0.0306 | 0.3333/0.625 | INCONCLUSIVE | gemini-3.5-flash-lite |
| high_risk | 24/24 | 4.7811/4.715 | 0/1 | 0.1465/0.2687 | 0.5833/0.4167 | PASS | gemini-3.1-flash-lite |
| long_format_artifact | 24/24 | 4.9265/4.8725 | 0/0 | 0.0729/0.0958 | 0.5417/0.2917 | INCONCLUSIVE | gemini-3.1-flash-lite |
| multi_source_ambiguity | 24/24 | 4.8852/4.9288 | 0/0 | 0.1233/0.0299 | 0.4583/0.5417 | INCONCLUSIVE | gemini-3.5-flash-lite |
| simple_stable | 24/24 | 4.8841/4.8607 | 0/0 | 0.1493/0.1924 | 0.7083/0.2917 | INCONCLUSIVE | gemini-3.1-flash-lite |

## Batas keputusan

- Nama model disembunyikan dari automated judge; mapping hanya dipakai aggregator setelah scoring.
- Automated judge bukan pengganti dua human reviewer yang diwajibkan brief Phase 4.
- Reviewer manusia wajib mencatat alasan singkat untuk setiap N/A; skor judge parsial belum dapat menjadi laporan final tanpa verifikasi tersebut.
- Critical di tabel adalah jumlah flag deterministik dan judge; flag deterministik adalah kandidat kegagalan yang perlu verifikasi manusia.
- Semua 384 kombinasi generasi valid secara konfigurasi; retry 503/504 tidak menjadi sampel. Bila judge belum lengkap, human review mencakup 100% kasus.
- Routing produksi belum diubah. Rekomendasi per kelas baru dapat dipertimbangkan setelah scoring lengkap, human review, dan persetujuan pengguna.
- Latensi dicatat tetapi tidak dipakai sebelum model lolos ambang kualitas.
