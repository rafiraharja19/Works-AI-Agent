# 14b 8.4 Keputusan langsung di Inbox (8.4a)
- Status: menunggu pemilik (PR terbuka, belum merge)
- Diperbarui: 2026-11-12 (sesi p8-4, Sonnet 5.5)
- Branch / worktree: fase-14b-p8-4-keputusan-inbox di .claude/worktrees/fase-14b-p8-4-keputusan-inbox-82e696
- Langkah terakhir selesai: 8.4a (payload inbox + Allow once/Deny/Approve/Review and install + Done); uji Electron terang+gelap 1280/1712
- Langkah berikutnya: 8.4b "Add to job permissions" (folder + pola shell persis, PUT envelope lalu approve hash, tinjauan keamanan), hanya item ber-`job_id`
- Menunggu: tinjauan main chat, izin merge pemilik
- Rencana disetujui: keputusan pemilik 2026-11-12 (a, b, c) via main chat
- Bahan: docs/status/uji-14b/p8-4/*.png, apps/desktop/test/p8-4-inbox-interaksi.mjs
- Aturan khusus alur: DB nyata tidak disentuh (WORKS_DATA_DIR sementara)

## Catatan
- Payload `GET /api/inbox`: item `question` bertipe `approval` membawa `decision` (pending_id, question, tool, target, job_id, opsi). Kartu lama tanpa id opsi dijawab dengan label. Kartu bukan `approval`, bertanya lebih dari satu, atau input bebas: hanya tautan ke chat.
- Done: backend mengembalikan struk finalisasi kartu 24 jam terakhir (`pending_tool_call_receipts`, tanpa migrasi). Teks pertanyaan sudah terhapus bersama kartu, jadi detail Done generik. Tidak mencakup kartu yang dibatalkan/ditolak lewat DELETE (tidak meninggalkan jejak) atau item skill/tool/plugin/mcp yang diputuskan di tempat lain; item yang diputuskan dari Inbox tetap redup "Done" selama halaman terbuka bila backend belum melaporkannya.
- Jawaban dari Inbox = `POST /api/chat/ask-user-response` yang sama dengan chat; aliran SSE dibatalkan klien (run jalan di backend).
- Approve/Reject langsung untuk tool, plugin, MCP; skill tetap "Review and install" (tautan ke Knowledge).
- Uji offline tidak bisa memfinalisasi resume (kunci model tiruan): kartu kembali menunggu. Arah chat → Inbox diuji dengan struk yang ditulis ke DB sementara.
