# Rencana gelombang 5 — perbaikan pasca-audit 14b

> **Disetujui pemilik 2026-11-10** (G5-0 sampai G5-4 sesuai usulan).

Turunan dari [rencana-perbaikan-pasca-audit-14b.md](rencana-perbaikan-pasca-audit-14b.md) (§P7, §P8). Spesifikasi tiap sub-phase (berkas, acuan, logika, kriteria selesai) tetap di rencana induk. Dokumen ini hanya mengatur batch, urutan, model, mockup sisipan, dan keputusan tambahan gelombang 5. Aturan gelombang 4 ([rencana-gelombang-4-pasca-audit.md](rencana-gelombang-4-pasca-audit.md): "Keputusan orkestrasi", "Aturan brief UI", "Dokumentasi penugasan dan progres") tetap berlaku.

## Keadaan awal (2026-11-10)
- Gelombang 4 sudah di main: 4.2–4.6, 3.7b, P5 (5.1–5.8), P6 (6.1–6.6), sisa 4C (PR 370), dan T6–T7.
- Prasyarat P7 dan P8 dari rencana induk sudah merge:
  - 2.1 → 7.5;
  - 3.2 → 7.3, 8.2;
  - 3.4 → 7.7;
  - P4 → P5 → P7;
  - mockup 0.2 (PR 293) → 7.2–7.4. Tabel status masih menulis "menunggu persetujuan pemilik atas tampilan" (G5-1: ditandai disetujui).
- Cakupan mockup (dicek main chat 2026-11-10 dengan mencari teks kunci di `mockup-14b.html` dan `mockup-14b-spec/`):
  - P7: activity stream, Choice/Confirm, Approval (command + "Edit file"), keadaan Answered/Expired/Cancelled, pil tunggu, action row (+ More berisi Fork), usage, composer + Plan, goal bar, Chapters (`.chap`, `.toc`, "Chapters · N", rename), kartu berkas (`ci-report`), Explain (`.tb`, `.pop`, "Explain again", "Delete note"), sitasi `.cite`, dan side chat (`.scmp`, Expanded) — semuanya ada.
  - P8: modal Settings dan semua pane yang disebut 8.2a–8.2f (Providers, Roles, This month/By model/Per month, Allowed folders, Outside allowed folders, What Works remembers, Learning, Webhooks/Proactive checks/Tool hooks, Developer mode/MCP server/compression), toast Forget, dan Inbox (`.gone`, "Add to job permissions", "Review and install", Updates) — semuanya ada.
  - **Tidak ada mockup sisipan yang direncanakan di depan.** Bila sesi menemukan keadaan yang tidak digambar mockup, sesi berhenti, dan main chat membuat sub-phase mockup sisipan `<id>a` (pola 6.1a–6.6a) setelah pemilik memilih.

## Keputusan pemilik (2026-11-10)
Semua usulan main chat di bawah disetujui pemilik.

| # | Topik | Keputusan |
|---|---|---|
| G5-0 | Persetujuan rencana | Setujui batch 5A–5D di bawah |
| G5-1 | Status mockup 0.2 | Tandai disetujui (PR 293 sudah merge dan keputusan header/kode/diff sudah tercatat), supaya 7.2–7.4 boleh mulai |
| G5-2 | 8.4 dan 8.5 (Inbox) | Ikuti rencana induk: dikerjakan setelah P9, karena "Updates" di 8.5 berasal dari Notifications (K14) yang dibentuk P9. Batch 5D menunggu P9 |
| G5-3 | Lajur E (kolom chat) | Dipecah menjadi lajur paralel menurut berkas (rencana induk menjalankannya berurutan 7.1 → … → 7.11) |
| G5-4 | Urutan P7 dan P8 | Batch 5C (Settings) berjalan bersamaan dengan 5A/5B bila ada slot Electron; P8 tidak menunggu P7 selesai |

