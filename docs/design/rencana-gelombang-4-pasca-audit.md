# Rencana gelombang 4 — perbaikan pasca-audit 14b

Turunan dari [rencana-perbaikan-pasca-audit-14b.md](rencana-perbaikan-pasca-audit-14b.md). Spesifikasi tiap sub-phase (berkas, acuan, logika, kriteria selesai) tetap di rencana induk. Dokumen ini hanya mengatur urutan, batch, model, dan keputusan tambahan gelombang 4. Aturan gelombang 3 ([rencana-gelombang-3-pasca-audit.md](rencana-gelombang-3-pasca-audit.md), bagian "Aturan tambahan") tetap berlaku.

## Keadaan awal (2026-11-08)
- Gelombang 3 sudah di main:
  - P3 lengkap (3.1–3.9);
  - 4.1, 4.7, 4.8;
  - T1 dan T2 (tes Electron goyah, PR 313 dan 324).
- Belum dikerjakan:
  - 4.2–4.6 (komponen dasar);
  - P5 (shell);
  - P6 (isi rail).
- Rantai wajib dari rencana induk:
  - P4 → P5 → P6;
  - 3.8, 3.9 → 5.6;
  - 3.5–3.7 → 6.2.
- Karena itu gelombang 4 dimulai dari sisa P4.

## Keputusan pemilik (2026-11-08)
| # | Topik | Keputusan |
|---|---|---|
| G4-0 | Persetujuan rencana | Rencana gelombang 4 disetujui pemilik 2026-11-08 |
| G4-1 | Tombol "Connect GitHub" di 6.2 | Sub-phase baru **3.7b**: entri katalog MCP GitHub. Dikerjakan sebelum 6.2, dan pemilik meninjau keamanannya di PR sebelum merge. Sesudah itu tombol membuka pemasangan katalog sesuai rencana induk |
| G4-2 | Paralel batch 4A | Bertahap 3 + 3: gelombang 1 = 4.2, 4.3, 3.7b; gelombang 2 = 4.4, 4.5, 4.6 setelah gelombang 1 merge |
| G4-3 | Runner CI | Lanjut dengan 2 runner online (runner ke-3 offline) |

## Keputusan orkestrasi (main chat)
- **Model dan effort:** semua sesi memakai effort paling tinggi medium (aturan `CLAUDE.md`: tidak melebihi main chat). Sub-phase yang di rencana induk bertanda "Sonnet high" dijalankan sebagai Sonnet medium. Bila ternyata terlalu berat, sesi berhenti dan meminta main chat memecahnya.
- **Paralel:** 6.3, 6.4, dan 6.5 dijalankan paralel setelah 6.1 (berkas kartu berbeda), bukan berurutan seperti di lajur B rencana induk. Bila salah satunya ternyata menyentuh `session-rail.tsx`, sesi itu menunggu yang lain merge.
- **Gelombang 2 batch 4A** mulai setelah 4.2 dan 4.3 merge. 3.7b tidak ditunggu bila masih menunggu tinjauan keamanan pemilik (backend, berkas terpisah).
- **Koreksi path dari rencana induk (dicatat di brief):** IconButton ada di `components/icon-button.tsx` (bukan `components/ui/`); segmented control sudah ada di `components/ui/segmented-control.tsx` (tidak dibuat `segmented.tsx`); kartu rail = `InspectorCard` di `session-rail.tsx`; acuan menu ⋯ (`.menu/.mi/.sep`) ada di seksi `side-chat` lembar spesifikasi.
- **Urutan 5.8 sebelum 5.6/5.7:** 5.8 membuka P6, dan header halaman chat kemungkinan ada di `routes/chat.tsx` yang juga disentuh 5.8.

## 3.7b — Entri katalog MCP GitHub (baru; di luar rencana induk)
- **Model:** Sonnet medium.
- **Berkas:**
  - `services/agent/catalog/curated.json`;
  - deteksi di `services/agent/github_status.py` (3.7), supaya mengenali `catalog_id` baru;
  - tes.
- **Logika:**
  1. Pilih server MCP GitHub resmi (`github/github-mcp-server`). Pin versi, dan isi field integritas (`tree_hash` atau sejenisnya) mengikuti format entri katalog lain.
  2. Token `GITHUB_PERSONAL_ACCESS_TOKEN` disimpan lewat penyimpanan rahasia yang sudah ada, tidak pernah di argumen atau log.
  3. Batasi ke mode baca: opsi read-only server dan toolset minimum (PR + status/check runs + repo).
  4. `read_tools` berisi hanya tool baca yang dipakai 3.7.
  5. Deteksi 3.7 mengembalikan `catalog_id` entri ini saat GitHub belum terhubung.
- **Titik berhenti:**
  - Tinjauan keamanan ditulis di PR: sumber dan versi, cara pin, scope token yang disarankan (fine-grained, read-only), daftar tool yang diizinkan, dan hal yang tidak bisa dibatasi.
  - Pemilik menyetujui sebelum merge.
  - Bila server resmi tidak bisa dibatasi ke mode baca, sesi berhenti dan melapor.
