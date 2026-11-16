# L9.2 Sapuan penuh: rencana kecil (belum dijalankan)

Definisi: `docs/design/rencana-14b-lanjutan.md` §L9.2: `--scope all`, semua lebar, tema, skala, `--fullscreen`. Selesai bila `ui-sweep-known.json` kosong; bukti di `docs/status/komparasi/bukti/`. Dimulai hanya setelah main chat mengirim "mulai L9.2" (setelah L8.8 merge). Base `origin/fase-14b-l8-integrasi`, PR ke integrasi.

## Keadaan sekarang (dibaca dari kode, Electron belum dijalankan)
- `apps/desktop/test/ui-sweep-known.json` tidak berisi entri kegagalan dikenal. Isinya dua entri `kind: "kontras-pengecualian"` (nonaktif, dekoratif) dari L8.2; itu daftar pengecualian alat kontras, bukan kegagalan, dan `ui-sweep.mjs` mengabaikannya saat membandingkan. Jadi syarat "kosong" sudah terpenuhi untuk kegagalan dikenal; yang harus dibuktikan: sapuan penuh menghasilkan 0 kegagalan baru, tanpa entri baru.
- Tier `full` = lebar 600–2400 langkah 40 (46 lebar), tema terang + gelap, skala 1 dan 1,25, semua skenario kecuali `kontras-render:*` (tier `kontras`). `--fullscreen` mengukur ukuran jendela nyata (lebar 0). `--strict-known` membuat entri basi gagal.
- `kontras-render:*` bukan bagian `--tier full`; dijalankan terpisah (`--tier kontras`), temuannya ukuran (dicatat L8.2: `accent-link` di atas tint `accent/12`, 3,6–4,4:1). Rekomendasi: L9.2 menjalankannya dan mencatat; perbaikan token itu keputusan visual → `keputusan-l8/l9-2.md`.

## Cara menjalankan bertahap (satu jendela Electron, tanpa `--scope all` sekaligus)
Semua dari `apps/desktop`, setelah `npm run build` di `apps/ui`. Satu perintah = satu proses Electron; berikutnya baru setelah yang sebelumnya selesai. Jangan paralel (VIDEO_TDR_FAILURE).

| Langkah | Perintah | Catatan |
|---|---|---|
| 0 | `node test/ui-sweep.mjs --list --tier full` | daftar skenario, hitung kelompok |
| 1 | `--tier quick --strict-known` | dasar cepat; harus 0 baru |
| 2 | `--tier full --scope smoke,chat-explain,dock,files-open,dock-question,side-chat-open` | kelompok chat inti |
| 3 | `--tier full --scope ask-card` | 10 kartu pertanyaan/izin |
| 4 | `--tier full --scope widget` | widget artifact |
| 5 | `--tier full --scope kontrol-seragam` | 11 rute |
| 6 | `--tier full --scope text-size,ui-size,code-size` | ukuran |
| 7 | `--tier full --scope chat-width,reduced-motion,composer-landing,composer-chat,long-300` | lebar chat, motion, composer, perf |
| 8 | `--tier kontras` | alat ukur kontras (terang + gelap, 1280) |
| 9 | `--tier full --fullscreen --scope smoke,dock,side-chat-open,chat-width` | ukuran jendela nyata (layar penuh CDP tidak tersedia) |

Bila satu kelompok terlalu lama atau berat (46 lebar × 4 kombinasi), pecah per `--scope` skenario, bukan per lebar (skrip tidak punya opsi lebar tunggal; kalau perlu ditambah `--widths a,b` sebagai perubahan kecil di `ui-sweep.mjs`, dicatat di keputusan). Pakai `--shots` hanya untuk kegagalan.

## Penanganan temuan
- Kegagalan baru = bug nyata: perbaiki akarnya (satu PR kecil di jalur ini bila ≤ beberapa baris; lebih besar → berhenti dan lapor main chat). Jangan tambah ke `ui-sweep-known.json` (tujuannya kosong).
- Temuan yang butuh keputusan visual: `docs/status/keputusan-l8/l9-2.md` dengan opsi dan rekomendasi (paling dekat rencana, cakupan sempit); tangkapan layar di folder uji.
- Kegagalan goyah (waktu muat): ulang kelompok itu sekali; bila tidak stabil, catat sebagai flake dengan bukti, jangan melonggarkan skenario.

## Bukti dan laporan
- Salin laporan JSON tiap kelompok (`apps/desktop/test/out/ui-sweep-*.json`, gitignore) ringkas ke `docs/status/komparasi/bukti/l9-2/` (ringkasan per kelompok: perintah, jumlah skenario, kegagalan baru = 0, tanggal, commit).
- `docs/status/uji-14b-l/l9-2/laporan.md`: tabel langkah 1–9 dengan hasil; `keputusan-l8/l9-2.md` bila ada keputusan.
- Sebelum push: `design-tokens.test.ts`, `motion.test.ts`, `npm run typecheck`, `npm run lint` (apps/ui) hanya bila kode UI berubah.

## Risiko
- Waktu: `--tier full` per skenario bisa belasan menit; kerjakan berurutan, simpan hasil tiap kelompok ke repo begitu selesai (tahan putus).
- `--fullscreen` tidak sama dengan layar penuh nyata; uji manual maksimalkan jendela tetap di L9.3.
- L8.5–L8.8 (i18n) sudah merge saat L9.2 mulai: ambil `origin/fase-14b-l8-integrasi` terbaru dan bangun ulang UI sebelum menyapu.
