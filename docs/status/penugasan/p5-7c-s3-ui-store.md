# 14b 5.7c S3 UI store: pindahkan giliran ke latar

- Nama sesi: `p5-7c-s3-store`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p5-7c-s3-store`
- Batch: 4B lajur S (irisan S3 dari 5.7b; S1 PR 348 dan S2 PR 347 sudah merge)
- PR: (belum)

## Brief

Kerjakan irisan **S3** dari `docs/design/rencana-5-7b-bg-giliran.md` (sudah di `main`). Baca bagian "Keputusan pemilik", §2, dan baris S3 di tabel irisan.

Langkah awal: `git fetch origin`, lalu reset branch ke `origin/main`. Branch harus memuat PR 347 (`conversation_busy`) dan PR 348 (`POST /api/background/adopt`). Baca `CLAUDE.md`.

**Isi:**
- `moveTurnToBackground()` di `apps/ui/src/lib/chat-store.ts`:
  - panggil `backgroundApi.adopt(task_id, conversation_id)`;
  - lalu lepas stream **tanpa** `stopTask`;
  - set `pending=false`;
  - ganti bubble parsial dengan catatan "Moved to background".
- 409 `already_background` dianggap sukses. Galat lain (404, 409 `not_running`, 409 `too_many_active`, 422 `not_adoptable`) ditampilkan dengan pesan jelas lewat pola toast yang ada.
- `findLiveChatTask`/`reattachLiveTask` **tidak diubah**: sambung otomatis dipertahankan (keputusan pemilik).
- Kirim pesan yang kena 409 `conversation_busy`:
  - tampilkan toast jelas;
  - pesan pengguna tidak hilang dari composer.
- Uji kasus "Stop lalu langsung kirim". Pesan dikirim tepat setelah Stop bisa kena 409 karena Run lama belum selesai. UI harus menangani ini dengan wajar: tunggu Run berhenti sebelum mengirim, atau tampilkan pesan dan pertahankan teks. Pilih cara yang paling sedikit kodenya dan jelaskan di PR. Bila butuh keputusan perilaku, berhenti dan lapor.
- Saat tugas latar selesai, invalidasi pesan percakapan dan kueri `["background"]`, sehingga hasil akhir muncul tanpa muat ulang manual.
- `apps/ui/src/lib/bg-command.ts`: tambah klien `adopt` bila belum ada.
- **Tidak** termasuk: item menu dan kartu rail (S4, PR 344).

**Berkas:** `apps/ui/src/lib/chat-store.ts`, `apps/ui/src/lib/bg-command.ts` (atau klien API background yang ada), dan tes vitest terkait. Jangan sentuh `conversation-menu.tsx`, `routes/chat.tsx`, atau komponen inspector (S4).

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka. `test-prism-language-map` gagal lokal sejak lama dan tidak terkait.
- Tes store yang harus ada:
  - lepas tanpa `stopTask`;
  - `already_background` = sukses;
  - reload menyambung ulang giliran yang masih berjalan;
  - `conversation_busy` ditampilkan dan teks tetap ada;
  - Stop lalu kirim;
  - hasil akhir muncul setelah tugas selesai.
- Tanpa uji Electron (itu S4). Aturan pemilik: maksimal 1 uji Electron bersamaan.

**Titik berhenti:** keputusan perilaku yang tidak diatur dokumen; harus menyentuh berkas S4 atau backend; lebih dari 2 berkas tambahan.

**Aturan:**
- Jangan sentuh DB nyata.
- Stage path eksplisit.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, pilihan untuk Stop lalu kirim, beda tersisa), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b batch 4B. Pemilik memilih varian B "Run in background" (mockup PR 345, desain PR 346): memindah giliran yang sedang berjalan ke latar. Backend sudah di `main`: S1 adopsi (PR 348) dan S2 penjaga 409 `conversation_busy` (PR 347). S3 adalah lapisan store UI. S4 (menu ⋯ + kartu, PR 344) menyusul. Main chat (Opus) memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

### 2026-11-09
PR 351 merge (779e9e6b), CI hijau. Status latar dipantau tiap 4 detik, maks 20 menit. Teks belum lewat i18n.
