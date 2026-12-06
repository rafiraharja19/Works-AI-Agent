# Rencana lanjutan 14b (L0–L10)
- Status: selesai (sebelumnya: berjalan; L0–L7 selesai (3c lewat PR 622); L8 berjalan lewat cabang integrasi `fase-14b-l8-integrasi`; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-16 (main chat 14b-L, Opus 5.5 medium)
- Branch / worktree: satu branch per sub-phase `fase-14b-l<id>-<slug>` dari `origin/main`; main chat di `D:\VSCode\Works-AI-Agent\.claude\worktrees\works-phase-14b-main-554320`
- Langkah terakhir selesai: 3c (L3–L7) + revisi R1–R6 merge ke `main` lewat PR 622 (`5c2fb4e4`), CI main hijau (run 43776989424)
- Langkah berikutnya: L8 dua jalur ([rencana-l8-jalur.md](../design/rencana-l8-jalur.md), status [14b-l8-jalur.md](14b-l8-jalur.md))
- Menunggu: tidak ada (revisi pemilik di akhir L8)
- Rencana disetujui: [docs/design/rencana-14b-lanjutan.md](../design/rencana-14b-lanjutan.md); urutan paralel [rencana-14b-l-paralel.md](../design/rencana-14b-l-paralel.md)
- Bahan: checkpoint [serah-terima-2026-11-15.md](serah-terima-2026-11-15.md); laporan per sub-phase `docs/status/uji-14b-l/<id>/laporan.md`; brief `docs/status/penugasan/p14bl-*.md`
- Aturan khusus alur: lihat checkpoint 2026-11-15 §3 (aturan kerja terbaru), ditambah K15 dan aturan rencana pasca-audit

## Tabel sub-phase
Status: ☐ belum · ◐ berjalan · ☑ merge · ⏸ menunggu pemilik.

| Id | Judul | Status | PR | Commit merge | Uji | Beda tersisa |
|---|---|---|---|---|---|---|
| L0.1 | Mockup landing | ☑ | 521 | `b69535b1` | dokumen | |
| L0.2 | Mockup Settings lanjutan | ☑ | 523 | `fb935f2f` | dokumen | |
| L0.3 | Mockup Knowledge dan Tasks | ☑ | 526 | `6c6d7c63` | dokumen | |
| L0.4 | Mockup keadaan bersama | ☑ | 530 | `d352d5bf` | dokumen | |
| L0.5 | Mockup splash | ☑ | 534 | `50eb9d61` | dokumen | |
| L0.6 | Mockup tata letak side chat | ☑ | 543 | `e7b202fa` | dokumen | |
| L0.7 | Mockup dialog Export | ☑ | 538 | `4e5990e1` | dokumen | |
| L0.8 | Tint ungu pemilih ikon + spec mockup | ☑ | 549 | `be1bc5e3` | mockup-spec 4/4 | |
| L-G | Revisi gerbang §3.6 | ☐ | | | | menunggu demo ulang keempat |
| L1.1 | Identitas subagen (ikon + tint) | ☑ | 547 | `80c0ae44` | offline + vitest | |
| L1.2 | Keadaan sesi dari server | ☑ | 546 | `29dd1ee7` | offline | |
| L1.3 | Field `task` di `subagent_activity` | ☑ | 539 | `c6d7f6d3` | offline 101 | |
| L1.4 | Kode galat stabil | ☑ | 556 | `23e0fae9` | offline + 10 tes | `services/agent/docs/kode-galat.md` |
| L1.5 | Notifikasi OS satu jalur | ☑ | 535 | `701605eb` | units | |
| L1.6 | IPC jendela side chat | ☑ | 544 | `6bdf89d9` | units + e2e; tinjauan keamanan pemilik OK | |
| L1.7 | WebAppFrame Electron | ☑ | 555 | `10ffcd42` | e2e 15/17 (2 gagal juga di main); tinjauan keamanan pemilik OK | widget CDN/Google Fonts diblokir |
| L2.1 | ListToolbar | ☑ | 536 | `9ed9467d` | vitest | |
| L2.2 | ToolList | ☑ | 552 | `ae74b70b` | vitest 12 | deskripsi 26 tool terkunci + ±22 tak ditawarkan belum ditulis (keputusan teks sebelum L3.5) |
| L2.3 | ReorderList | ☑ | 553 | `5ea13be6` | vitest 5 | teks aria-live disetujui pemilik |
| L2.4 | Simpan otomatis dan penjaga | ☑ | 537 | `37501546` | vitest | |
| L2.5 | Kartu peringatan + DockHint | ☑ | 541 | `e0581eae` | vitest | |
| L2.6 | Skeleton, Spinner, EmptyState | ☑ | 540 | `48a8cc20` | vitest | radius 4 px (mockup 5 px), keputusan pemilik |
| L2.7 | describeError + errorFrom 422 | ☑ | 558 | `5f7f2951` | vitest 482 | ±160 teks galat disetujui pemilik |
| L2.8 | Toaster | ☑ | 542 | `c074a7a1` | vitest | |
| L2.9 | SubagentAvatar | ☑ | 554 | `5d6e0c7c` | vitest 9 | radius 8 px (mockup 6 px), keputusan pemilik |
| L2.10 | Logo loader | ☑ | 550 | `9495e3df` | vitest | |
| L3.1 | Pemilih ikon/tint subagen | ☑ | 559 | `fb9462ef` | vitest + Electron terang/gelap | |
| L3.4 | Tool activity Collapsed/Expanded | ☑ | 565 | `9767247d` | Electron 24/24 | "Show timestamps"/"Show reasoning" di mockup tidak dibuat (pemilik: tidak) |
| L3.2 | Alias section Settings | ☑ | 573 | `5dfe7b69` | vitest + Electron (13 tes diganti ke Ctrl+N) | fallback section tak dikenal = Chat |
| L3.3 | Nama ramah di Settings | ☑ | 579 | `491290ae` | vitest + Electron | Usage: nama provider + ID di tooltip; Vision = Switch |
| L3.6 | Daftar MCP ringkas + filter | ☑ | 585 | `11b22c79` | vitest + Electron terang/gelap | rincian dibuka di tempat (pemilik: opsi 1) |
| L3.8 | Search settings | ☑ | 584 | `68bcb546` | vitest + Electron | "No results", tanpa petunjuk Ctrl K |
| L3.7a | Cari/filter Approvals, Browser sites, Vault | ☑ | 592 | `7cbc903f` | vitest + Electron 24/24 | teks "Search rules/sites/vault…" + filter Kind disetujui pemilik |
| L3.11 | Urutan model + Combobox | ☑ | 593 | `8da8a4ce` | vitest + Electron 22/22 | simpan otomatis, "Changes are saved as you go.", Order by cost di ⋯ tanpa Undo (pemilik setuju) |
| L3.15 | Dialog Export | ☑ | 595 | `f8e386a6` | vitest + Electron 18/18 | Markdown/HTML, chapters → heading, rentang; Plain text dihapus; **PDF ditunda** (pemilik) = sub-phase baru; Checkbox masuk pengecualian `controls-gate` |
| L3.5, L3.7b/c, L3.9, L3.10, L3.12–L3.14, L3.15b | Settings sisa | ☑ | 599, 604, 606, 608, 609, 611, 612, 615–617, 619, 624, 625 | `5c2fb4e4` | vitest + Electron per sub-fase | lewat cabang integrasi 3c, PR 622 `5c2fb4e4`; keputusan [keputusan-3c.md](keputusan-3c.md) |
| L4.1 | Landing | ☑ | 560 | `ba2961ce` | Electron 12/12 + activity-interaksi | cabang `isLanding` tidak disatukan (diterima pemilik) |
| L4.2 | Hapus wizard setup | ☑ | 578 | `39b39889` | vitest + Electron | |
| L4.3 | Keadaan kosong `#/pair` | ☑ | 572 | `cb5c7581` | vitest + Electron terang/gelap | `EmptyState` prop `title`; h3 15 px (mockup 17 px) |
| L4.7a | Tasks segmen + Activity | ☑ | 588 | `e9f0dd0e` | vitest + Electron 10/10 | Notifications tetap di Tasks (pemilik); pindah ke Settings = sub-phase baru |
| L4.4–L4.6, L4.7b/c, L4.8 | Halaman sisa | ☑ | 600, 603, 605, 609, 613, 618, 620, 625 | `5c2fb4e4` | vitest + Electron per sub-fase | lewat cabang integrasi 3c, PR 622 `5c2fb4e4`; keputusan [keputusan-3c.md](keputusan-3c.md) |
| L5.3 | Baris delegasi "Profil · tugas" | ☑ | 564 | `2a9e307d` | Electron 8/8 | avatar 16 px, ikon 13 px (diterima pemilik) |
| L5.6 | WebAppFrame UI | ☑ | 566 | `f99b86f5` | Electron 12/12 | komponen sudah sesuai 10b-4; hanya tes |
| L5.1 | Ringkasan giliran "Worked for Ns" | ☑ | 582 | `4b74df91` | vitest + backend + Electron | diperluas: frame `done` membawa token + `cost_usd` |
| L5.2 | Pulihkan keadaan sesi | ☑ | 596 | `780a3b08` | vitest + Electron | hanya preferensi tersimpan yang pulih; subagen/tugas latar/goal butuh kolom id pesan (skema baru, keputusan pemilik, belum) |
| L5.4 | Menu tata letak side chat | ☑ | 594 | `ef029ea1` | Electron 40/40 | sesuai mockup; "Open in window" ke L5.5 |
| L5.5, L5.7, L5.2b | Chat sisa | ☑ | 601, 607, 614, 626 | `5c2fb4e4` | vitest + Electron | migrasi 0074 (L5.2b); lewat cabang integrasi 3c, PR 622 `5c2fb4e4`; keputusan [keputusan-3c.md](keputusan-3c.md) |
| L6.1 | NotFound + errorComponent per route | ☑ | 586, 590 | `c5bf6546`, `9650a846` | vitest + Electron | 586 ter-merge saat CI merah (celah watcher, sudah diperbaiki); 590 memperbaiki muat ulang `?c=` |
| L6.3 | Kotak galat chat `describeError` | ☑ | 587 | `28c76786` | vitest + Electron | |
| L6.5 | Slash lewat DockHint | ☑ | 581 | `3c52553e` | vitest + Electron | teks hint disetujui pemilik |
| L6.2 | Skeleton, EmptyState, banner offline | ☑ | 602 | `5c2fb4e4` | vitest + Electron | lewat cabang integrasi 3c, PR 622 `5c2fb4e4`; keputusan [keputusan-3c.md](keputusan-3c.md) |
| L6.4 | Peringatan Auto ke `app_settings` | ☑ | 571 | `5ec93301` | vitest | migrasi sekali dari localStorage |
| L7.1 | Splash Electron | ☑ | 561 | `cca15316` | units 80 + Electron | `npm run dist` belum dijalankan |
| L7.4 | Judul memudar saat menunggu input | ☑ | 580 | `48adaf9a` | vitest + Electron | sidebar + toolbar |
| L7.2, L7.3 | Motion, virtualisasi | ☑ | 610, 621, 623 | `5c2fb4e4` | vitest + Electron | lewat cabang integrasi 3c, PR 622 `5c2fb4e4`; keputusan [keputusan-3c.md](keputusan-3c.md) |
| CI-1 | Percepat CI | ☑ | 568 | `a6d73adb` | run 43675054639 hijau | median sesudah belum terukur di PR satu lapisan |
| L8.1–L8.8 | Kebersihan + perataan i18n | ☐ | | | | |
| L9.1–L9.5 | Rilis 1.10.0 | ☐ | | | | |
| L10.1–L10.8 | Fase 14c, rilis 1.11.0 | ☐ | | | | |

Di luar tabel: P27 tema Tasku light (PR 532), 11.2zc write-ahead (PR 545), perbaikan `stage-app.mjs` salin `subagent-icons.json` (PR 563).

## Catatan
- Keputusan L1–L8 dan tabel keputusan R0 ada di rencana. Kata pemilik: "Saya juga mau mengaplikasikan aturan plan kita ini kedalam gerbang 3.6 dan plan seterusnya hingga rilis akhir … tetapi setelah itu kita tetap mengerjakan Rencana perbaikan pasca-audit demo 14b … dahulu."
- Sisa gerbang P11: demo ulang keempat (temuannya jadi sub-phase L-G) dan laporan akhir 11.3.

## Keputusan pemilik 2026-11-15
- Sisa 14b-L paralel semaksimal mungkin; L1 dan L2 mulai sebelum gerbang P11 lulus; L0.5–L0.7 paralel. Rincian lajur dan batas berkas: [rencana-14b-l-paralel.md](../design/rencana-14b-l-paralel.md).
- "Sebelum lanjut ke phase berikutnya, tunggu hingga semua ci hijau dan merge dahulu"; lalu jangan mulai gelombang berikutnya sampai pemilik memberi aba-aba.
- CI-1 (percepat CI) dikerjakan setelah PR 3a/3b merge dan sebelum gelombang 3c.
- Keputusan visual/teks per PR: lihat kolom "Beda tersisa" dan laporan sub-phase.
