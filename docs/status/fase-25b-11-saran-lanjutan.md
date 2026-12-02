# Fase 25b.11 Saran lanjutan
- Status: menunggu pemilik
- Diperbarui: 2026-12-02 (sesi worktree 25b.11, Sonnet)
- Branch / worktree: fase-25b-11-saran-lanjutan di D:/Works-AI-Agent/fase-25b-11-saran-lanjutan
- Langkah terakhir selesai: `chat-suggestions.tsx` diselaraskan ke mockup tab 24; tes baru `chat-suggestions.test.tsx` (7 kasus); typecheck, lint, vitest hijau
- Langkah berikutnya: CI `ci-ok` hijau, lalu merge oleh main chat setelah 25b.0
- Menunggu: uji Electron nyata terang+gelap belum dijalankan (butuh data analisis berkas palsu); merge oleh main chat
- Rencana disetujui: [rencana-fase-25-34.md](../design/rencana-fase-25-34.md) baris 25b.11
- Aturan khusus alur: hanya `chat-suggestions.tsx` dan tesnya; tanpa `styles.css`

## Catatan
- Popover: radius 12, `border-border-strong bg-background shadow-popover`; kepala `text-callout` 600 + `IconButton` tutup; baris bernomor kotak 20 px `bg-surface-2` bergaris `border-t`; baris pertama tersorot (`data-active`); "Something else" = baris pensil, membuka input + `Button` primary sm "Send"; kaki: petunjuk 12 abu + `Button` plain "Skip".
- Interaksi: klik, angka 1-4, ↑↓ (memutar) + Enter. Sebelum ini angka dan panah belum ada di komponen; ditambahkan sesuai baris rencana.
- `ask-surface` dilepas (membuat baris nonaktif berlatar abu); `outline-none` dihapus karena tes `a11y-14-5-a` melarangnya.
- Tidak ada tes lama untuk komponen ini, jadi tidak ada yang disesuaikan.