### Keputusan pemilik selama batch 5A (2026-11-10)
| # | Topik | Keputusan |
|---|---|---|
| G5-5 | Berat huruf 500 | Diizinkan (mockup menang). Tes `design-tokens` hanya melarang 700; `apple-design.md` §2.5 diperbarui (PR 373) |
| G5-6 | 7.8 data berkas | Backend kecil tanpa migrasi: `write_file`/ekspor mengeluarkan artefak berkas (`name`, `size`, `mime`, `file_id`/`storage_path`); kartu memakai `openFilePreview` |
| G5-7 | Latar modal Settings (8.1) | Ikuti mockup: modal di atas halaman sebelumnya (chat sebagai latar bawaan), bukan latar kosong |
| G5-8 | "Other…" di kartu multi-langkah (7.2) | Tetap kotak input di kartu; deskripsi "Type your own answer in the composer" hanya di kartu satu pertanyaan |
| G5-9 | Role "Risk check" (8.2b) | Satu baris gabungan "Fast tasks, titles and risk check" untuk role `light`; tanpa role baru |
| G5-10 | Chip kapabilitas (8.2b) | Hanya chip yang berpengaruh di backend (Vision; batas output) |
| G5-11 | Budget bulanan (8.2c) | Setelan `max_usd_per_month` tanpa migrasi; tampil "Spent $X of $Y" + bar; belum ada penegakan |
| G5-12 | Bentuk 7.9 Explain | Dipecah. 7.9a: penanda dotted pada `anchor_quote` (Highlight API), popover `.pop`, toolbar seleksi dengan Copy, Delete note (endpoint DELETE kecil, tanpa migrasi). 7.9b: Explain dari seleksi + Explain again (backend baru, rencana terpisah) |
| G5-13 | Waktu terakhir webhook (8.2e) | Tampil "last <waktu>" dari `webhooks.last_triggered_at` (sudah ada di API); jadwal Proactive ditulis dari interval + jam aktif |
| G5-14 | Judul bawaan chapter (7.7) | Teks pertanyaan pengguna sebelum jawaban, maks 80 karakter; rename dengan dobel-klik |

## Keputusan orkestrasi (main chat)
- **Model dan effort:** semua sesi Sonnet medium, kecuali 8.2a Haiku medium. Sub-phase bertanda "Sonnet high" di rencana induk (7.9, 8.1) dijalankan Sonnet medium; bila terlalu berat, sesi berhenti dan meminta main chat memecahnya.
- **Electron:** maksimal 3 sesi dengan uji Electron bersamaan (aturan pemilik). Sesi tanpa Electron tidak dihitung.
- **Berkas rawan bentrok (dari rencana induk):** `question-card/question-card.tsx` (7.2–7.4), `styles.css` (7.1), `chat-actions.tsx` (7.5, 7.7). Sub-phase yang menyentuh berkas yang sama berjalan berurutan; yang berikutnya mulai setelah yang sebelumnya merge.
- **Backend:** 7.3 ("Allow for this chat" dengan `scope=session` → `grant_session`) dan 7.7 (memakai API 3.4) boleh menyentuh backend kecil tanpa migrasi. Butuh migrasi → berhenti dan tanya.
- **Data yang tidak ada:** 7.5 (usage per pesan) dan 8.2 (data yang digambar mockup tetapi tidak ada di backend) berhenti dan melapor; tidak dibuat tiruan.

## Batch 5A — kolom chat bagian 1 (P7)
Tiga lajur paralel. Di dalam satu lajur, sub-phase berjalan berurutan.

| Lajur | Urutan | Berkas utama | Electron |
|---|---|---|---|
| C kartu | 7.2 → 7.3 → 7.4 | `question-card.tsx`, pil tunggu di composer (7.4) | ya |
| E1 stream | 7.1 → 7.8 | komponen activity, `styles.css`; kartu berkas di jawaban | ya (`activity-interaksi`) |
| E2 composer | 7.6 → 7.6b | `chat-composer.tsx`, kartu Plan, `chat-goal-bar.tsx` | ya |

