# Rencana gelombang 3 — perbaikan pasca-audit 14b

Turunan dari [rencana-perbaikan-pasca-audit-14b.md](rencana-perbaikan-pasca-audit-14b.md). Spesifikasi tiap sub-phase (berkas, logika, kriteria selesai) tetap di rencana induk. Dokumen ini hanya mengatur urutan, batch, model, dan aturan tambahan gelombang 3.

## Keputusan pemilik (2026-11-07/08)
| # | Topik | Keputusan |
|---|---|---|
| G3-1 | Tes Electron goyah | Diperbaiki sebagai sub-phase T1, paling awal. PR lain boleh dikerjakan, tetapi antrean merge menunggu T1 |
| G3-2 | Tabel status | Sesi tidak mengubah `docs/status/perbaikan-pasca-audit-14b.md`. Hasil uji, beda tersisa, dan tautan bukti ditulis di badan PR. Main chat memperbarui tabel dalam satu PR dokumen per batch. Ini mengganti aturan kerja no. 8 rencana induk untuk gelombang 3 |
| G3-3 | 3.8 API browser | Ikut batch kedua |
| G3-4 | 3.4 Chapters | Opsi C: tanpa migrasi 0071. Tabel `conversation_chapters` (0064, 14b.B3c) dipakai; hanya ditambah `GET /api/conversations/{id}/chapters` dan rename. Brief §3.4 rencana induk diganti keputusan ini |
| G3-5 | 0.4 Notifications | Grup General; jam tenang dipertahankan; Telegram punya saklar global; tema kode mengikuti foto rujukan 13–17 |

## Keadaan awal
- Gelombang 2 sudah di main: 1.2, 2.1–2.6, 3.1, 3.2, 0.3.
- Rantai yang sudah terbuka:
  - 3.2 → 3.3;
  - 3.1 → 3.5;
  - P2 → P4.
- Rantai yang masih tertutup:
  - P0.5 → semua brief UI (4.1, komponen PathPicker 3.9);
  - 3.5 → 3.6 → 3.7 (router sama);
  - 4.1 → 4.7, 4.8.

## T1 — Tes Electron goyah (baru; di luar rencana induk)
- **Model:** Sonnet high.
- **Berkas:** `apps/desktop/test/activity-interaksi.mjs`, `apps/desktop/test/chat-16-lanjut-interaksi.mjs`, helper stream bersama bila ada (`apps/desktop/test/cdp.mjs` atau sejenisnya).
- **Gejala tercatat (gelombang 2):**
  - `activity-interaksi`: `TypeError: window.__push is not a function`, di skenario setelah klik kartu izin. Muncul di PR 300, 304, 299; lulus setelah dijalankan ulang (kecuali PR 299, yang ternyata bug 2.5 dan sudah diperbaiki).
  - `chat-16-lanjut-interaksi`: `GAGAL pesan terkirim (stream terkendali terbuka)` dan `Cannot read properties of null (reading 'enqueue')` di `window.__push`. Muncul di PR 300 dan 299; lulus setelah dijalankan ulang.
  - Lebih sering saat beberapa job Electron jalan bersamaan di mesin yang sama (3 runner self-hosted).
- **Logika:**
  1. Reproduksi: jalankan tiap tes 10× berturut-turut dan 3× bersamaan (beban paralel). Catat angka gagal.
  2. Cari akar masalah. Dugaan awal: stream tiruan dipasang sebelum halaman siap, atau `__push` dipanggil sebelum controller ada atau sesudah dilepas. Tes harus menunggu kondisi nyata (fungsi/controller ada, elemen terlihat dan bisa diklik), bukan jeda waktu tetap.
  3. Perbaiki tes, tanpa menurunkan cakupan: tidak ada skenario yang dihapus atau dilonggarkan. Bila akar ternyata di kode aplikasi, berhenti dan laporkan ke main chat.
- **Selesai bila:** kedua tes lulus 10/10 berturut-turut dan 3/3 saat dijalankan bersamaan, lalu CI hijau dua kali berturut-turut.

