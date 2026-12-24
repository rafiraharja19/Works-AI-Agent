# 36.0g: jenis menunggu dan gagal untuk ikon status sidebar

Status: selesai di branch `fase-36-0g-status`, PR ke `main` (belum merge). Acuan: `docs/design/rencana-ikon-status-sidebar.md` §3 dan §4.

## Data untuk 36.0h

Backend:
- `waiting_kind: "question" | "approval"` ada pada entri feed aktivitas berstatus `waiting`, item Inbox `kind: "question"`, dan baris percakapan `ai_status: "awaiting_input"`. Kosong dianggap `question` (termasuk kartu rencana). Tanpa migrasi.
- `cli_engine/live_cards.py` belum ada di `main`. Bila masuk, kartunya harus dikirim sebagai `approval`.

`lib/conversation-status.ts`:
- `StatusState = "approval" | "question" | "failed" | "unread" | "working" | "idle"` dan `STATUS_PRIORITY`.
- `statusLabel(state, count, { budget })`: teks tooltip dan `aria-label`.
- `conversationState(row, context)`: keadaan untuk satu percakapan (Recents). `lampFor` tidak berubah.

`lib/cross-team-signals.ts`, per Team (`byTeam.get(teamId)`):
- `signal`: keadaan tertinggi. `counts`: jumlah per keadaan. `budgetCount`: bagian `counts.failed` dari batas anggaran.
- `byBot.get(botId)` dan `byBotCounts.get(botId)`: hal yang sama per Bot.
- `toastSignal`, `attentionCount`, `unreadCount`, `workingCount`: sinyal kasar lama untuk toast, jam tenang, dan teks "N working". Jangan dipakai untuk ikon.
- Item Bot `needs_you` dihitung `question` kecuali chat-nya sudah menunggu. Ia tidak masuk `activityItems` atau toast.

## Perubahan tampilan sekarang

- Titik Team dan Bot: `approval`, `question`, `failed` memakai titik peringatan yang sama. Kegagalan yang belum dibaca pindah dari titik "unread" ke titik peringatan.
- Tooltip dan `aria-label` titik memakai teks §3 dengan jumlah.
- Perbaikan hitung ganda: chat yang sudah ada di feed tidak dihitung lagi dari daftar percakapan, sehingga "N working" bisa lebih kecil dari sebelumnya.
- Recents dan arsip chat tidak berubah.

## Verifikasi

- Backend (`run_offline_tests.py -k`): activity 32, inbox 21, conversation 94, route_inventory 3, docs_sync 4, run_status 15, chat_data 58; 0 gagal.
- UI: Vitest `src/lib src/components` 335 berkas, 2607 tes lulus (termasuk `text-sweep`); typecheck lulus; eslint 0 error, 91 warning; build lulus.
- `apps/desktop/test/35-5d-cross-team-signals-interaksi.mjs` disesuaikan (titik Coding = `question`), hanya `node --check`, tidak dijalankan.
- Electron tidak dijalankan (tidak diminta).

## 36.0h: serah terima (sesi 2, 2026-12-25)

Status: **butir 1 dan 2 selesai.** Berhenti sebelum butir 3 karena compact pertama, sesuai aturan tugas. PR #1127 belum boleh di-merge sebagai 36.0h.

### Selesai
- Butir 1 (commit `52045748`): `StatusIcon` di Team, rail, Bot, Recents, arsip. `conversation-status-dot.tsx` dihapus. Full access di Recents memakai `Zap`.
- Butir 2: tab workspace, jendela Activity, app toolbar.
  - `runtimeStatus` (`lib/conversation-status.ts`) mengisi status tab; status `approval` ditambahkan. Titik warna tab tidak berubah.
  - `CrossTeamActivityItem.state` baru. Baris Item `needs_you` memakai ikon "bertanya"; baris Done yang sudah dibaca tanpa ikon.
  - Tombol Activity mengikuti mockup: ikon keadaan tertinggi + "Activity · N", label "Activity, N <teks §3>". Sebelumnya tombol ikon 28 px; **sesi 3 cek lebarnya di 720 px.**
  - Prop `titleFade` dihapus.

### Sisa
- Butir 3:
  - CSS di `styles.css`: `.cross-team-dot--*` + keyframes `cross-team-attention-glow` dan `cross-team-working-pulse`, `.conv-lamp*` + `conv-lamp-blink`, `.workspace-tab-working`, `.title-fade` + `--title-fade-duration`, `@keyframes blink`, `--duration-lamp` (cek pemakai lain dulu).
  - `lib/motion.ts` `TITLE_FADE_DURATION`, tesnya di `lib/motion.test.ts`, dan `conv-lamp-contrast.test.ts`.
  - Lima skrip `apps/desktop/test/`: `35-5d-cross-team-signals`, `l7-4-pudar-judul`, `audit-14b-c-activity`, `p5-5-riwayat`, `desain-e1` (`node --check`). `35-5b-bot-items` sudah disesuaikan dengan label tombol baru, hanya `node --check`.
