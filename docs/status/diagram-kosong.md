# Diagram di chat tampil kosong

- Status: menunggu pemilik
- Diperbarui: 2026-12-31 (Orca task_132e948d9023, dispatch ctx_c0e6f7a7fc2d, Claude Sonnet 5.6)
- Branch / worktree: `diagram-kosong` di `D:/Works-AI-Agent/soul-panjang`
- Langkah terakhir selesai: perbaikan, tes, bukti Electron, screenshot
- Langkah berikutnya: PR dan `ci-ok`; merge hanya sesudah pemilik menyetujui gambar
- Menunggu: persetujuan gambar pemilik
- Bahan: [screenshots/diagram-kosong](../design/screenshots/diagram-kosong/), `apps/desktop/test/diagram-kosong-interaksi.mjs`
- Aturan khusus alur: JANGAN merge; `node_modules` adalah junction; satu Electron pada satu waktu

## Akar masalah

Saat reduced motion, `styles.css` memberi semua elemen `transition-duration: 0.01ms`. Mermaid menulis gaya di div sementara `#d<id>` lalu langsung mengukur, sehingga ukuran lama yang terbaca dan viewBox salah (flowchart LR kecil: SVG 847x390 di bingkai 750x420). Perbaikan: matikan `transition-property` di div ukur itu saja. Diagram tinggi dan lebar tetap bergulir di dalam kartu 420 px (desain lama, tidak diubah).

## Verifikasi

- Vitest `chat-artifact-diagram.test.tsx`: gagal 1 sebelum perbaikan, 12 lulus sesudahnya.
- `typecheck` dan `lint` UI: exit 0 (100 peringatan lint lama).
- `diagram-kosong-interaksi.mjs after`: 137/137 lulus. Sebelum perbaikan, dengan reduced motion (terang): 18/37 gagal.
- Regresi `25b-7-diagram-interaksi.mjs` (88 cek), semua selesai tetapi exit 1:
  - tanpa aturan baru (dicabut dari CSS hasil build): 1 gagal, radius layar penuh 16 px lawan harapan 12 px (lama);
  - dengan perbaikan, run 1: 10 gagal (radius itu, 8 cek jarak node ke kontrol zoom, 1 cek hover);
  - dengan perbaikan, run 2: 2 gagal (radius itu, dan "keadaan gagal" yang masih memuat spinner saat diukur).
  - Gagal di run 1 tidak muncul lagi di run 2, jadi dianggap flaky.
