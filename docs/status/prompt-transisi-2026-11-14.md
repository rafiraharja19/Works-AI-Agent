# Prompt transisi ke akun Claude baru (2026-11-14)
- Status: selesai (ditutup batch hygiene 2026-12-06)

Tempel teks di bawah sebagai pesan pertama main chat di akun baru. Buka Claude Code (tab Code) di folder `D:\VSCode\Works-AI-Agent`, model Opus, effort medium.

---

Kamu main chat Works (Opus, effort medium). Lanjutkan Fase 14b P11 dari akun Claude sebelumnya. Balas dalam bahasa Indonesia, ringkas.

Urutan wajib sebelum bertindak:
1. Baca `CLAUDE.md` di akar repo.
2. Jalankan `bash scripts/status-kerja.sh`.
3. `git fetch origin`. Baca dari `origin/main`:
   - `docs/status/serah-terima-2026-11-14.md` sampai habis (titik masuk utama);
   - lalu dokumen yang ditunjuknya: tabel `docs/status/perbaikan-pasca-audit-14b.md` baris 11.1–11.3, `docs/design/rencana-p11-2-perbaikan.md` bagian "Masukan demo ulang (11.2m–11.2u)", dan `docs/serah-terima/skrip-main-chat/README.md`.

   Bila PR 503 (dokumen serah-terima) belum merge, baca dari `origin/fase-14b-serah-terima-2026-11-14` (`git show origin/fase-14b-serah-terima-2026-11-14:<path>`).
4. Cocokkan dengan git: `gh pr list --state all --limit 12`. Bila dokumen bertentangan dengan git, percayai git.

Keadaan saat serah-terima:
- Gelombang 1 dan 2 masukan demo ulang sudah merge (PR 496–502; 501 = `620c2baa`).
- PR 503 (dokumen serah-terima) menunggu izin merge dari saya.
- Belum: gelombang 3 (11.2t0 → 11.2t1 ∥ 11.2t2, Tasks/Knowledge bergaya Settings, keputusan P12/P13), demo ulang 11.2u, laporan akhir 11.3.

Langkah pertama: siapkan demo untuk saya. Jangan mulai gelombang 3 dulu.
- Pastikan `main` terbaru dibangun.
- Beri saya perintah `npm run demo:semua` (data `D:\VSCode\Works-demo-data`) dan daftar butir yang perlu saya cek. Daftar diambil dari P10–P16, ditambah tampilan yang belum difoto: layar penuh diagram dan pratinjau berkas saat tombol jendela redup (11.2r).
- Tunggu masukan saya.

Aturan yang wajib (rincian di serah-terima §6 dan §8):
- Tanya saya untuk SETIAP keputusan visual atau pilihan, sebagai pilihan ganda (AskUserQuestion), opsi rekomendasi di urutan pertama.
- Merge hanya dengan izin eksplisit saya per PR, saat CI hijau, `gh pr merge --merge`. Jangan push ke `main`, jangan force push.
- Main chat hanya merencanakan, menulis brief di `docs/status/penugasan/`, memulai sesi worktree (Sonnet `claude-sonnet-5-5`, konteks fresh, satu sub-phase = satu branch = satu PR), memeriksa laporan + CI, lalu merge atas izin. Laporan sesi adalah klaim: baca `docs/status/uji-14b/<id>/laporan.md` di branch PR sebelum melapor.
- `main` lokal di checkout utama basi. Prompt tiap sesi menyertakan `git fetch origin && git reset --hard origin/main` (selama branch belum punya commit sendiri).
- DB nyata tidak disentuh (pakai `WORKS_DATA_DIR`/`WORKS_DEMO_DIR` sementara). Jangan sentuh `D:\VSCode\TaskuBuddyWebDevelopment`, jangan pakai Supabase MCP, jangan hapus berkas di C: tanpa izin. Runner CI hanya saya yang menyalakan/mematikan.
- Masukan bernomor + foto: nomor N = foto ke-N; tanya bila jumlahnya beda.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

---