- Butir 4: `works-design.md` (Status dot, §9, Lampiran A), termasuk bentuk tombol Activity.
- Butir 5: gerbang lokal lengkap, build UI, `ci-ok`.
- Sesi 3: Electron, screenshot, badan PR.

### Verifikasi sesi 2
- Vitest `workspace`, `bots`, `app-toolbar`, `cross-team`, `lib/workspace`, `design-tokens`, `text-sweep`, `motion` (`--maxWorkers=2`): 36 berkas, 393 tes lulus, 0 gagal. `src/routes` lulus pada putaran sebelumnya.
- Typecheck lulus; eslint berkas yang diubah: 0 temuan.
- Build UI, Electron, screenshot: belum dijalankan.

## 36.0h: serah terima (sesi 3, 2026-12-25)

Status: **butir 1 sampai 5 selesai. Butir 6 (badan PR #1127 dan `ci-ok`) belum.** Berhenti karena compact kedua. Daftar "Sisa" sesi 2 di atas sudah tidak berlaku.

### Selesai
- Merge `origin/main` (`ac43f5be`).
- Tombol Activity kembali ke AC-6: tombol ikon 28 px, ikon keadaan tertinggi + angka yang menunggu; label lengkap di tooltip dan `aria-label` (`2510fb11`, `fe1956e2`).
- CSS lama, `TITLE_FADE_DURATION`, dan `conv-lamp-contrast.test.ts` dihapus; skrip uji disesuaikan (`4c99a1f6`). `git grep` nama lama kosong di `apps services scripts`.
- `works-design.md` (`a3872234`).
- Skrip Electron `apps/desktop/test/36-0h-ikon-status-interaksi.mjs [outDir]` (`97014124`). Selalu beri `outDir` di luar repo supaya gambar tidak ikut ter-commit.

### Verifikasi
- Vitest terkait: 52 berkas, 567 lulus, 0 gagal. Setelah perbaikan tipe: `activity-window` + `cross-team-signals` 16 lulus.
- Typecheck: sempat gagal (2 error di popover Activity), lulus setelah `fe1956e2`. ESLint berkas yang diubah: 0 temuan. Build UI lulus (peringatan ukuran chunk).
- Lima skrip §4, `35-5b`, dan `l7-2`: hanya `node --check`, tidak dijalankan.
- Electron: LULUS pada putaran terakhir (gelap dan terang; 1280x800, 720x800, 720x600; gerak dikurangi diam; tanpa error konsol). Putaran sebelumnya gagal karena seed dan selektor skrip, satu kali `timeout CDP Runtime.evaluate`.
- Recents tidak punya keadaan "gagal" (datanya tidak menyimpannya).
- Lembar: `C:/Users/user/AppData/Roaming/orca/chat-scratch/6adf9154cf29f5f6aac5c6881b928ada/ikon-gelap.png` dan `ikon-terang.png`. Menunggu persetujuan pemilik.
- Suite penuh: diserahkan ke CI.

### Sisa (untuk sesi baru)
1. Ganti judul dan badan PR #1127 agar mencakup 36.0g dan 36.0h (badan lama hanya 36.0g dan menyebut "no new visuals").
2. Tunggu `ci-ok` hijau pada SHA terakhir. Bila check tidak muncul, periksa `gh run list --branch fase-36-0g-status`.
3. Jangan merge sebelum pemilik menyetujui screenshot.

### CI merah yang harus dibereskan lebih dulu
- Run `51652214227` (`fe1956e2`), job `backend (shard 1/4)`: `KeyError: 'waiting_kind'` pada `test_conversations_store.py`, `test_waiting_conversations_carry_the_kind_of_their_main_card` (786 tes, 1 error).
- Dugaan (belum direproduksi): tes tidak stabil. Baris terakhir tes mengambil `latest_conversation()["waiting_kind"]`, padahal baris "idle" tidak punya kunci itu. Bila "idle" yang terpilih sebagai percakapan terbaru, tes error. Perbaikan yang disarankan: pakai `.get("waiting_kind")` di sisi kiri, atau pastikan baris terbaru yang diharapkan.

## 36.0h: sesi 4 (2026-12-25)

- Angka tombol Activity dipindah ke samping ikon (28x43 px untuk satu angka, maksimum "99+"); tes backend `waiting_kind` dibuat pasti (20/20 lulus).
- Lembar `ikon-gelap.png`, `ikon-terang.png`, `ikon-tombol.png` diperbarui. Badan PR #1127 mencakup 36.0g dan 36.0h.
- Menunggu persetujuan screenshot pemilik; jangan merge sebelum itu.
