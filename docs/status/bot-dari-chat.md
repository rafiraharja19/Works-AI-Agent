# Ubah Bot dan Team dari chat (mockup)
- Status: menunggu pemilik
- Diperbarui: 2026-12-31 (worker Orca task_5e8d81474c60, Sonnet)
- Branch / worktree: mockup-bot-dari-chat di D:\Works-AI-Agent\kartu-berkas-rahasia
- Langkah terakhir selesai: mockup dua skenario dan uji peramban tanpa jendela
- Langkah berikutnya: pemilik memilih skenario; setelah itu baru disusun rencana fase. Belum ada kode produk.
- Menunggu: keputusan pemilik
- Rencana disetujui: belum ada
- Bahan: [mockup-bot-dari-chat.html](../design/mockup-bot-dari-chat.html)
- Aturan khusus alur: jangan mengubah PLAN.md atau rencana-fase-25-34.md dari alur ini

## Catatan
Permintaan pemilik 2026-12-31: kurang suka harus masuk Settings untuk mengubah Team dan Bot. Halaman Settings › Teams & bots tetap ada; ini jalan tambahan dari chat.

Saran: Skenario 1 (panel kanan seperti Orca), karena chat tetap terlihat. Harganya isi sempit (360 px) dan pekerjaan lebih besar.

Perlu keputusan pemilik (juga ditandai di mockup):
1. Kepala chat berisi foto dan nama Bot belum ada di 1.13.2.
2. Kolom nama Bot (termasuk Boss) belum ada di UI; server sudah mendukung (`update_bot` di `services/agent/store/bots.py`).
3. Team tidak punya kolom "instruksi"; yang ada Description dan Team notes. Kolom sungguhan butuh perubahan server dan skema.
4. Bot hanya bisa diarsipkan (Boss tidak), tidak bisa dihapus.

Rujukan Orca: stablyai/orca `fb83d8cf587a21a8809f0a04da61cb1e968942b3`.
