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

## Tambahan (disetujui pemilik 2026-11-06): G4a dan G4b
Galeri G3 (`docs/status/komparasi/G3-galeri.md`, PR 277) menemukan 13 beda dari mockup. Mockup = sumber kebenaran, jadi semuanya disamakan. Keadaan yang tidak digambar mockup dibiarkan (pemilik meninjau galeri dan setuju).

| Irisan | Butir galeri | Model | Kriteria selesai |
|---|---|---|---|
| **G4a** Struktur grup dan kartu | 1 label grup ("Edited 1 file +4 −1", "Ran 3 commands · 1 failed · 9.4s", "Searched the web · 2 results · 1.8s"); 2 dua tingkat grup → kartu "$ perintah" ber-ikon ✓/✕; 3 durasi per baris; 4 kartu galat shell "✕ $ …" + "exit 1 6.1s" di kepala; 5 "(×N)" di samping perintah; 7 MCP/GitHub satu baris "GitHub · create_pull_request · 0.9s" | Sonnet high | Tes; galeri G3 dijalankan ulang, berdampingan dengan mockup sama; `komparasi/G4a.md` |
| **G4b** Baris khusus dan keadaan giliran (setelah G4a merge) | 6 Recalled baris sendiri di atas narasi, ikon memori; 8 "Open result" sesudah judul, ikon jam; 9 izin: header "Waiting for you", "Expires in m:ss", baris "Allowed once …" sesudah dijawab; 10 "Working… m:ss" di judul percakapan, chip "Queued: …" di atas composer; 11 dihentikan: banner merah "You stopped this response. [Retry]" + kartu "Stopped — a running command may still finish"; 12 "Reconnecting…" di tengah di atas composer; 13 ringkasan giliran dihentikan "… · stopped" | Sonnet high | Sama |

## Job lanjutan sesudah G4b (pemilik 2026-11-06: "Merge, perbaiki nanti")
- **G4c Jawaban izin tersimpan di backend.** Di PR 281, baris "Allowed once …" disimpan di memori UI (`lib/answered-approvals.ts`) dan dikunci menurut teks perintah. Akibatnya baris itu bisa muncul di giliran lain yang menjalankan perintah yang sama, padahal izin tidak diberikan di sana, dan baris itu hilang saat aplikasi ditutup. Perbaikannya: backend menyimpan jawaban izin per tool call dan mengirimnya bersama riwayat aktivitas, lalu UI membaca dari sana. Ini menyentuh backend; bila perlu migrasi, sesi berhenti dan bertanya.
- **Pil dock dihapus.** Dulu pil ini juga menjadi jalan pintas untuk menggulir ke kartu izin yang berada di luar layar. Fungsi itu ikut hilang; dicatat untuk ditinjau di 14b.12.
