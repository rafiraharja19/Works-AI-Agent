# 14b 9.14 Pane Notifications + jam tenang

- Nama sesi: `p9-14-pane-notifikasi`
- Id sesi: (diisi setelah sesi dimulai)
- Dimulai: (diisi setelah sesi dimulai)
- Cara mulai: user_asked
- Model / effort: claude-sonnet-5-5 / medium
- Konteks: fresh
- Branch: `fase-14b-p9-14-pane-notifikasi`
- Batch: P9
- PR: (belum)

## Brief

Kerjakan sub-phase **9.14 Pane Notifications (14b.21k)**.

**PENTING, sesi ini dimulai lebih awal dan MENUNGGU.** Jangan mengubah apa pun sampai main chat mengirim pesan berisi kata **"MULAI <id>"**. Saat pesan itu datang: `git fetch origin`, lalu reset branch ke `origin/main` (pendahulu sudah merge saat itu), baru kerjakan. Pesan "MULAI" bisa membawa keputusan pemilik tambahan; ikuti.

Baca:
- `CLAUDE.md`;
- `docs/design/rencana-14b-21.md`: bagian sub-phase ini di §11, §3–§7, §12 (keputusan pemilik), dan catatan main chat di berkas brief ini;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/apple-design.md` dan `docs/design/mockup-14b-spec/settings.md` (mockup menang);
- komponen 9.7–9.9: `apps/ui/src/components/code-view.tsx`, `lib/code-highlight.ts`, `lib/code-themes.ts`, `lib/use-code-theme.ts`.

Aturan umum P9: batas chunk awal Shiki ≤ 70 KB gzip (tes ukuran 9.7 harus tetap hijau); sorotan baris = varian A (PR 422); blok kode ikut tema kode; screenshot berdampingan dengan mockup (1280/1712, terang + gelap) wajib sebelum merge untuk perubahan visual, disimpan di `docs/status/uji-14b/<id>/`; uji Electron dengan `WORKS_DATA_DIR` sementara.

Baca juga 9.12 (PR 399, `apps/desktop/src/settings.mjs`: `NOTIFY_EVENTS`, `quietHours`, `notifyTelegram`) dan 9.13 (PR 405, IPC `desktop:notify`, `apps/ui/src/lib/desktop-notify.ts`).

**Berkas:** `settings/notifications-section.tsx` (baru), `settings/desktop-section.tsx`, `routes/settings.tsx`, `apps/desktop/src/settings.mjs` (cek jam tenang), ditambah tes.

**Mockup:** `notif-awal`, `notif-jenis`, `notif-mati`, `notif-jam-tenang`, `notif-tersimpan`, `notif-penuh`, `notif-mati-penuh`, `notif-jam-tenang-penuh`.

**Logika:**
- Daftar kategori dengan switch dan opsi umum; empat toggle job dipindah dari Settings › Desktop; deep link `?section=desktop` tetap berfungsi. Toggle menyimpan otomatis dengan toast.
- Jam tenang: selama rentang `quietHours` (zona waktu lokal), notifikasi OS tidak tampil; item tetap masuk Inbox. Cek jam saat notifikasi akan tampil (jalur `desktop:notify`). Baris From/To dan switch di pane.
- Saklar Telegram global (`notifyTelegram`) di grup Channels; mematikannya mematikan semua notifikasi Telegram; pilihan per job di Tasks tetap.

**Uji:**
- `cd apps/ui && npm run typecheck && npm run lint && npx vitest run`, dengan angka (`legacy-scripts > test-prism-language-map.mjs` boleh gagal di worktree; lulus di CI).
- `cd apps/desktop && npm test` (units) bila `settings.mjs` disentuh.
- vitest jam tenang (dalam rentang, melewati tengah malam, di luar rentang); `notifications-section.test.tsx` (switch Telegram, jam tenang); gerbang 1.2 terang + gelap (`notif-jam-tenang`, `notif-jam-tenang-penuh`, `notif-mati`) di `docs/status/uji-14b/p9-14/`.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur mockup; butuh dependensi baru; butuh migrasi; lebih dari 10 berkas di luar tes (minta main chat memecah).
Tambahan titik berhenti: jam tenang butuh pemicu backend baru (mis. zona waktu tidak tersedia).

**Aturan:**
- DB nyata tidak disentuh. Pakai `WORKS_DATA_DIR` sementara (venv `D:/VSCode/Works-AI-Agent/services/agent/.venv`).
- Maksimal 1 Electron dari sesi ini (batas total 3).
- Jangan melonggarkan tes. Stage path eksplisit. File Python memakai LF.
- Commit `git -c user.name="RAFI RAHARJA" commit`, pesan diakhiri `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Pemilik mengizinkan commit, push, dan PR untuk branch ini.
- PR ke `main` dengan bagian **Status** (uji + angka, beda tersisa, berkas di luar brief), diakhiri "🤖 Generated with [Claude Code](https://claude.com/claude-code)".
- Jangan merge. Jangan memantau CI dengan loop. Bila konflik, merge biasa `origin/main`.
- Jangan ubah `docs/status/perbaikan-pasca-audit-14b.md`.
- Lapor: nomor PR, ringkasan, beda tersisa, atau titik berhenti.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b P9 Appearance + Notifications. Rencana: `docs/design/rencana-14b-21.md`. Pemilik meminta P9 dikerjakan end to end; main chat (Opus) memulai sesi ini lebih awal dalam keadaan menunggu, lalu membangunkannya dengan pesan "MULAI 9.14" setelah pendahulunya merge. Main chat memantau CI dan merge. Balas bahasa Indonesia, ringkas.

## Catatan main chat

**2026-11-12, aturan giliran (persetujuan pemilik).** Beberapa sesi berhenti di tengah kerja tanpa laporan. Karena itu:
- Jangan mengakhiri giliran saat tugas latar (sapuan Electron, build, tes panjang) masih berjalan. Jalankan di latar depan dengan `timeout` (maks 10 menit per perintah), atau pakai Monitor sampai selesai, di giliran yang sama.
- Commit dan push tiap kemajuan yang berarti (seed, skrip uji, screenshot), jangan menumpuk sampai akhir.
- Setiap giliran berakhir dengan laporan akhir (PR siap) atau laporan hambatan yang jelas. Tidak ada giliran yang berakhir diam.

**2026-11-12, keputusan pemilik (PR 430).** (1) Saklar Telegram global disimpan di backend `app_settings`; `notifier.notify` melewati kanal `telegram` bila mati (tanpa migrasi). (2) Izin chat dan izin task tetap satu kunci `needs_approval`; label/posisi baris di pane diperjelas sesuai mockup, atau "Needs approval (chat and tasks)".