- **Selesai bila:** tes katalog (validasi entri) dan tes deteksi 3.7 hijau; suite offline 0 gagal.

## Batch 4A — sisa komponen dasar (paralel)
| Id | Sub-phase | Model | Electron | Catatan |
|---|---|---|---|---|
| 4.2 | IconButton | Sonnet medium | ya (screenshot toolbar sebelum/sesudah) | — |
| 4.3 | Switch | Haiku medium | tidak | — |
| 4.4 | Menu | Sonnet medium | tidak (tes keyboard unit) | — |
| 4.5 | Segmented control | Haiku medium | tidak | — |
| 4.6 | Kartu rail | Sonnet medium | ya | isi kartu tidak diubah |
| 3.7b | Entri katalog MCP GitHub | Sonnet medium | tidak | titik berhenti: tinjauan keamanan pemilik |

- Tiap sub-phase menyentuh komponennya sendiri. Bila pemakai komponen perlu diubah, perubahannya dicatat di PR.
- Bila dua PR menyentuh berkas pemakai yang sama, PR yang belakangan menggabungkan `origin/main` (merge biasa).
- Urutan merge: sesuai CI hijau. 3.7b menunggu persetujuan pemilik.

## Batch 4B — shell (setelah 4.2–4.6 merge)
Tiga lajur paralel. Di dalam satu lajur, sub-phase berjalan berurutan: berikutnya mulai setelah yang sebelumnya merge.

| Lajur | Urutan | Model |
|---|---|---|
| A sidebar | 5.1 → 5.2 → 5.3 → 5.4 → 5.5 | 5.1, 5.3 Sonnet medium; 5.2, 5.4, 5.5 Haiku medium |
| E area chat | 5.8 | Sonnet medium |
| S toolbar | 5.6 → 5.7 (mulai setelah 5.8 merge) | Sonnet medium |

- Batas sesi Electron bersamaan: 1 (pemilik 2026-11-09: RAM mesin 11,7 GB sering tersisa < 1 GB). Sesi yang butuh uji Electron mengantre. Runner 3 dinyalakan hanya bila RAM bebas ≥ 3 GB dan CPU < 60%.
- 5.8 diuji di lebar 1280/1488/1712/1920, terang dan gelap. Lebar 1488–1712 pernah crash (#185).
- 5.7: item menu tanpa fitur di Works didaftar di PR. Main chat menanyakannya ke pemilik; tidak dibuat tiruan.

## Batch 4C — isi rail (setelah 5.8 dan 4.6 merge)
| Urutan | Sub-phase | Model | Syarat |
|---|---|---|---|
| 1 | 6.1 Urutan, motion, Environment | Sonnet medium | 5.8, 4.6 merge |
| 2 (paralel) | 6.3 Context/Connectors/Background | Haiku medium | 6.1 merge |
| 2 (paralel) | 6.4 Files | Sonnet medium | 6.1 merge |
| 2 (paralel) | 6.5 Sources | Sonnet medium | 6.1 merge |
| 3 | 6.6 Subagen | Sonnet medium | 6.3–6.5 merge |
| 4 | 6.2 Baris Git | Sonnet medium | 6.6 dan 3.7b merge (`environment-card.tsx` sama dengan 6.1) |

## Aturan brief UI (berlaku untuk semua sub-phase UI gelombang 4)
- Brief menyertakan potongan lembar spesifikasi seksi mockup (`docs/design/mockup-14b-spec/<seksi>.md`: CSS + markup) dan perintah render PNG acuan gerbang 1.2.
- Gerbang 1.2: screenshot Works dan mockup berdampingan, lebar 1280 dan 1712, terang dan gelap. Path gambar di repo dicantumkan di bagian Status PR.
- Motion memakai `lib/motion.ts` (4.7). z-index memakai skala `--z-*` (4.8).
- Keputusan visual yang tidak diatur mockup: sesi berhenti, dan main chat bertanya ke pemilik.

## Dokumentasi penugasan dan progres
- Sebelum memulai sesi, main chat menulis brief-nya ke `docs/status/penugasan/<nama-sesi>.md`: brief, latar, model/effort, dan branch. Baris baru juga ditambahkan ke indeks [docs/status/penugasan/README.md](../status/penugasan/README.md).
- Pesan lanjutan ke sesi (keputusan pemilik, koreksi) ditambahkan ke berkas sesi yang sama.
- Setelah PR merge, baris indeks diisi PR dan statusnya, dan baris sub-phase di tabel status diperbarui di PR dokumen akhir batch.

## Titik berhenti gelombang 4
- 3.7b: persetujuan keamanan pemilik.
- 5.7: daftar item menu tanpa fitur (keputusan pemilik).
- 6.1: bila isi Output tidak punya tempat di luar rail.
- 6.6: bila event run subagen tidak memuat langkah atau progres.
- Akhir batch 4C: laporan ke pemilik. Gelombang 5 (P7 kolom chat, P8 Settings + Inbox) hanya atas aba-aba pemilik.
- Setiap akhir batch: main chat membuat satu PR dokumen yang memperbarui tabel status.
