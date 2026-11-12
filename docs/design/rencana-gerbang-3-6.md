# Rencana: tutup sisa temuan sebelum gerbang §3.6 (disetujui pemilik 2026-11-06)

## Context
Inventaris `docs/status/inventaris-n14b-1-39.md` (PR 274) menemukan temuan N14b-1 s.d. 39 yang masih menggantung. Gerbang §3.6 `rencana-14b.md` dibuka setelah irisan di bawah merge. Sub-fase berikutnya: 14b.3 Landing dan onboarding.

Keputusan pemilik (2026-11-06):
- N14b-24/25/26 dikerjakan sekarang, sebelum gerbang.
- N14b-5 pindah ke 14b.15. N14b-8/9 pindah ke 14b.R. N14b-35 pindah ke 14b.19. N14b-3 ditutup. N14b-29: Globe/Folder ikut 14b.20, Export pindah ke 14b.4. N14b-36 diuji ulang di G1.
- **N14b-6 dan N14b-7: mockup adalah sumber kebenaran desain.** Visual, perilaku, UI, dan cara kerja disamakan dengan mockup (`docs/design/mockup-14b.html`, mockup activity stream).

## Irisan (paralel, berkas terpisah; tiap irisan berhenti di PR)

| Irisan | Isi | Berkas utama | Model | Kriteria selesai |
|---|---|---|---|---|
| **G0** Dokumen | Merge-kan inventaris ke rencana: tiap ID yang dipindah mendapat baris di sub-fase tujuan; N14b-3 ditutup; N14b-6/7 dicatat "ikut mockup, G3"; N14b-24/25/26 "G1/G2"; N14b-36 "uji ulang di G1". Rencana ini disalin ke main. | `docs/design/rencana-14b.md`, `docs/status/inventaris-n14b-1-39.md`, rencana ini | Haiku medium | Setiap ID punya tujuan tertulis; tabel inventaris diperbarui |
| **G1** Sidebar dan ikon kanal (N14b-24, 25; uji N14b-36) | Logo W, New chat ikon +, kepadatan 34/30 px, label grup 11 px, lebar 240/56 px; SVG WhatsApp/Telegram buatan sendiri di `components/icons/` (`currentColor`, `aria-hidden`) di `ChannelIcon`, Settings › Remote, Inbox | sidebar, `components/icons/` | Sonnet high | Tes ikon; gerbang menolak `MessageCircle`/`Send` untuk kanal; Electron terang/gelap, rail/expanded, 125%, 600–1000 px; `komparasi/G1.md` |
| **G2** Menu Electron dari registri (N14b-26) | `app-menu.mjs` dibangun dari `lib/desktop-commands.ts`, termasuk Ctrl+K dan Ctrl+1…4 | `apps/desktop/src/app-menu.mjs`, `lib/desktop-commands.ts` | Sonnet medium | Tes kesetaraan registri-menu + mutasi merah; uji Electron; `komparasi/G2.md` |
| **G3** Ringkasan giliran, footer, pembatas goal ikut mockup (N14b-6, 7) | Redaksi, urutan, huruf, ikon berkas footer, dan letak pembatas goal (akhir giliran, sebelum composer) sama dengan mockup | `components/activity/*`, ringkasan giliran, footer perubahan | Sonnet medium | Tes; Electron terang/gelap berdampingan dengan mockup; `komparasi/G3.md` |

## Aturan
- Mockup = sumber kebenaran desain. Bila mockup tidak menggambarkan sesuatu atau bertentangan dengan `apple-design.md`, sesi berhenti dan bertanya ke pemilik (lewat main chat).
- Merge hanya dengan izin pemilik dan CI hijau (`gh pr merge --merge`).