## Batch 3A (mulai sekarang, paralel)
| Id | Sub-phase | Model | Electron | Titik berhenti khusus |
|---|---|---|---|---|
| T1 | Tes Electron goyah | Sonnet high | ya | akar di kode aplikasi |
| 0.4 | Mockup pane Appearance + Notifications | Sonnet medium | tidak (render headless) | screenshot ke pemilik; PR tidak di-merge sebelum disetujui |
| 1.3 | Seed demo | Sonnet medium | ya (`demo:semua`) | — |
| 3.3 | cwd tool dari folder kerja | Sonnet high | tidak | — |
| 3.4 | Migrasi Chapters (0071) | Sonnet high | tidak | skema di luar K17 |
| 3.5 | Info Git (baca) | Sonnet medium | tidak | — |

- Paling banyak 3 sesi Electron bersamaan: T1, 1.3, ditambah satu dari batch berikutnya.
- Berkas tidak beririsan:
  - 3.3 menyentuh tool shell/kode/skrip;
  - 3.4 menyentuh migrasi 0071 dan store chapters;
  - 3.5 menyentuh `worktrees.py` dan router git baru;
  - 1.3 menyentuh seed dan skrip demo.
- Migrasi: hanya 3.4 yang menambah migrasi (0071). Sub-phase lain tidak menambah migrasi.
- **Urutan merge:** T1 dulu. Sesudah itu sisanya sesuai urutan CI hijau. Main chat yang merge (izin K15).

## Batch 3B (setelah syaratnya terpenuhi)
| Id | Sub-phase | Model | Syarat |
|---|---|---|---|
| 0.5 | Lembar spesifikasi mockup | Haiku medium | 0.4 disetujui pemilik dan di-merge (supaya seksi Appearance/Notifications ikut, tidak dijalankan dua kali) |
| 4.1 | Token global (A1 fokus/tekan) | Sonnet medium | 0.5 merge |
| 3.9 | IPC desktop + PathPicker (A4) | Sonnet high | 0.5 merge (komponen PathPicker adalah UI) |
| 3.6 | Ganti branch/worktree | Sonnet high | 3.5 merge |
| 3.8 | API memunculkan browser | Sonnet medium | batch 3A merge (G3-3) |

## Batch 3C
| Id | Sub-phase | Model | Syarat |
|---|---|---|---|
| 3.7 | GitHub connector + status PR | Sonnet high | 3.6 merge (router sama) |
| 4.7 | Konstanta motion | Sonnet medium | 4.1 merge |
| 4.8 | Skala z-index + composer-muted | Sonnet medium | 4.1 merge; berurutan setelah 4.7 bila keduanya menyentuh `styles.css` |

## Aturan tambahan gelombang 3
1. Semua aturan kerja rencana induk berlaku, kecuali no. 8 (diganti G3-2).
2. Badan PR wajib memuat bagian **Status** berisi:
   - hasil uji (perintah + angka);
   - bukti (path screenshot di repo);
   - beda tersisa;
   - berkas di luar brief yang ikut disentuh.
3. Sebelum minta merge, sesi menggabungkan `origin/main` (merge biasa, tanpa rebase dan force push) bila PR konflik.
4. Sesi tidak merge sendiri dan tidak memantau CI dengan loop. Sesi melapor setelah push; main chat yang memantau CI dan merge.
5. Setiap akhir batch, main chat membuat satu PR dokumen: tabel status (PR, commit merge, uji, beda tersisa), lalu merge setelah CI.

## Titik berhenti gelombang 3
- 0.4: pemilik menyetujui screenshot.
- 3.9: tinjauan keamanan IPC dicatat di PR (A4). Main chat membacanya sebelum merge; bila ada risiko di luar A4, berhenti dan tanya pemilik.
- Akhir batch 3C: laporan ke pemilik. Gelombang 4 (P5 shell, 6.x rail) hanya atas aba-aba pemilik.
