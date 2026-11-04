# Komparasi R4b (activity: narasi memutus grup, accordion per aksi) · 2026-11-05
Commit dipotret: cabang `fase-14b-r4b-activity` · dibangun: `apps/ui` `npm run build`, Electron nyata (CDP), terang dan gelap, lebar 1280 · seed: `seed_ui_audit.py` ke `WORKS_DATA_DIR` sementara, port acak, stream dikendalikan dari halaman · cabang memuat origin/main 7d85138 (PR 252): ya

Rencana: `rencana-revisi-audit-14b.md` baris R4b (ID 80, 83, 69). Acuan visual: `mockup-14b.html` `#activity-stream` (baris 791–938).

| # | ID / irisan | Rencana menjanjikan | Hasil di Works | Bukti | Status | Koreksi pemilik |
|---|---|---|---|---|---|---|
| 1 | 80 | Narasi memutus grup; live merekam posisi saat frame tiba | `ToolActivityItem.text_offset`; store memakai `text_offset` backend, atau panjang teks yang sudah diterima saat item baru tiba (`upsertToolActivity(..., liveOffset)`). `splitByTextOffset` membuat grup per posisi | `activity-gate.test.tsx`; Electron "narasi memutus grup: teks, grup, teks, grup" (TGTG) | Sesuai rencana | |
| 2 | 80 | Riwayat memakai `text_offset` R4a; tanpa posisi = satu grup di atas teks | Item tanpa posisi mewarisi posisi item sebelumnya; bila tak satu pun punya posisi, satu grup offset 0 di atas teks (perilaku lama) | `riwayat tanpa posisi tetap satu grup` | Sesuai rencana | |
| 3 | 80 | Render berselang-seling | `ChatSegmentList` menerima `inserts`; markdown dipotong di posisi sisip (koordinat teks datar, antar-segmen `\n\n`), tidak memotong di dalam blok kode terbuka. Grup di posisi 0 tetap di atas teks | Electron TGTG live dan setelah `done` | Sesuai rencana | |
| 4 | 80 | Accordion per aksi (chevron, ikon jenis, ringkasan, durasi ≥ 1 s, kartu rincian) | Struktur ini sudah ada sejak 14b.9 (`ActivityRow`, `aria-expanded` per aksi); dipertahankan. Header grup tetap kalimat ringkas yang bisa dilipat. Buka/tutup (running terbuka, OK menutup ±600 ms, galat tetap) dan Collapse all PR 233 tidak berubah | `satu item ber-aria-expanded per aksi`; seluruh `activity-group.test.tsx` lulus | Sesuai rencana | |
| 5 | 80 | Teks baris dan header = `--chat-body-size`, sans, abu; isi kartu satu langkah di bawahnya | Kelas `.activity-text` (`var(--chat-body-size)`) dan `.activity-detail-text` (`calc(var(--chat-body-size) - 0.125rem)`) di `styles.css`; `text-caption`/`text-footnote` dihapus dari baris, header, dan kartu. Side chat yang menimpa `--chat-body-size` ikut | Electron: ukuran baris = ukuran jawaban (16px vs 16px) | Sesuai rencana | |
| 6 | 83 | Baris galat bisa diklik dan membuka kartu foldable | Baris galat membuka/melipat kartu berisi kode, exit code, dan output; teks kalimatnya tetap seperti sekarang (`describeError` milik 14b.12) | Electron: terbuka, klik melipat, klik lagi membuka | Sesuai rencana | |
| 7 | 69 | Hapus komentar usang `/btw` | Dihapus di `chat-message-item.tsx` dan `chat-actions.tsx` | `grep btw` kosong | Sesuai rencana | |
| 8 | — | Tipe klien membaca field R4a | `text_offset` dibaca; durasi tidak ditampilkan ulang | `typecheck` | Sesuai rencana | |

## Gerbang
- `cd apps/ui && npm run typecheck && npm run lint`: 0 galat. `npm test`: 920 lulus, 1 gagal = `legacy-scripts.test.ts > test-prism-language-map.mjs` ("modul Prism hilang untuk javascript"); tidak menyentuh berkas irisan ini, tampaknya kekurangan dependensi di worktree (belum dibandingkan dengan main).
- `apps/desktop/test/activity-interaksi.mjs`: 62/62 lulus (terang dan gelap), termasuk langkah baru narasi di antara dua grup, buka/tutup per aksi, galat foldable, ukuran teks.
- Screenshot berdampingan di `docs/status/uji-14b/R4b/`: `works-{light,dark}.png` (Electron) dan `mockup-{light,dark}.png` (mockup baris 791–938, Edge headless).

## Temuan terbuka dan tidak teruji
- Segmen jawaban dengan artifact (tabel, diagram) di antara teks: sisipan ditempatkan setelah potongan markdown yang memuat posisinya, bukan di dalam visual.
- Aksi bagian jawaban (`SectionActionsContext`) dihitung dari segmen asli; potongan markdown kedua dan seterusnya memakai id `<id>~n` sehingga aksi per bagian pada potongan itu belum diuji.
- Versi jawaban lama (navigator versi) tidak menampilkan grup aktivitas, karena aktivitas hanya milik versi terbaru.
- Offset v1 dihitung dari teks termentah; `legacyToSegments` memangkas spasi tepi sehingga posisi bisa meleset beberapa karakter.
- Item subagen tanpa offset mewarisi posisi item sebelumnya.
- Tidak diuji dengan backend R4a nyata (hanya stream tiruan di halaman dan tes unit).
- Mockup memakai ikon Tabler dan kartu bertepi 12 px; Works memakai Lucide dan token kartu yang ada (perbedaan sudah dibahas di apple-design §7).
