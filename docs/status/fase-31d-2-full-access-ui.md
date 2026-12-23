# 31d.2 UI mode Full access (2026-12-23)

Branch `fase-31d-2-full-access-ui` (dasar `a5429e47`). Sesi 1 sampai 3 selesai. PR ke `main` menunggu `ci-ok` dan persetujuan pemilik; jangan merge tanpa itu.

Sumber: `docs/design/adr-31d-full-access.md` (31d.2 dan Keputusan pemilik), `docs/design/mockup-31d-full-access.html` (disetujui), `docs/design/works-design.md`, `docs/contracts/ui-design.md`, `docs/contracts/git-ci-release.md`.

## Selesai

Sesi 1 (commit `3b9682f6`):

- Pilihan "Full access" tanpa dialog di pemilih mode chat, kontrol Team dan Bot, dan jadwal.
- Lencana di header chat dan Recents; composer memakai gaya warning pada pemilih mode.
- Pilihan nonaktif beralasan untuk Web Remote, chat baru, chat Bot, asal email/webhook, dan Bot di bawah Team.
- Teks penolakan selalu tampil di daftar aktivitas.
- `ChatModeBadge` dihapus (tidak dirender di mana pun) beserta 3 tesnya; satu tes lama `team-section.test.tsx` diganti.

Sesi 2:

- Awalan `[Full access]` di pesan Telegram dan WhatsApp (`channel_progress.full_access_prefix`), mengikuti mode yang berlaku untuk run itu; run yang dipicu orang lain tidak berawalan.
- Vitest untuk lencana Recents dan pilihan mode di jadwal.
- Lencana "Inherited from the team" di daftar Bot, lencana header di pengaturan Team, catatan Folders/Tools/Connectors di pengaturan Bot.
- `docs/security-model.md` §20 dan baris status ADR.

## Sesi 3