- 7.4 menyentuh composer (pil tunggu dan placeholder). 7.4 mulai setelah 7.6 merge.
- **7.6c Kartu Plan** (tambahan 2026-11-10): kartu Plan `.plan` dari §7.6 ada di `question-card/question-card.tsx`, jadi dipindah ke lajur C setelah 7.4 (C: 7.2 → 7.3 → 7.4 → 7.6c).
- 7.1 diuji di lebar 1280/1488/1712 (crash #185 pernah di 1488–1712).

## Batch 5B — kolom chat bagian 2 (P7, setelah 5A merge)
| Lajur | Urutan | Berkas utama | Electron |
|---|---|---|---|
| E3 aksi | 7.5 → 7.7 | `chat-actions.tsx`, `chat-message-item.tsx`, komponen Chapters baru | ya |
| E4 explain | 7.9 | komponen Explain, `chat-explain-markers.tsx` | ya (1488–1712 tanpa crash) |
| E5 sumber | 7.10 → 7.11 | renderer markdown, kartu Sources; komponen side chat | ya (`chat-16-lanjut-interaksi`) |

- 7.5 "Pin as chapter" nonaktif sampai 7.7. 7.7 mengaktifkan item Chapters di menu ⋯ (flag fitur dari 5.7).

## Batch 5C — Settings (P8, boleh bersamaan dengan 5A/5B, G5-4)
| Urutan | Sub-phase | Model | Catatan |
|---|---|---|---|
| 1 | 8.1 Wadah modal | Sonnet medium | URL lama tetap; Esc; fokus terkunci |
| 2 | 8.2a Nav | Haiku medium | deep link `?section=` |
| 3 (paralel) | 8.2b Models & keys | Sonnet medium | `keys-section.tsx` |
| 3 (paralel) | 8.2c Usage & budget | Sonnet medium | — |
| 3 (paralel) | 8.2f Diagnostics + Developer mode | Sonnet medium | `diagnostics-section.tsx`, `developer-section.tsx` (juga ganti `rounded-card` sisa 4C) |
| 4 | 8.2d Access, Personal | Sonnet medium | Learning dipindah dari Approvals |
| 5 | 8.2e Automations | Sonnet medium | isi dipindah dari Subagents dan Approvals; setelah 8.2d karena sama-sama menyentuh `approvals-section.tsx` |
| 6 | 8.3 What Works remembers | Sonnet medium | pane Personal; setelah 8.2d |

- Rencana induk menjalankan 8.2b–8.2f berurutan. Usulan ini memparalelkan 8.2b, 8.2c, dan 8.2f karena berkas pane-nya berbeda; 8.2d dan 8.2e tetap berurutan.
- Pane lain (Appearance, Approvals & safety, Subagents, Coding agents, Connectors, Browser & vault, Remote, Data & backups) hanya ikut gaya kartu; Appearance dikerjakan P9.

## Batch 5D — Inbox (P8, setelah P9; G5-2)
| Urutan | Sub-phase | Model |
|---|---|---|
| 1 | 8.4 Keputusan langsung di Inbox | Sonnet medium |
| 2 | 8.5 Visual Inbox | Haiku medium |

- Keduanya menyentuh `inbox-page.tsx`, jadi berurutan.
- Bila pemilik memilih menjalankan 5D sebelum P9, 8.5 mengerjakan visual tanpa "Updates", dan "Updates" dicatat sebagai sisa untuk P9.

## T8 — tes timing backend (bersyarat)
- Gejala: `test_stream_offload.StreamIntegrationTests.test_preparation_and_readability_run_in_one_worker_preserving_order` gagal sekali di CI PR 370 (`/health tertahan 0.236 detik`, batas 0,2). Jalan ulang lulus.
- **T8 hanya dibuat bila tes ini gagal lagi** (keputusan pemilik 2026-11-10). Sampai saat itu tidak ada sesi.
- Bila dibuat: Sonnet medium; cari kenapa `/health` tertahan saat mesin terbebani (runner berbagi mesin dengan uji Electron); jangan menaikkan batas 0,2 detik dan jangan menambah retry.

## Titik berhenti gelombang 5
- Keadaan UI yang tidak digambar mockup → mockup sisipan, setelah pemilik memilih.
- 7.3: bila izin per-chat tidak bisa diberikan untuk jenis aksi tertentu, opsi disembunyikan dan dicatat.
- 7.5: usage per pesan tidak ada → bagian usage ditunda.
- 8.2: data yang digambar mockup tidak ada di backend → lapor.
- Migrasi apa pun → tanya pemilik.
- Setiap akhir batch: satu PR dokumen yang memperbarui tabel status, lalu laporan ke pemilik.
