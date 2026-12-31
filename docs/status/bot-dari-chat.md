# Ubah Bot dan Team dari sidebar (38.14)

- Status: disetujui 2026-12-31, menunggu 38.13b
- Diperbarui: 2026-12-31 (pekerja Orca, Sonnet 5.6)
- Branch / worktree: panel-baris-ringkas di D:\Works-AI-Agent\baris-learned
- Langkah terakhir selesai: rencana §3.4 diubah ke baris ringkas seperti mockup (item 271); 38.14c dan 38.14d dipecah menjadi c1-c3 dan d1-d2
- Langkah berikutnya: 38.14a setelah 38.13b, lalu urutan bagian 5
- Menunggu: 38.13b
- Rencana disetujui: 2026-12-31
- Bahan: [rencana-bot-dari-chat.md](../design/rencana-bot-dari-chat.md), [mockup-bot-dari-chat.html](../design/mockup-bot-dari-chat.html)
- Aturan khusus alur: urutan gabungan dengan 38.13 ada di bagian 5 rencana

## Keputusan pemilik 2026-12-31
- Skenario 1: panel kanan seperti Orca. Skenario 2 tidak dipakai.
- Baris foto dan nama Bot di atas chat tidak dipakai: "cukup buka dari sidebar".
- Pintu masuk: tombol "..." dan klik kanan di baris Bot dan baris Team. Menu keduanya sama.
- Isi panel memakai baris ringkas persis seperti mockup Skenario 1, bukan kartu Settings apa adanya (item 271).
- Sematkan Team pindah ke menu itu. Halaman Settings › Teams & bots tetap ada.

## Catatan
Temuan kode: baris Bot dan Team di `team-list.tsx` belum punya menu sendiri. Menu di `sidebar-recents.tsx` milik percakapan. Klik kanan di baris itu sekarang hanya memberi "Customize sidebar…" (`sidebar-arrange.tsx`), dan butir itu dipertahankan di menu baru.

Kolom nama Bot ditambah 38.10; hapus Bot ditambah 38.12a. Team tidak punya kolom instruksi (hanya Description dan Team notes).

Rujukan Orca: stablyai/orca `fb83d8cf587a21a8809f0a04da61cb1e968942b3`.
