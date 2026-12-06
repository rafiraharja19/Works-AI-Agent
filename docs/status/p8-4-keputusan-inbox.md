# 14b 8.4 Keputusan langsung di Inbox (8.4a)
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, belum merge); ditutup batch hygiene 2026-12-06)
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

## 8.4b (dijeda)
Dijeda atas permintaan pemilik 2026-11-12. Branch `fase-14b-p8-4b-izin-job`, PR belum dibuka. Berkas status rinci: `docs/status/p8-4b-izin-job.md`.

**Selesai (sudah di-push):**
- Backend: `job_envelope.propose_grant` (folder tepat untuk tool berkas, pola `^<re.escape(segmen)>$` per segmen untuk shell; tolak `..`, sintaks terlarang, jaringan, jalur di luar folder amplop, draf belum disetujui, sudah tercakup); `decision.grant` di payload inbox hanya untuk item ber-`job_id`. Tes: `GrantTests` di `test_job_envelope.py` dan 2 tes di `test_inbox.py` (33 + 15 lulus).
- UI: tombol "Add to job permissions" di antara Allow once dan Deny, "Allow for this chat" disembunyikan untuk item job, teks "adds: ...", alur GET envelope (cek `base_hash`) → PUT → approve(hash) → Allow once. Tes vitest 4 kasus; vitest penuh 1319 lulus, typecheck bersih, lint 0 error.
- Electron terang+gelap 1280/1712: 12 pemeriksaan OK (`apps/desktop/test/p8-4b-izin-job-interaksi.mjs`, screenshot `docs/status/uji-14b/p8-4b/`).

**Tersisa:**
- Suite backend penuh (`run_offline_tests.py`) belum dijalankan sampai selesai pada kode akhir (dihentikan saat jeda; `-k envelope` dan `-k inbox` hijau). Sebelumnya, pada kode 8.4a: 4983 test, 0 gagal.
- Buka PR dengan isi tinjauan keamanan yang sudah ditulis (draf: scratchpad sesi, ringkasannya ada di `docs/status/p8-4b-izin-job.md` Catatan); laporkan hasil suite penuh.

**Langkah lanjut (setelah pesan "LANJUT 8.4b"):** jalankan suite backend penuh di latar, lalu `gh pr create --base main --head fase-14b-p8-4b-izin-job`, lapor ke main chat, jangan merge.

**Dilanjutkan 2026-11-12:** suite backend penuh 5000 test, 0 gagal; vitest 1319 lulus; Electron 12 pemeriksaan OK. PR 8.4b dibuka dari `fase-14b-p8-4b-izin-job`.
