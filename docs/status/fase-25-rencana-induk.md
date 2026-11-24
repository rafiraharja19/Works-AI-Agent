# Fase 25 Rencana induk 25–34 + mockup UI
- Status: Tahap A, mockup direvisi agar patuh `works-design.md`; BERHENTI menunggu pemilik menyetujui atau merevisi mockup
- Diperbarui: 2026-11-24 (Works Planner)
- Branch / worktree: fase-25-rencana-induk di D:\Works-AI-Agent\fase-25-rencana-induk
- Langkah terakhir selesai: audit 7 dokumen, keputusan KB-1..9, pilihan visual mockup (di bawah), revisi mockup ke acuan desain Works (PR 750, 2026-11-24)
- Langkah berikutnya: pemilik meninjau `docs/design/mockup-fase-25-34.html`; setelah disetujui, Tahap B menulis `docs/design/rencana-fase-25-34.md` dan memperbarui `docs/PLAN.md`
- Menunggu: persetujuan mockup
- Draf rencana: docs/design/rencana-induk-draf/draf-rencana-fase-25-34.md (disetujui pemilik 2026-11-24 sebagai arah; final setelah mockup)

## Pilihan visual pemilik (2026-11-24)
| Bagian | Pilihan |
|---|---|
| A1 letak Always allow | Opsi kedua dari tiga di kartu: 1 Allow, 2 Always allow…, 3 Deny; "Always allow…" membuka panel Edit rule di dalam kartu |
| A1 Edit rule | Kolom pola terisi saran, cakupan This folder / Everywhere, pratinjau "Matches", Save rule / Cancel |
| A2 kartu rahasia | Kartu di chat (juga di Inbox): layanan, nama `secret:`, input tersamar + Show, kalimat "The model never sees the value.", Save / Cancel |
| D1 tabel kunci | Baris Google Gemini di segmen API keys bisa dibuka menjadi daftar kunci (status, …abcd, panggilan, token, ⋯); Import keys dan Reset cooldowns di kepala daftar |
| D1 impor | Sheet textarea satu kunci per baris + pratinjau langsung (ditemukan, duplikat, bukan kunci, total dari 50) |
| D4 letak | Bagian "Popular MCPs" di puncak pane Plugins; segmented ikon 3 / 5 / 1 di kanan judul; mode 5 menyembunyikan deskripsi dan "By" |
| D5 chip | Pil latar aksen dengan ikon + nama, dihapus sekali Backspace |
| D5 filter | Ketik langsung di composer setelah `/`; dasar panel hanya petunjuk "Type to filter · ↑↓ to move · Enter to choose" |
| D2 pilih berkas | Teks bernomor (nama, ukuran, tanggal) + tombol inline angka dan Cancel di Telegram; WhatsApp balas angka |
| D2 kartu kirim | Nama, ukuran, path lengkap, peringatan bila di luar folder kerja; Allow / Deny (WA "1. Allow / 2. Deny") |
| D2 tombol cepat | Telegram: tombol "Send <berkas> here" di bawah jawaban (maks 3, lebih = "Send files…"); WA: "Reply 1 to get <berkas>"; tetap membuka kartu izin |
| D3 pemilih model | Dropdown dengan saran agent; model di atas model induk boleh dipilih dengan peringatan kuning |
| D3 merge | "Merge into <cabang induk>…" lokal tanpa push lewat ConfirmDialog; mati bila worktree kotor atau konflik; lalu "Clean up worktree…" |

## Revisi ke acuan desain Works (2026-11-24)
Mockup disesuaikan dengan `docs/design/works-design.md` (§2–§5, §8, §13):
- Composer radius 16 px (`--r-composer`), tombol + kiri bawah dan kirim 32 px (mati saat kosong).
- Tray menjadi popover radius 12; kotak di ponsel radius 12 (14 tidak ada di skala).
- Pil perintah `/` berbentuk chip (radius 999, 13 px).
- Monogram Popular MCPs netral (`surface-2` + teks utama), tanpa warna merek hex (KB-5).
- Tema gelap menambah `--danger` `#ff453a`; tema bawaan mengikuti `prefers-color-scheme` bila hash tanpa `theme`.
- Transisi memakai `--ease-standard`; tekan `scale(.98)` mati saat reduced motion.
- Ukuran huruf 10 px diganti 11 px (meta); blok CSS ganda dihapus.