- `origin/main` digabung (`27d7c008`, PR #1091 dan #1093). Satu konflik di `segmented-control.tsx`: token E1 dan pilihan nonaktif dipertahankan.
- Electron nyata: `apps/desktop/test/full-access-31d2-interaksi.mjs`, 42 screenshot di `docs/design/screenshots/31d-2/`, 0 kegagalan.
- Dua cacat ditemukan lewat Electron dan diperbaiki (tes merah dulu): lencana Recents tidak berubah saat mode diganti (`sameConversationRow` mengabaikan `work_mode`); petunjuk jadwal masih menjanjikan persetujuan saat Full access dipilih.

### Verifikasi sesi 3

- `vitest related` semua berkas UI yang berubah, sesudah merge: 1244 lulus, 142 berkas. Sesudah dua perbaikan, `related` untuk berkasnya: 818 lulus, 97 berkas.
- Typecheck, build, lint: exit 0 (lint penuh sesudah merge: 0 error, 86 peringatan; sesudah perbaikan hanya berkas yang diubah).
- Python: `full_access` 60 OK, `work_mode` 12 OK, `channel` 74 dengan 3 gagal di worktree ini, 74 OK dari salinan kode yang sama di jalur lain.
- **Koreksi atas catatan sesi 2 soal `test_channel_signin` expired-link:** bukan cacat produk. `_assert_not_leaked` menolak teks `access-` di log, dan jalur worktree ini (`...full-access-ui...`) muncul di traceback. Di `origin/main` lulus. Tes tidak diubah.
- Venv bersama belum punya `claude-agent-sdk` (#1093); dipasang ke folder sementara dan dipakai lewat `PYTHONPATH`, venv tidak diubah.

## Hasil verifikasi (sesi 2)

- `npm run typecheck -w @works/ui`: bersih.
- `npm run lint -w @works/ui`: exit 0. Pada berkas yang diubah: 0 error, 5 peringatan `react-refresh` (tidak dibandingkan dengan dasar).
- `npm run build -w @works/ui`: exit 0 (ada peringatan ukuran chunk > 500 kB).
- Vitest terfokus (`full-access`, `chat-mode-picker`, `chat-toolbar-actions`, `team-section`, `bots-section`, `sidebar-recents`, `jobs-tab`, `workspace-tab-bar`, `components/activity`, `design-tokens`): 297 lulus, 0 gagal, 19 berkas.
- `vitest related` untuk semua berkas UI yang berubah di branch: 1214 lulus, 0 gagal, 142 berkas.
- Python (`run_offline_tests.py -k`): `full_access` 60 OK, `work_mode` 12 OK, `telegram` 111 OK, `whatsapp` 46 OK.
- Python `channel`: 74 tes, 3 gagal, semuanya `test_channel_signin.test_each_channel_rejects_expired_link_after_ten_minutes` (subtes telegram, whatsapp, email). Tes yang sama juga gagal pada ekspor commit `16f01df3`, sebelum perubahan kanal sesi 2 (di sana 2 subtes yang tampil: whatsapp, email). Tidak diperbaiki; periksa di CI.
- CRLF: tidak ada.
- Belum dijalankan: Electron, screenshot, CI.
- Sesi 1 melanggar urutan TDD: kode UI ditulis sebelum tes dijalankan merah. Diperiksa sesudahnya: pada sumber lama 10 dari 11 tes baru gagal. Tes sesi 2 dijalankan merah lebih dulu atau diperiksa merah pada sumber lama.

## Beda dari mockup (perlu disebut di PR)

- Web Remote: semua pilihan mode nonaktif (mockup: hanya Full access), karena backend menolak perubahan mode dari remote.
- Chat baru yang belum terkirim: Full access nonaktif (backend menolak menyimpannya sebagai mode terakhir).
- Kartu "If you lower the mode while it is working" di mockup pengaturan Bot tidak dibuat (tidak termasuk daftar sisa sesi 2).

## Celah untuk audit 31d.9 (tidak diperbaiki)

1. `GET`/`PUT` mode percakapan tidak melihat kebijakan Bot: `GET` mengembalikan mode tersimpan, `PUT full_access` di chat Bot berhasil tetapi diabaikan saat jalan.
2. Web Remote: chat Bot yang Full access berjalan tanpa kartu, tetapi UI remote tidak bisa menampilkan lencananya (`/api/bots` dan rute mode tidak ada di `remote_access.ALLOWED`).

Pesan kanal susulan (aksi yang diusulkan, pemberitahuan jadwal) tidak berawalan `[Full access]`; tercatat di `docs/security-model.md` §20.

## Serah terima: sesi 3 berhenti (batas 2 kali compact)

PR #1096 terbuka, CI pada `0bba3e6e` **merah**. Belum diperbaiki.

Sisa pekerjaan:
1. Job `ui`: 1 tes gagal dari 2699, `apps/ui/src/lib/text-sweep.test.ts`, aturan X-01 (kata "webhooks") pada `apps/ui/src/components/chat-mode-picker.tsx:76` (`"Not available for chats from email or webhooks."`). Ganti kalimatnya tanpa kata itu, atau beri entri `EXCEPTIONS` beralasan. Tidak ada tes lain yang memuat string itu (sudah di-grep). Verifikasi dari `apps/ui`: `rtk bypass npx vitest run src/lib/text-sweep.test.ts --maxWorkers=2`.
2. Job `desktop`: `test:fase-34-5-terminal-tab` gagal dengan `timeout CDP Input.dispatchKeyEvent` pada tema gelap. Dugaan flaky (belum dibuktikan); branch ini tidak menyentuh tab terminal dan main terakhir hijau. Jalankan ulang lewat push di langkah 1; bila gagal lagi, selidiki.
3. Kawal `ci-ok` sampai hijau (`rtk bypass gh pr checks 1096`). Jangan merge.
4. Perbarui SHA dan hasil verifikasi di badan PR, lalu kirim `worker_done` (task `task_34c8e549891d`, dispatch `ctx_5354fb8928ed`). Persetujuan screenshot oleh pemilik masih menunggu.
