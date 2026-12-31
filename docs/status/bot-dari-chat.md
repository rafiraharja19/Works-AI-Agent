# Ubah Bot dan Team dari sidebar (38.14)

- Status: direncanakan, menunggu perintah mulai
- Diperbarui: 2026-12-31 (pekerja Orca, Sonnet 5.6)
- Branch / worktree: tab-per-bot-keputusan di D:\Works-AI-Agent\baris-learned
- Langkah terakhir selesai: pemilik memilih Skenario 1; rencana 38.14a-38.14e ditulis dan diselaraskan dengan mockup revisi (#1287)
- Langkah berikutnya: pemilik memberi perintah mulai
- Menunggu: perintah mulai
- Rencana disetujui: belum ada
- Bahan: [rencana-bot-dari-chat.md](../design/rencana-bot-dari-chat.md), [mockup-bot-dari-chat.html](../design/mockup-bot-dari-chat.html)
- Aturan khusus alur: urutan gabungan dengan 38.13 ada di bagian 5 rencana

## Keputusan pemilik 2026-12-31
- Skenario 1: panel kanan seperti Orca. Skenario 2 tidak dipakai.
- Baris foto dan nama Bot di atas chat tidak dipakai: "cukup buka dari sidebar".
- Pintu masuk: tombol "..." dan klik kanan di baris Bot dan baris Team. Menu keduanya sama.
- Sematkan Team pindah ke menu itu. Halaman Settings › Teams & bots tetap ada.

## Catatan
Temuan kode: baris Bot dan Team di `team-list.tsx` belum punya menu sendiri. Menu di `sidebar-recents.tsx` milik percakapan. Klik kanan di baris itu sekarang hanya memberi "Customize sidebar…" (`sidebar-arrange.tsx`), dan butir itu dipertahankan di menu baru.

Kolom nama Bot ditambah 38.10; hapus Bot ditambah 38.12a. Team tidak punya kolom instruksi (hanya Description dan Team notes).

Rujukan Orca: stablyai/orca `fb83d8cf587a21a8809f0a04da61cb1e968942b3`.
