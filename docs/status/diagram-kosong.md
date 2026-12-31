# Diagram di chat tampil kosong

- Status: menunggu pemilik
- Diperbarui: 2026-12-31 (Orca task_ca371c804e72, dispatch ctx_f574d80c7de4, Claude Sonnet 5.6)
- Branch / worktree: `diagram-kosong` di `D:/Works-AI-Agent/soul-panjang`
- Langkah terakhir selesai: penyelidikan kegagalan 25b.7, uji geser
- Langkah berikutnya: PR dan `ci-ok`; merge hanya sesudah pemilik menyetujui gambar
- Menunggu: persetujuan gambar pemilik
- Bahan: [screenshots/diagram-kosong](../design/screenshots/diagram-kosong/), `apps/desktop/test/diagram-kosong-interaksi.mjs`
- Aturan khusus alur: JANGAN merge; `node_modules` adalah junction; satu Electron pada satu waktu

## Akar masalah

Saat reduced motion, `styles.css` memberi semua elemen `transition-duration: 0.01ms`. Mermaid menulis gaya di div sementara `#d<id>` lalu langsung mengukur, sehingga ukuran lama yang terbaca dan viewBox salah (flowchart LR kecil: SVG 847x390 di bingkai 750x420). Perbaikan: matikan `transition-property` di div ukur itu saja. Diagram tinggi dan lebar tetap bergulir di dalam kartu 420 px (desain lama, tidak diubah).

## Verifikasi

- Vitest `chat-artifact-diagram.test.tsx`: gagal 1 sebelum perbaikan, 12 lulus sesudahnya.
- `typecheck` dan `lint` UI: exit 0 (100 peringatan lint lama).
- `diagram-kosong-interaksi.mjs after`: 138/138 lulus, exit 0. Sebelum perbaikan, dengan reduced motion (terang): 18/37 gagal.
- Geser: roda/scroll menggeser diagram lebar (182 px), seret mouse tidak (0 px). Seret-untuk-geser memang tidak pernah ada di komponen.

## Regresi 25b.7 (diselidiki 2026-12-31)

Kesimpulan: 8 cek jarak node ke kontrol zoom gagal karena diukur sebelum diagram mapan, bukan karena aturan baru. Ruang bawah kanvas diisi `ResizeObserver` sesudah sebuah frame; jendela Electron yang tertutup (`visibilityState: hidden`) tidak menghasilkan frame. Skrip ini tidak memakai reduced motion, jadi aturan baru tidak berlaku di dalamnya.

Bukti: callback `ResizeObserver` ditunda 15 s dengan aturan dicabut memunculkan ke-8 kegagalan (7 di kartu dengan angka sama persis dengan run awal, lalu panel). Run awal sendiri tidak mencatat `visibilityState`.

Run awal (sebelum penyelidikan): 10 gagal dengan aturan (radius, 8 cek jarak, 1 cek hover), 1 gagal tanpa aturan (radius).

| Run | Skrip | Aturan | Hasil | Cek gagal |
|---|---|---|---|---|
| A | lama + catatan | ada | berhenti di tengah, exit 1 | empat kartu diagram tampil; light-1280: Fit to screen hanya di kaki diagram tinggi; light-1280: keadaan gagal; lalu TypeError |
| B | lama + catatan | ada | 88 lulus, exit 1 (EPERM) | tidak ada |
| C | lama + catatan | ada | 77 lulus, berhenti, exit 1 | panel: tanpa bingkai, aksi Copy, ⋯, layar penuh, zoom; lalu TypeError |
| D | lama + catatan | dicabut | 88/88, exit 0 | tidak ada |
| E | lama + catatan | dicabut | 88/88, exit 0 | tidak ada |
| F, G, H | baru (menunggu mapan) | ada | 88/88, exit 0 | tidak ada |
| I | baru | dicabut | 85 lulus, exit 1 | light-1280: keadaan gagal; zoom in lewat klik memperbesar diagram; reset zoom lewat Enter |
| J | baru | dicabut | 88/88, exit 1 (EPERM) | tidak ada |

Perubahan skrip: menunggu ruang bawah kanvas sama dengan tinggi kontrol zoom sebelum mengukur (syarat lulus tidak berubah; skrip juga meminta satu tangkapan 1 px agar jendela tertutup tetap menghasilkan frame). Pada run dengan callback ditunda, skrip baru meluluskan 12/12 cek kartu dan cek panel. Harapan radius layar penuh diubah 12 ke 16 px sesuai `works-design.md` (keputusan 2026-12-10).

Belum diperbaiki (di luar tugas): kegagalan acak lain di run A, C, I (muncul dengan dan tanpa aturan); `test/mockup-ukur.mjs:53` `rmSync` profil Edge kadang EPERM dan membuat exit 1 walau semua cek lulus.
