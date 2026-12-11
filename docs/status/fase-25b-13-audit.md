# Fase 25b.13: Audit Fase 25b (tanpa rilis)
- Status: selesai (sebelumnya: menunggu pemilik; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-12-02 (sesi worktree c356792b, Sonnet 5.5)
- Branch / worktree: `fase-25b-13-audit` di `D:/Works-AI-Agent/fase-25b-13-audit`
- Langkah terakhir selesai: audit PR #822–#836 selesai (17 temuan) dan jawaban pemilik P-1 sampai P-9 dicatat (dikoreksi dengan foto); hanya dokumen dan bukti, tidak ada kode yang diubah.
- Langkah berikutnya: main chat membagi irisan P1–P5, P7, P8 di bawah ke sesi worktree.
- Menunggu: izin merge PR audit (#838; pemilik: biarkan terbuka dulu)
- Rencana disetujui: `docs/design/rencana-fase-25-34.md` baris 25b.13
- Bahan: `docs/status/komparasi/bukti/fase-25b-13/`
- Aturan khusus alur: jangan rilis 1.12.4 sebelum semua temuan selesai; penerbitan butuh perintah eksplisit pemilik.

## Skala keparahan

`works-design.md` tidak punya skala keparahan. Kode `S1–S10` di `docs/design/audit-komponen-chat-2026-11-24.md` adalah **kategori** temuan, bukan tingkat. Laporan ini memakai skala berikut (S1 terberat):

| Tingkat | Arti |
|---|---|
| S1 | Kehilangan data, keamanan, atau crash |
| S2 | Fitur rusak atau tidak bisa dipakai |
| S3 | Kegagalan aksesibilitas (WCAG AA) |
| S4 | Pelanggaran daftar periksa §13 yang mengganggu pemakaian |
| S5 | Tampilan salah akibat cacat kode atau token |
| S6 | Struktur atau isi berbeda dari mockup |
| S7 | Pelanggaran token, tipografi, atau komponen bersama (kecil) |
| S8 | Selisih ukuran beberapa piksel |
| S9 | Kerapian uji atau dokumen |

## Ringkasan

| S1 | S2 | S3 | S4 | S5 | S6 | S7 | S8 | S9 | Total |
|---|---|---|---|---|---|---|---|---|---|
| 0 | 0 | 2 | 2 | 2 | 4 | 3 | 1 | 3 | **17** |

A1 dan A2 (keduanya S3) ditutup oleh keputusan pemilik; 15 temuan diperbaiki lewat irisan.

## Cakupan dan hasil uji

- Berkas: semua berkas non-tes yang berubah antara `15cb4de7` (#821) dan `63fa8cc9` (#836) di `apps/ui/src/components/`, `lib/appearance.ts`, `lib/utils.ts`, dan `styles.css`.
- Mockup: 27 tab x terang/gelap x 720/1280 = 108 foto di `komparasi/bukti/fase-25b-13/mockup/`.
- Electron nyata: skrip irisan dijalankan ulang di `main`. 25b-0 41, 25b-1 33, 25b-2 61, 25b-3 39, 25b-4 29, 25b-5 51, 25b-6 70, 25b-7 74, 25b-8 41, 25b-9 11, 25b-10 22: lulus. 25b-11 gagal hanya di 720 (lihat A15). 25b-1 dan 25b-2 gagal sekali saat jendela tidak ditemukan, lalu lulus saat diulang. 25b-12 hanya pengukuran; selisihnya sama dengan yang sudah diputuskan "pertahankan app".
- Perbandingan mata: lembar berdampingan terang 1280 dan gelap 720. Gelap 1280 dan terang 720 hanya diperiksa lewat angka skrip.
- Tab `audio`, `gallery`, `lightbox`, `math` tidak dibandingkan: pemilik menetapkan tetap seperti sekarang.
- Uji penjaga (`design-tokens`, `controls-gate`, `primary-buttons`): 153/153 lulus.
- Cek petik di luar chat (Settings, Tasks, Inbox, Knowledge, Skills, onboarding, formulir tugas; terang/gelap, 1280/720): tanpa gulir samping halaman, tanpa kontrol terpotong, paling banyak satu primary per halaman, tanpa galat. Bukti: `spot/`.
- `prefers-reduced-motion`: lulus (aturan global di `styles.css`).
- Kontras token: lulus AA di atas `--bg` dan `--card` kecuali A2.
- Perbaikan yang dibuat di PR ini: **tidak ada**.

Semua path bukti di bawah relatif terhadap `docs/status/komparasi/bukti/fase-25b-13/`. Path kode relatif terhadap `apps/ui/src/`.

## Temuan

### S3

**A1. Kotak centang dan slider tanpa penanda fokus.** `components/ui/checkbox.tsx:29` (input `sr-only`, kotak tiruan tanpa keadaan fokus); `styles.css:1217` (`.chart-slider`), aturan global `outline: none` sekitar `styles.css:955`. Mockup menggambar cincin fokus aksen; app tidak menampilkan apa pun. Penghapusan cincin adalah keputusan pemilik (KC-1/T7, `works-design.md:212`), dan penanganan kotak centang/slider ditunda ke 25c.2. Bukti: `spot/hasil-spot.json` (bagian `focus`). Usul: tanyakan P-1; jangan ubah tanpa jawaban. **Ditutup:** penyimpangan disengaja (KC-1), jawaban P-1.

**A2. Teks tautan di atas aksen .12 pada latar kartu hanya 4,38:1.** Pasangan `text-accent-link` pada `bg-accent/12` di atas `--card`, terang dan gelap (batas AA 4,5). Pemakai: `components/kit.tsx:145` (badge info). Di atas `--bg` (chip kalkulator) lulus. Mockup memakai token yang sama. Bukti: hitungan token WCAG (alpha dikomposit di atas latar). Usul: tanyakan P-2. **Ditutup:** pemilik menerima 4,38:1, jawaban P-2.

### S4

**A3. Kalkulator bisa menampilkan dua tombol primary.** `components/chat-calc.tsx:266` (`selected`) dan `components/chat-calc-tools.tsx:116` (`open`) berdiri sendiri; `Apply` (`chat-calc.tsx` sekitar 629) dan `Solve` (`chat-calc-tools.tsx:232`) bisa tampil bersamaan. Ditemukan dari kode, belum direproduksi di Electron. Melanggar §13 butir 1. Usul: membuka solver menutup penyunting variabel, dan sebaliknya.

**A4. Kontrol zoom diagram menutupi node saat hover.** `components/chat-artifact-diagram.tsx:565` (grup kanan bawah), kanvas di `:544`. Flowchart 4 node: di 1280 tumpang tindih 1805 px², di 720 3767 px² (node tertutup). Mockup juga menutupi sebagian node terakhir, jadi letak baru tidak ditentukan mockup. Bukti: `spot/diagram-hover-{light,dark}-{1280,720}.png`, `spot/hasil-spot-diagram.json`. Usul: tanyakan P-3.

### S5

**A5. `buttonVariants()` yang dipanggil langsung menghasilkan kelas bertabrakan.** `components/ui/button.tsx`: dasar `text-body font-semibold`, `compoundVariants` ukuran `sm` menambah kelas latar, garis, dan warna yang bertentangan. `<Button>` selamat karena melewati `cn()`; pemanggil langsung tidak: `components/chat-artifact-quiz.tsx:128` (Review), `:141` (Try again), `:336` (Next), `components/chat-branch-controls.tsx:233`, `routes/chat.tsx:736`. Terukur di kuis: Review seharusnya warna tautan (`rgb(0,98,204)` terang, `rgb(77,163,255)` gelap) tetapi tampil hitam/putih tanpa latar; Try again salah latar; Review, Try again, Next 600 (mockup 400). Skrip 25b-4 menganggapnya info dengan alasan yang sudah basi (`apps/desktop/test/25b-4-kuis-interaksi.mjs:144`). Bukti: `25b-4/light-1280-score.png` vs `25b-4/mockup-light-1280-score.png`, `25b-4/hasil-25b-14.json`. Usul: perbaiki di akar (`buttonVariants` yang diekspor melewati `cn()`), tambah tes, hapus baris INFO basi.

**A6. Latar status gelap .12, seharusnya lebih terang.** `styles.css:233-242` (success, warning, danger, info). `works-design.md:54` menetapkan "seragamkan ke **.18**" untuk gelap; mockup gelap: danger/aksen .18, success/warning .16. Tema terang tetap .12. Bukti: `25b-4/dark-1280-wrong.png` vs `25b-4/mockup-dark-1280-wrong.png`. Usul: ubah keempat token gelap ke .18 (§2), hitung ulang kontras teks status (danger mendekati 4,5).

### S6

**A7. Kuis: petunjuk dan keadaan terjawab berbeda dari mockup.** `components/chat-artifact-quiz.tsx` sekitar 270-340. Mockup: "💡 Show hint" sebagai `btn plain sm` (warna tautan) di bagian sendiri; setelah menjawab satu callout ("**Not quite.** alasan" atau "**Correct.**") plus satu paragraf penjelasan redup 13 px. App: petunjuk berupa tautan redup `text-footnote`; setelah menjawab ada callout, judul "Why your choice is not quite right", callout hijau kedua "Why this answer is right", judul "Explanation", teks `text-callout`, lalu daftar opsi lain. Bukti: `25b-4/light-1280-wrong.png` dan `25b-4/mockup-light-1280-wrong.png` (juga `-right`, `-q`). Usul: ikuti mockup; tempat data tambahan = P-4.

**A8. Label jenis di kepala kartu berbeda dari mockup.** `components/chat-artifact-card.tsx:9,21,24,26,31`: `carousel` "Guide" (mockup "Carousel"), `featured-card` "Recommendation" ("Featured"), `options-card` "Approach Options" ("Options"), `kpi-card` "KPI Summary" ("KPI"), `parametric-chart` "Function Curve" ("Parametric chart"). Bukti: `25b-2/light-1280-s2.png` vs mockupnya, `25b-1/light-1280-featured.png`, `25b-1/light-1280-kpi.png`. Usul: samakan label dengan mockup dan perbarui tes.

**A9. Judul kartu saran berkas berbeda.** `components/chat-suggestions.tsx:72` menampilkan "Suggestions for <berkas>"; mockup "What would you like to do next?". `chat-suggestions.test.tsx:23` mengunci teks lama. Bukti: `25b-11/light-1280.png` vs `25b-11/mockup-light-1280.png`. Usul: ikuti mockup.

**A10. Susunan kalkulator berbeda.** `components/chat-calc.tsx` sekitar 360-395, `components/chat-calc-tools.tsx`. App: chip hasil di depan, chip memakai "=", tab skenario di atas rumus dan tabel di atas bilah alat. Mockup: variabel dulu, hasil terakhir, tanpa "="; bilah alat, lalu tab skenario, lalu tabel. Bukti: `25b-10/n-light-1280.png`, `25b-10/cmp-light-1280.png` vs `25b-10/mockup-*`. Usul: ikuti urutan mockup.

### S7

**A11. Judul dialog layar penuh diagram memakai `font-display`.** `components/chat-artifact-diagram.tsx:627`. Skala §3 memakai huruf antarmuka untuk judul kartu/dialog. Bukti: dari kode. Usul: hapus `font-display`.

**A12. Input target solver dibuat sendiri.** `components/chat-calc-tools.tsx:207-216` (`<input h-8 ... focus:border-accent>`), bukan komponen `Input` bersama (§13 butir 11). Bukti: `25b-10/goal-light-1280.png`. Usul: pakai `Input`.

**A13. Latar lembut memakai opasitas di luar token.** `components/chat-calc.tsx:214` (`bg-accent/10`), `components/kit.tsx:148` (`bg-destructive/15`), `components/icon-button.tsx:59` (`bg-destructive/10`), `components/settings/provider-quick-add.tsx:17`, `components/settings/subagents-section.tsx:277,415` (`bg-accent/8`). Sebagian sudah ada sebelum 25b, tetapi berkasnya disentuh 25b. §2 menetapkan latar lembut aksen .12 dan danger lewat token status. Bukti: dari kode. Usul: ganti ke `bg-accent/12` dan `--status-danger-bg`.

### S8

**A14. Chip kalkulator dan tombol tambah skenario.** `components/chat-calc.tsx:370,380`: tinggi chip 32 (mockup 26,8, `min-h-8`), teks chip hasil 500 (400 pada wadah). `components/chat-calc-tools.tsx` tombol "Add scenario": 30 px tanpa latar (mockup 28, latar `--bg`, garis). 25b.15 tidak menyentuh chip. Bukti: `25b-10/hasil-25b-10.json`. Usul: samakan dengan mockup; target sentuh 40 di bawah 768 tetap.

### S9

**A15. Skrip 25b-11 gagal di 720 karena aturan sentuh 40 px yang sengaja dipertahankan.** `apps/desktop/test/25b-11-saran-lanjutan-interaksi.mjs` sekitar 100-112 dan 191: `closeW`, `rowH`, `skipH`, `sendH`. 1280 lulus. Usul: perlakukan selisih sentuh sebagai info.

**A16. `works-design.md` bertentangan soal fokus.** Baris 406 dan 425 masih meminta "fokus terlihat", sedangkan baris 212 mencatat penghapusannya. Usul: rujuk baris 212 di kedua tempat.

**A17. Status irisan basi.** `docs/status/fase-25b-{0..4,8..12,14,15}-*.md` masih "berjalan" atau "menunggu" walau PR sudah di-merge, sehingga papan kerja menyesatkan. Usul: set `Status: selesai`.

## Irisan perbaikan

Satu irisan = satu cabang = satu PR. P1–P5 dan P8 tidak berbagi berkas dan boleh paralel. P6 dibatalkan (P-1). Semua irisan: vitest folder terkait `maxWorkers=2`, uji Electron terang+gelap 720/1280, uji penjaga hijau.

| Irisan | Temuan | Berkas | Selesai bila | Model / effort | Butuh pemilik |
|---|---|---|---|---|---|
| P1 Tombol dan kuis | A5, A7 | `ui/button.tsx` + tes, `chat-artifact-quiz.tsx` + tes, `test/25b-4-kuis-interaksi.mjs` | Review/Try again/Next cocok mockup (0,5 px dan warna), pemanggil lain diperiksa, struktur kuis sesuai mockup; alasan jawaban benar digabung ke satu callout, penjelasan opsi lain tetap di lipatan (P-4) | Sonnet high | sudah dijawab |
| P2 Kalkulator | A3, A10, A12, A14, bagian kalkulator A13 | `chat-calc.tsx`, `chat-calc-tools.tsx` + tes, `test/25b-10-kalkulator-interaksi.mjs` | Tidak pernah dua primary; urutan dan ukuran chip sesuai mockup; solver memakai `Input`; format angka, garis substitusi, dan tombol "×" tidak diubah (P-5 ditutup) | Sonnet high | tidak |
| P3 Token | A6, sisa A13 | `styles.css`, `kit.tsx`, `icon-button.tsx`, `settings/provider-quick-add.tsx`, `settings/subagents-section.tsx` | Gelap .18; kontras teks status dihitung ulang; tidak ada opasitas di luar token pada baris yang disebut | Sonnet medium | tidak |
| P4 Diagram | A4, A11 | `chat-artifact-diagram.tsx` + tes, `test/25b-7-diagram-interaksi.mjs` | Tanpa `font-display`; ruang bawah kanvas setinggi kontrol zoom, sehingga node tidak tertutup (P-3) | Sonnet medium | sudah dijawab |
| P5 Label dan saran | A8, A9, A15 | `chat-artifact-card.tsx`, `chat-suggestions.tsx` + tes, `test/25b-11-saran-lanjutan-interaksi.mjs` | Label dan judul sama dengan mockup; skrip 25b-11 lulus di 720; tombol perluas tetap hover (P-8) | Sonnet medium | tidak |
| P7 Dokumen | A16, A17 | `docs/design/works-design.md`, `docs/status/fase-25b-*.md` | Tidak ada pertentangan soal fokus; papan kerja bersih | Haiku low | tidak |
| P8 Kartu aksi + pratinjau kode | P-6, P-7, P-9 | `chat-artifact-action.tsx` + tes, `code-preview-panel.tsx` + tes, `chat-code-block.tsx` bila "Open" butuh handler, `test/25b-8-kartu-aksi-interaksi.mjs`, `test/25b-12-pratinjau-kode-ukur.mjs` | Mode sunting hanya menampilkan "Done editing" (P-6, menggantikan permintaan tiga tombol di baris rencana 25b.8); subjudul "kategori · tenggat" (en-US, `lib/format-when.ts`), ringkasan tetap membungkus (P-7); tombol "Open" ada di bilah pratinjau (P-9) | Sonnet high | perilaku "Open" (lihat catatan) |

Catatan P8: mockup hanya menggambar tombol "↗ Open", tidak menentukan apa yang dibuka. Kode pratinjau tidak tepercaya, jadi "Open" harus tetap terisolasi (sandbox tanpa `allow-same-origin`, tanpa jaringan). Sesi P8 menanyakan perilakunya ke pemilik sebelum mengimplementasikan.

## Jawaban pemilik

Dijawab ulang oleh pemilik dengan foto, diteruskan main chat, 2026-12-02. Tabel ini menggantikan catatan jawaban sebelumnya.

| Pertanyaan | Jawaban | Irisan |
|---|---|---|
| P-1 | (b) Tanpa penanda fokus; A1 ditutup sebagai penyimpangan disengaja (KC-1). | ditutup, P6 dibatalkan |
| P-2 | (b) Terima 4,38:1; A2 ditutup. | ditutup |
| P-3 | (a) Ruang bawah kanvas setinggi kontrol zoom. | P4 |
| P-4 | (a) Alasan jawaban benar digabung ke satu callout; penjelasan opsi lain tetap di bagian yang bisa dilipat. | P1 |
| P-5 | (a) Ketiganya dibiarkan. | ditutup |
| P-6 | (b) Ikuti mockup: mode sunting hanya "Done editing" (Reject/Approve dihapus dari baris sunting). | P8 |
| P-7 | (a) Tambah subjudul "kategori · tenggat"; ringkasan tetap membungkus. | P8 |
| P-8 | (b) Tombol perluas tetap muncul saat hover. | ditutup |
| P-9 | (a) Tambah tombol "Open" di bilah pratinjau kode. | P8 |

## Pertanyaan untuk pemilik

Pilihan pertama = rekomendasi. Semua sudah dijawab (lihat "Jawaban pemilik").

- **P-1 (A1).** Kotak centang dan slider: (a) beri penanda fokus hanya pada dua kontrol ini; (b) tetap tanpa penanda seperti KC-1, temuan ditutup sebagai penyimpangan disengaja.
- **P-2 (A2).** Badge info di atas kartu: (a) letakkan lapisan `--bg` di bawah tint; (b) terima 4,38:1.
- **P-3 (A4).** Zoom diagram: (a) tambah ruang bawah kanvas setinggi kontrol; (b) pindahkan kontrol ke kaki kartu; (c) biarkan seperti mockup.
- **P-4 (A7).** Data kuis yang tidak ada di mockup (alasan jawaban benar saat salah pilih, penjelasan opsi lain): (a) gabungkan alasan ke satu callout, opsi lain tetap di lipatan; (b) buang dari tampilan.
- **P-5.** Kalkulator: angka app berformat id-ID ("13.488.501,53") dan terikat dengan parser desimal koma (`lib/calc/format.ts`) serta backend, sedangkan keputusan 14b.18 meminta en-US. Garis substitusi app berupa KaTeX besar, mockup mono kecil. Baris skenario app punya tombol "×" yang tidak ada di mockup. (a) Biarkan ketiganya; (b) ubah, sebagai irisan terpisah karena menyentuh backend.
- **P-6.** Kartu aksi, mode sunting: app punya Reject, Approve, Done editing dalam satu baris (§13 butir 2: paling banyak dua), mockup hanya Done editing. Baris rencana 25b.8 meminta ketiganya. (a) Pertahankan; (b) ikuti mockup.
- **P-7.** Kartu aksi: tambahkan subjudul "Work · due Friday" (format tanggal belum ditentukan) dan potong ringkasan dengan elipsis? (a) Ya subjudul, ringkasan tetap membungkus; (b) pertahankan app.
- **P-8.** Tombol perluas di kepala kartu hanya muncul saat hover; mockup menampilkannya terus. (a) Tampilkan terus; (b) pertahankan hover.
- **P-9.** Bilah pratinjau kode tidak punya tombol "Open" seperti mockup (25b.12). (a) Tambahkan; (b) tidak perlu.

## Catatan lain (bukan temuan)

- Selisih yang sudah diputuskan "pertahankan app" pada 25b.1–25b.12 dan tidak dibalik 25b.15 (line-height token, ikon lucide, tinggi sentuh 40 di bawah 768, pembungkus tombol, warna bilah tema kode, CodeView) tidak dihitung ulang.
- Di luar cakupan 25b: label opsi pertanyaan yang sangat panjang di Inbox meluber ke samping karena dasar `Button` `nowrap` (data uji tekanan). Kandidat tindak lanjut terpisah.
