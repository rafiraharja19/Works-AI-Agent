# Dependency rentan (temuan audit keamanan.yml)
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-30 (sesi worktree fix-dependency-rentan, Sonnet 5.5)
- Branch / worktree: fix-dependency-rentan di D:\VSCode\Works-AI-Agent\.claude\worktrees\elated-kowalevski-0e0070
- Langkah terakhir selesai: `requirements.lock` dinaikkan; pip-audit 71 -> 0 temuan
- Langkah berikutnya: PR menunggu CI dan izin merge pemilik; paket npm menunggu keputusan pemilik (lihat npm)
- Menunggu: keputusan pemilik (merge PR; kenaikan mayor npm)
- Bahan: asal temuan `docs/status/ci-keamanan.md` (branch fix-ci-keamanan, PR #806)

## Python (dikerjakan)
Versi dipilih = terendah yang menutup semua advisory paket itu (data `fix_versions` pip-audit 2.10.1). Lock dihasilkan ulang dengan `uv pip compile <pin> --generate-hashes --no-deps --python-version 3.14` (cara header lock), hanya 7 baris pin berubah, selebihnya identik.

| Paket | Lama | Baru | Temuan | Catatan |
|---|---|---|---|---|
| pillow | 12.3.0 | 13.0.0 | 42 | MAYOR; satu-satunya versi perbaikan. Dipakai transitif (reportlab, xhtml2pdf, svglib), bukan impor langsung |
| pypdf | 6.19.0 | 6.21.4 | 18 | patch; 6.21.4 menutup advisory terakhir |
| pyasn1 | 0.6.4 | 0.6.5 | 4 | patch |
| soupsieve | 2.10 | 4.0 | 3 | MAYOR; 3.0.2 hanya menutup 2 dari 3, CVE-2026-126190 butuh 4.0.0 |
| certifi | 2026.7.22 | 2026.10.18 | 2 | |
| svglib | 2.3.0 | 2.3.1 | 1 | |
| opentelemetry-api | 1.45.1 | 1.45.2 | 1 | |

Verifikasi: `pip-audit -r requirements.lock --no-deps --disable-pip` -> "No known vulnerabilities found" (sebelumnya 71 di 7 paket). Venv bersih dari lock baru dengan `--require-hashes` terpasang; `uv pip check` bersih. Tes backend (`run_offline_tests.py`, venv dari lock baru, `WORKS_DATA_DIR` sementara): shard 1/2 = 2547 tes, 0 gagal, 9 skip; shard 2/2 = 3028 tes, 0 gagal, 3 skip.

## npm (TIDAK dikerjakan, perlu keputusan pemilik)
`npm audit`: 18 kerentanan, 4 low + 14 moderate, tidak ada high/critical. Semua perbaikan yang ditawarkan npm bertanda `isSemVerMajor` dan sebagian menunjuk versi lebih lama (mis. electron-builder 25.1.0, rehype-katex 1.2.0), jadi `npm audit fix --force` tidak dijalankan.
- katex (low): via rehype-katex, remark-math (direct)
- minimatch (moderate): via electron-builder (direct, juga membawa app-builder-lib, dmg-builder, @electron/universal) dan typescript-eslint (direct)
- postcss-selector-parser (moderate): via @tailwindcss/typography (direct)
Semuanya dev/build-time atau render tertutup; keputusan menaikkan mayor ada pada pemilik.

## Catatan
- Tes dijalankan dengan `WORKS_DATA_DIR` ke folder sementara; DB nyata tidak disentuh.
