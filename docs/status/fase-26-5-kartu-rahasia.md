# Fase 26.5: UI kartu rahasia

- Status: menunggu-pemilik
- Diperbarui: 2026-12-03 (sesi ad7bfb0d, Sonnet)
- Branch / worktree: fase-26-5-kartu-rahasia (`.claude/worktrees/heuristic-sinoussi-352532`, cabang lokal `fase-26-5-lanjut`, push ke `HEAD:fase-26-5-kartu-rahasia`)
- Langkah terakhir selesai: baris A11 works-design.md (§13 dicek, tanpa perubahan teks), merge origin/main, push; PR #861 ke main dibuka dan di-bind
- Langkah berikutnya: pastikan `ci-ok` PR #861 hijau, lalu persetujuan pemilik atas screenshot
- Menunggu: CI PR #861 (pending saat ditulis) dan persetujuan pemilik; Auto-fix belum diaktifkan
- Rencana disetujui: baris 26.5 `docs/design/rencana-fase-25-34.md`
- Bahan: mockup `docs/design/mockup-fase-25-34.html` tab A2; `apps/ui/src/components/secret-card/`; `apps/desktop/test/p26-5-kartu-rahasia-interaksi.mjs`; `docs/design/screenshots/fase-26-5/`
- Aturan khusus alur: nilai rahasia tidak boleh tersimpan di state chat, store, localStorage, atau log sesudah Save/Cancel; input dikosongkan sesudah dikirim; vitest membuktikan keduanya; screenshot terang/gelap wajib; jangan merge

## Sisa pekerjaan
1. Baca CI PR https://github.com/rafiraharja19/Works-AI-Agent/pull/861 sampai `ci-ok` hijau.
2. Tunggu persetujuan pemilik atas screenshot; jangan merge.

## Sudah diverifikasi
- Electron nyata: `node apps/desktop/test/p26-5-kartu-rahasia-interaksi.mjs` 80/80 (terang+gelap, 720/1280/1920, chat dan Inbox; perlu `npm run build -w @works/ui`). Hanya 2 gambar dilihat langsung; perbaikan tepi tombol dicek lewat computed style.
- UI sesudah perbaikan tombol: vitest `src/components/secret-card` 17/17, `npm run typecheck` bersih.
- Backend (`run_offline_tests.py -k`, sesi sebelumnya): tools_secret 17, tool_activity 10, activity 20, ask_user 14, pending 39, tools_local 75 (1 skip), resume 75, chat 93; semua OK.
- UI (sesi sebelumnya): vitest 6 berkas, 65 lulus; lint 0 galat (62 warning fast-refresh).
- Lint UI sesudah perbaikan tombol: 0 galat, 62 warning (2026-12-03).
- Belum: suite UI penuh (CI).

## Keputusan pemilik (K1-K4, lewat main chat)
- K1: generik; tersimpan = ikon centang + "Saved as secret:nama"; batal = "Key not added."; jenis kunci tidak disebut.
- K2: judul "Works needs an API key"; tautan "Get a key at <host>" dari field `url` opsional tool `request_secret`: hanya https, dibatasi panjang, host tampil jelas, dibuka lewat jalur tautan eksternal app.
- K3: "secret:nama already has a value. Saving replaces it." dengan tombol "Replace" bergaya danger.
- K4: tidak ada UI desktop baru untuk permintaan dari kanal.

## Untuk ditunjukkan ke pemilik bersama screenshot
- Di Inbox, kartu rahasia disarangkan di dalam baris item; mockup tidak menggambar penempatan ini.

## Temuan di luar 26.5 (tidak diperbaiki)
- Inbox: pilihan keputusan berlabel sangat panjang (data seed "AskUser · pilihan tunggal") menjadi tombol `whitespace-nowrap` selebar 1410px dan memunculkan gulir horizontal. Skrip uji 26.5 menghapus kartu seed itu.
