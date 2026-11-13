# Rencana perbaikan gerbang P11 (11.1e–11.1k)

Turunan [rencana-perbaikan-pasca-audit-14b.md](rencana-perbaikan-pasca-audit-14b.md) P11. Disusun main chat 2026-11-13 dari tiga laporan:
- [11.1c](../status/uji-14b/p11-1c/laporan.md);
- [11.1d](../status/uji-14b/p11-1d/laporan.md);
- [11.1b](../status/uji-14b/p11-1b/laporan.md).

Sesudah 11.1d tidak ada beda Besar tersisa. Aturan kerja tiap sub-phase sama dengan rencana pasca-audit.

## Keputusan pemilik (2026-11-13)
| # | Topik | Keputusan |
|---|---|---|
| G-1 | Cakupan | Semua beda UI nyata (Sedang + Kecil) diperbaiki mengikuti mockup sebelum 11.2 demo |
| G-2 | Metode foto (G3) | Gerbang memotret elemen yang sama di kedua sisi pada ukuran yang sama |
| G-3 | Beda murni seed (B3, S4, I2) | Seed ditambah agar keadaan itu terukur |

Bila mockup diam atau bertentangan dengan keputusan pemilik yang tercatat di [status pasca-audit](../status/perbaikan-pasca-audit-14b.md), sesi berhenti dan bertanya. Mockup tidak ditebak.

## Sub-phase
| Id | Isi | Beda | Berkas utama | Gelombang |
|---|---|---|---|---|
| 11.1e | Gerbang: elemen foto sama + seed sisa (Confirm 2 opsi, status generating/unread, set Inbox ringkas 4 kartu) | G3, B3, B4, S4, I2, I3 | `apps/desktop/scripts/gerbang-mockup.mjs`, `seed_ui_audit.py`, `seed_p8_5.py` | 1 |
| 11.1f | Sidebar: badge Inbox, header (tombol tutup, judul), hint Search, label filter kanal tidak terpotong, titik status | S3, SB1, SB2, N1, S4 (UI) | `components/sidebar*.tsx`, `sidebar-recents.tsx` | 1 |
| 11.1g | Kartu izin dan Rencana: gaya tombol "Allow once" di kartu, tag Revision, gaya tombol kartu Rencana, baris ringkas di atas kartu | I4 (kartu), CC1 | `components/question-card/*` | 1 |
| 11.1h | Activity chat: grup activity ringkas saat stream, kartu subagen paralel, diff di chat tanpa pembungkus "Edited 1 file", footer "Changed N files" | CS1, SG1, K3, G5 | komponen activity/subagen/diff chat | 2 |
| 11.1i | Rail dan side chat: kartu rail ringkas satu baris, waktu relatif sumber, pil Chapters di baris sendiri, tombol aksi overlay | SR1, SR2, SC1, SC2 | `inspector/session-rail.tsx`, `chat-chapters.tsx`, side chat | 2 |
| 11.1j | Inbox: tombol "Allow once" netral, "Not now" di kartu skill, "Open chat" di kartu pertanyaan, judul Updates/Details | I4 (Inbox), N2, I2 (UI) | `inbox-page.tsx` | 2 |
| T10 | Tes Electron basi p5-1 (toggle toolbar) dan g1 (label grup 12 px); bawaan sejak sebelum 11.1f | — | `apps/desktop/test/p5-1-*`, `g1-*` | 2 (sesudah satu sesi gelombang 2 selesai; maks 3 Electron) |
| 11.1l | Status Waiting subagen: usulan skema dulu (pemilik memutuskan), lalu backend + UI rail | SG1 (sisa) | `subagents.py`, `run_manager.py`, migrasi, `inspector/subagents-card.tsx` | 2 (keputusan pemilik 2026-11-13) |
| 11.1k | Sweep ulang penuh 11 seksi + laporan; daftar beda tersisa untuk 11.2 | semua | laporan saja | 3 |
| 11.1m | Beda Kecil sisa dari 11.1k: T1, T5, SB5, SR4, N3, ST6, SB3 + gerbang G6/G7 | T1, T5, SB5, SR4, N3, ST6, SB3, G6, G7 | Settings, sidebar, rail, Inbox, `gerbang-mockup.mjs` | 4 (keputusan pemilik 2026-11-13) |
| 11.1n | Mockup Settings: kartu tambahan Diagnostics/Developer dipertahankan, mockup ditambah (dokumen) | T2, T3 | `docs/design/mockup-14b.html` | 4 (paralel 11.1m) |
| 11.1o | Token MCP di Developer menampilkan 4 karakter akhir (ikut mockup, keputusan pemilik 11.1n) | T3 (sisa) | `mcp_serve.py`, `developer-section.tsx` | 5 |

- Gelombang 1 berjalan paralel (berkas terpisah, maks 3 sesi Electron). Gelombang 2 dimulai setelah gelombang 1 merge. 11.1k berjalan terakhir.
- Tiap sub-phase UI:
  - membandingkan hasil dengan mockup di Electron 1280/1712 terang+gelap (lewat `npm run gerbang:mockup` seksinya);
  - menjalankan vitest;
  - tidak mengubah seed/gerbang kecuali disebut.
- Model: Sonnet medium. Naik ke high bila perlu, lapor di PR.
- Beda yang tidak dikerjakan:
  - N3 (judul kartu per tool; mockup mencampur);
  - SB3, SB4, SC3, AS1, AS3 (artefak data/stream tiruan).

  Bila 11.1k masih menemukannya, keduanya dinilai ulang.

## Setelah 11.1k
11.2 demo dan uji ulang pemilik, lalu 11.3 laporan akhir, lalu gerbang §3.6 / [rencana-14b-lanjutan.md](rencana-14b-lanjutan.md).
