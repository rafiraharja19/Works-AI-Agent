# Ubah Bot dan Team dari chat (mockup)
- Status: menunggu pemilik
- Diperbarui: 2026-12-31 (worker Orca task_d25e1ca3c38f, Sonnet)
- Branch / worktree: mockup-bot-dari-chat-2 di D:\Works-AI-Agent\avatar-tanpa-bingkai
- Langkah terakhir selesai: revisi mockup (pintu masuk hanya dari sidebar) dan uji peramban tanpa jendela
- Langkah berikutnya: pemilik memilih skenario; setelah itu baru disusun rencana fase. Belum ada kode produk.
- Menunggu: keputusan pemilik
- Rencana disetujui: belum ada
- Bahan: [mockup-bot-dari-chat.html](../design/mockup-bot-dari-chat.html)
- Aturan khusus alur: jangan mengubah PLAN.md atau rencana-fase-25-34.md dari alur ini

## Keputusan pemilik 2026-12-31
- Baris foto dan nama Bot di atas chat tidak dipakai: "cukup buka dari sidebar".
- Pintu masuk: tombol "..." dan klik kanan di baris Bot dan baris Team. Menu keduanya sama.

## Catatan
Permintaan awal: kurang suka harus masuk Settings untuk mengubah Team dan Bot. Halaman Settings › Teams & bots tetap ada; ini jalan tambahan dari sidebar.

Saran: Skenario 1 (panel kanan seperti Orca), karena chat tetap terlihat. Harganya isi sempit (360 px) dan pekerjaan lebih besar.

Temuan kode: baris Bot dan Team di `team-list.tsx` belum punya menu sendiri. Menu di `sidebar-recents.tsx` milik percakapan. Klik kanan di baris itu sekarang hanya memberi "Customize sidebar…" (`sidebar-arrange.tsx`), dan butir itu dipertahankan di menu baru.

Perlu keputusan pemilik:
1. Skenario 1 atau 2.
2. Tombol pin Team yang muncul saat disorot diganti "..." (menutupi waktu selama disorot); Pin/Unpin pindah ke menu. Di baris Bot, "..." menggantikan angka "need you" milik Boss selama disorot.
3. Kolom nama Bot (termasuk Boss) belum ada di UI; server sudah mendukung (`update_bot` di `services/agent/store/bots.py`).
4. Team tidak punya kolom "instruksi"; yang ada Description dan Team notes. Kolom sungguhan butuh perubahan server dan skema.
5. Bot hanya bisa diarsipkan (Boss tidak), tidak bisa dihapus.

Belum digambar: menu di mode rail 64 px.

Rujukan Orca: stablyai/orca `fb83d8cf587a21a8809f0a04da61cb1e968942b3`.
