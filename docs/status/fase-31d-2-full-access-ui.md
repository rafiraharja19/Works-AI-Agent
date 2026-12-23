# 31d.2 UI mode Full access: serah terima (2026-12-23)

Branch `fase-31d-2-full-access-ui` (dasar `a5429e47`). Belum ada PR, belum ada CI. Berhenti karena batas 2 compact; main chat diminta memecah sisa pekerjaan.

Sumber: `docs/design/adr-31d-full-access.md` (31d.2 dan Keputusan pemilik), `docs/design/mockup-31d-full-access.html` (disetujui), `docs/design/works-design.md`, `docs/contracts/ui-design.md`, `docs/contracts/git-ci-release.md`.

## Selesai (commit `3b9682f6`)

- Butir 1: pilihan "Full access" tanpa dialog di `chat-mode-picker.tsx`, `team-controls.tsx` (Team dan Bot), dan jadwal (`jobs-tab.tsx`, `tasks-api.ts`).
- Butir 2: lencana di header chat (`FullAccessBadge`) dan Recents; composer memakai gaya warning pada pemilih mode.
- Butir 3: pilihan nonaktif beralasan untuk Web Remote, chat baru, chat Bot, asal email/webhook, dan Bot di bawah Team.
- Butir 5: `refusalText` di `lib/activity/label.ts`, selalu tampil di `activity-group.tsx` dan `activity-compact.tsx`.
- Butir 6: sudah dipaksa backend (`set_last_mode` menolak `full_access`).
- `ChatModeBadge` dihapus (tidak dirender di mana pun) beserta 3 tesnya; satu tes lama `team-section.test.tsx` diganti.

## Sisa

1. Butir 4: awalan `[Full access]` di pesan kanal. Belum ada kode. Rencana: helper di `services/agent/channel_progress.py` memakai `work_mode.live_mode(run_context.RunContext(conversation_id=..., channel=...))` (sudah mencakup kebijakan Bot dan asal orang lain); pakai pada gelembung progres serta pesan akhir, pertanyaan, dan gagal di `telegram_gateway.py` (`_follow`, sekitar baris 530-583) dan `whatsapp_gateway.py` (`_follow`, sekitar baris 455-485). Di Full access, buang catatan `AUTO_RAN_NOTE` ("Auto mode"). Tes Python dulu, harus gagal; pola ada di `test_telegram_progress.py`.
2. Vitest untuk lencana Recents dan pilihan jadwal (belum ada).
3. Jalankan ulang Vitest terfokus: `full-access`, `chat-mode-picker`, `chat-toolbar-actions`, `team-section`, `bots-section`, `sidebar-recents`, `jobs-tab`, `workspace-tab-bar`, `components/activity`.
4. Build (`rtk vite build`).
5. `docs/security-model.md` §20 dan baris status ADR.
6. Electron nyata (`WORKS_DATA_DIR` sementara, `NO_PROXY=127.0.0.1,localhost`), screenshot terang dan gelap di 1280 dan 720 px ke `docs/design/screenshots/31d-2/`, bandingkan dengan mockup, checklist §13 di isi PR.
7. PR ke `main`, kawal `ci-ok`, JANGAN merge. Perlu persetujuan pemilik lewat screenshot.

## Hasil verifikasi

- `npm run typecheck -w @works/ui`: bersih.
- ESLint pada berkas yang diubah: 0 error, 5 peringatan `react-refresh` (belum dibandingkan dengan dasar).
- Vitest: putaran pertama 105 lulus, 4 gagal dari 109; diperbaiki. Setelah itu `full-access.test.tsx` 11/11 lulus. Gabungan belum dijalankan ulang setelah perbaikan terakhir.
- Urutan TDD dilanggar: kode UI ditulis sebelum tes dijalankan merah. Diperiksa sesudahnya: pada sumber lama 10 dari 11 tes baru gagal (`lib/full-access.ts` tetap ada karena berkas baru).
- CRLF: tidak ada.
- Belum dijalankan: build, tes Python, Electron, screenshot, CI.

## Beda dari mockup (perlu disebut di PR)

- Web Remote: semua pilihan mode nonaktif (mockup: hanya Full access), karena backend menolak perubahan mode dari remote.
- Chat baru yang belum terkirim: Full access nonaktif (backend menolak menyimpannya sebagai mode terakhir).
- Belum dibuat: lencana "Inherited from the team" di daftar Bot, lencana header di pengaturan Team, catatan Folders/Tools/MCP di pengaturan Bot.

## Celah backend (dilaporkan, tidak diperbaiki)

1. `GET`/`PUT` mode percakapan tidak melihat kebijakan Bot: `GET` mengembalikan mode tersimpan, `PUT full_access` di chat Bot berhasil tetapi diabaikan saat jalan.
2. Web Remote: chat Bot yang Full access berjalan tanpa kartu, tetapi UI remote tidak bisa menampilkan lencananya (`/api/bots` dan rute mode tidak ada di `remote_access.ALLOWED`).
