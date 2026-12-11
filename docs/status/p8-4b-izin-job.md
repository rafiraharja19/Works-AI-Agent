# 14b 8.4b Add to job permissions di Inbox
- Status: selesai (sebelumnya: menunggu pemilik (PR terbuka, belum merge; suite backend penuh 5000 test 0 gagal); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-12 (sesi p8-4, Sonnet 5.5)
- Branch / worktree: fase-14b-p8-4b-izin-job di .claude/worktrees/fase-14b-p8-4-keputusan-inbox-82e696
- Langkah terakhir selesai: 8.4b (usulan dihitung backend, tombol di antara Allow once dan Deny, uji Electron terang+gelap 1280/1712)
- Langkah berikutnya: tinjauan keamanan main chat, izin merge pemilik
- Menunggu: tinjauan main chat / izin merge pemilik
- Rencana disetujui: keputusan pemilik 2026-11-12 (b) via main chat
- Bahan: docs/status/uji-14b/p8-4b/*.png, apps/desktop/test/p8-4b-izin-job-interaksi.mjs, services/agent/scripts/manual/seed_p8_4b.py
- Aturan khusus alur: DB nyata tidak disentuh (WORKS_DATA_DIR sementara)

## Catatan
- Usulan dihitung di backend (`job_envelope.propose_grant`), dikirim di `decision.grant` payload `GET /api/inbox` hanya untuk item ber-`job_id`. Klien: GET envelope (hash harus sama dengan `base_hash`), `PUT` amplop gabungan, `POST .../envelope/approve` dengan hash hasil PUT, lalu jawab opsi pertama kartu (Allow once).
- Aturan: tool berkas = folder tepat (list_dir/search_files: foldernya; lainnya: folder yang memuat berkas), tanpa `..`, harus absolut, folder harus sudah ada, bukan akar drive/terlindungi. Shell = satu pola `^<re.escape(segmen)>$` per segmen (teks segmen = token digabung spasi, persis yang dinilai `_shell_ok`); hanya bila amplop sudah punya folder tulis; ditolak bila ada sintaks terlarang, jaringan/interpreter, `..`, jalur di luar folder amplop, atau pola > 200 karakter. Amplop yang ada harus sudah disetujui (draf tidak ikut disetujui). Sudah tercakup = tanpa usulan.
- Batas: tool `outside_access`, `apply_patch`, `move_files` tidak diusulkan (target kartu tidak memuat semua jalur/akses). Shell dengan jalur di luar folder amplop (mis. `robocopy D:\Backup E:\`) tidak diusulkan; folder tidak dilebarkan otomatis.
- Uji offline: model tiruan membuat resume gagal, jadi kartu kembali menunggu setelah Allow once; amplop berubah dan `allows` run berikutnya diperiksa langsung lewat `job_envelope`.
