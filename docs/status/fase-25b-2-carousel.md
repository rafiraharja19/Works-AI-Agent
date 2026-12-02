# Fase 25b.2 Carousel dan rekomendasi
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 13:40 WIB (sesi c833388c, Sonnet 5.5)
- Branch / worktree: fase-25b-2-carousel di D:\Works-AI-Agent\fase-25b-2-carousel
- Langkah terakhir selesai: komponen disamakan dengan mockup; vitest, typecheck, lint, uji Electron (61 cek) lulus; PR ke main dibuka
- Langkah berikutnya: CI hijau, lalu merge dengan izin pemilik
- Menunggu: izin merge
- Rencana disetujui: docs/design/rencana-fase-25-34.md (baris 25b.2)
- Bahan: docs/status/komparasi/bukti/fase-25b-2/ (tangkapan aplikasi, mockup-*.png, hasil-25b-2.json)
- Aturan khusus alur: komponen/token bersama tidak diubah; selisihnya dicatat di sini

## Catatan
- Uji Electron: `node apps/desktop/test/25b-2-carousel-interaksi.mjs docs/status/komparasi/bukti/fase-25b-2` (butuh `npm run build -w @works/ui`). Terang dan gelap, lebar 1280 dan 720, panah papan ketik, centang/lepas (klik dan Space). Electron dijalankan dengan flag anti-throttling; tanpa itu animasi Embla bisa berhenti di tengah saat jendela tidak fokus.
- Centang checklist hanya state lokal: hilang saat chat dimuat ulang (tanpa perubahan backend/data artefak).

## Selisih dari mockup (diputuskan pemilik 2026-12-02: pertahankan app)
| Bagian | Mockup | Aplikasi | Sumber |
|---|---|---|---|
| Tinggi baris meta, judul, deskripsi | 17,4 / 21,8 | 16,8 / 21 | token line-height |
| Baris checklist | tinggi 20,3, jarak 8 | tinggi 32, baris menempel (min-h-8 py-1) | `Checkbox` bersama |
| Kotak centang | native, radius 0 | 16×16, radius 4 | `Checkbox` bersama |
| Save as task, Visit | 26,8 / 13px / 400 / latar putih | 28 / 12px / 600 / bg-surface-2; 40px di bawah 768 | `Button` sm |
| Tombol ← → | latar polos, 28 | bg-surface-2, ikon lucide; 40px di bawah 768 (kaki 60,8, bukan 49) | `IconButton` |
| Posisi "N of M" dan → | | geser 3,2px di 1280 (font), 12–15px di 720 (target sentuh) | font, `IconButton` |
| Latar peringatan | alpha 0,16 | alpha 0,12 | token `--status-warning-bg` |
| Blok kode | 12px, padding 10, latar surface, tanpa nomor | 13px, padding 8, latar tema kode, nomor baris mengikuti pengaturan | `CodeView` bersama + pengaturan pengguna (radius 8 sama) |

Selisih lain yang tidak diukur:
- Peringatan memakai kelas token langsung; belum ada komponen `Callout` bersama.
- Label aksesibel tombol tetap "Back"/"Next" (mockup "Previous"), sesuai kriteria "label tombol tetap".
- Tinggi viewport carousel mengikuti slide tertinggi.
- Slide yang tidak aktif diberi `inert` agar tidak bisa difokus.
