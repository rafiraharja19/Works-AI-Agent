# Status: fase 25b.7 Diagram
- Status: selesai (ditutup batch hygiene 2026-12-06)

- Diperbarui: 2026-12-02
- Branch: `fase-25b-7-diagram` · Worktree: `D:\Works-AI-Agent\fase-25b-7-diagram`
- Keadaan: implementasi dan uji lokal selesai; PR ke `main`. Jangan merge tanpa izin pemilik.
- Langkah berikutnya: CI `ci-ok` hijau, lalu laporan ke main chat.
- Rencana: baris 25b.7 di [rencana-fase-25-34.md](../design/rencana-fase-25-34.md), mockup tab `diagram`.
- Berkas: `apps/ui/src/components/chat-artifact-diagram.tsx`, tesnya, `apps/desktop/test/25b-7-diagram-interaksi.mjs`, berkas ini, bukti. Tidak ada berkas di luar daftar irisan.

## Keputusan pemilik (2026-12-02)

1. "View source" adalah item bercentang di menu ⋯ yang membuka/menutup `CodeView` di bawah kanvas.
2. Blok ```mermaid di teks jawaban berbingkai kartu dengan kepala yang sama, judul "Diagram", tanpa Expand. Cukup diubah di komponen Diagram.
3. "Fit to screen" tetap ada, sebagai kaki kartu.

## Yang berubah

- Kartu inline memakai `ChatBlock`. Kepala: Copy, menu ⋯ (Save as SVG, Save as PNG, View source), Expand.
- Zoom (− 100% +) tersegmen di pojok kanan bawah kanvas, tampil saat hover/fokus.
- Gagal digambar: kotak bergaya callout bad (kelas token; belum ada komponen `Callout` bersama) + tombol "Try to fix"; menu hanya berisi View source.
- Layar penuh: dialog radius 12, satu tombol "Exit fullscreen".
- Panel pratinjau: tanpa bingkai, aksi sebagai baris di atas kanvas.
- Tema mermaid: font 13px, garis `border-strong`, sudut node 8. Hex cadangan ekspor PNG tetap (S10).
- Bug lama diperbaiki: fokus tidak kembali ke tombol Expand setelah layar penuh ditutup.
- Blok ```mermaid: kartu menimpa gaya `[&_h3]` milik `chat-markdown.tsx` dan diberi lebar pasti, supaya judul tidak membesar dan kartu tidak menyusut.

## Beda piksel dari komponen/token bersama (diputuskan pemilik 2026-12-02: pertahankan app)

| Bagian | Mockup | App |
|---|---|---|
| IconButton secondary: latar | --bg (terang rgb(255,255,255), gelap rgb(28,28,30)) | surface-2 (terang rgb(229,229,234), gelap rgb(58,58,60)) |
| Target sentuh di 720px: IconButton / tombol zoom / Try to fix | 28 / 26.8 / 26.8px | 40px |
| Tombol zoom di 1280: font / tinggi | 13px / 26.8px | 12px / 24.8px |
| DropdownMenu: latar | terang #fff, gelap rgb(28,28,30) | terang rgb(242,242,247), gelap rgb(17,17,19) |
| DropdownMenu: padding / padding item / font item | 4 / 6x10 / 13px | 3 / 5x8 / 12px |
| Callout: latar | terang rgba(215,0,21,.12), gelap rgba(255,69,58,.18) | token `status-danger-bg`: rgba(255,59,48,.12) / rgba(255,69,58,.12) |
| Callout: teks tebal | 700 | 600 |
| Try to fix: tinggi / font / tebal | 26.8px / 13px / 400 | 28px / 12px / 600 |
| Try to fix: latar / warna teks | --bg / danger-text (rgb(188,27,17), gelap rgb(255,122,114)) | surface-2 / hitam, gelap putih |

Ukuran lain (kartu, kepala, padding kanvas 18/14, latar/garis/radius/font/warna node, warna garis, posisi/latar/radius/padding/celah zoom) sama dalam 0,5px.

## Beda lain (tidak diukur piksel)

- Bentuk dan lebar node serta panah digambar mermaid.
- Bila Google Drive tersambung, Save as SVG/PNG menjadi submenu; item memakai ikon dan centang bawaan menu.
- Pesan galat "Invalid Mermaid syntax"; mockup menampilkan rincian baris.
- Aksi kepala muncul saat hover/fokus (perilaku `ChatBlock` 25b.0).
- "Fit to screen" di kaki kartu (keputusan 3).
- Kartu blok ```mermaid mengisi kolom teks jawaban: 8px lebih masuk di tiap sisi daripada kartu artefak.
- Saat hover di 1280, kontrol zoom dapat menutupi node paling kanan-bawah diagram lebar.

## Verifikasi

- typecheck lulus; eslint komponen dan tesnya 0 galat.
- Vitest per berkas lulus (180 tes): chat-artifact-diagram, controls-gate, design-tokens, settings/primary-buttons, raw-buttons, a11y-14-5-a.
- Electron nyata `apps/desktop/test/25b-7-diagram-interaksi.mjs`: 74 cek lulus (terang/gelap, 1280/720, keyboard dan klik, simpan SVG/PNG, View source, Fit to screen, Try to fix, panel, layar penuh).
- Bukti: `docs/status/komparasi/bukti/fase-25b-7/` (nilai ukur di `hasil-25b-7.json`).

## Susulan (tidak dikerjakan di irisan ini)

- `apps/desktop/test/mockup-ukur.mjs`: `close()` menghapus profil lewat `setTimeout` yang dapat melempar `EPERM` tak tertangkap dan menutupi galat asli.
