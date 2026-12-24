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

## 36.0h: serah terima (dispatch 2026-12-24)

Status: **baru sebagian butir 1.** Berhenti karena compact pertama terjadi sebelum butir 5, sesuai aturan tugas. PR #1127 tetap hanya berisi 36.0g yang terpasang di layar; jangan merge sebagai 36.0h.

### Sudah ada
- `apps/ui/src/components/ui/status-icon.tsx` + tes: enam keadaan, ukuran `row` / `badge-team` / `badge-bot`, `still`, tooltip dan `aria-label` berjumlah. Atribut data diteruskan (`data-team-signal-dot` dan sejenisnya tetap bisa dipakai tes). **Belum dipasang di mana pun.**
- `styles.css`: token `--duration-status-attention`, `--duration-status-spin`, blok `.status-icon`. Aturan lama **belum dihapus** karena pemakainya masih ada.

### Sumber `status` tab workspace (hasil telusur)
- Hanya `components/workspace/workspace-provider.tsx` (dua effect, sekitar baris 250-343) yang menulisnya: `pending` = `working`, `activeQuestion` = `waiting`, selain itu `idle`. `setWorkspaceTabStatus` tidak punya pemanggil; `unread`, `question`, `running`, `done` tidak pernah diisi; `persistence.ts` mereset ke `idle`.
- Rancangan: tambah `approval` ke `WORKSPACE_TAB_STATUSES` (`lib/workspace/types.ts`). Provider mengisi `approval` bila `activeQuestion.questions.some(q => q.kind === "approval")`, selain itu `question`. Tanpa runtime aktif, pakai `conversationState(row, ...)`. Di `tab-meta.tsx`: `running`/`working` = working, `waiting`/`question` = question, `done` = unread; label dari `statusLabel`. `WorkspaceTabColorDot` tidak berubah.

### Sisa
1. Pasang `StatusIcon` (hapus aturan CSS lama bersama pemakainya, tes dulu):
   - `components/bots/team-list.tsx` `SignalDot`: `count={counts?.[signal] ?? 1}`, `budget` bila `budgetCount === count`, `still` pada ikon Team saat Team terbuka; jangan pakai `pointer-events-none`. Teks "N working" jadi `text-muted-foreground`.
   - `components/sidebar-recents.tsx`: titik lampu jadi `StatusIcon` (`conversationState`, pertahankan `data-conv-dot`), buang `title-fade`, badge Full access pakai `Zap` (IS-6).
   - `components/conversation-status-dot.tsx` (dipakai `chat-archive-dialog.tsx`).
   - `components/workspace/tab-meta.tsx`, `workspace-tab-pill.tsx`, `workspace-tab-hover-card.tsx`.
   - `components/bots/cross-team-activity-popover.tsx` (jendela Activity; ikon di awal baris, tombol Activity menampilkan keadaan tertinggi dan jumlah).
   - `titleFade` di `components/app-toolbar.tsx` dan pemanggilnya; `TITLE_FADE_DURATION` di `lib/motion.ts`.
2. CSS yang dihapus: `.cross-team-dot--*` dan dua keyframes `cross-team-*`, `.conv-lamp*`, `conv-lamp-blink`, `.title-fade`, `.workspace-tab-working`, `@keyframes blink`, `--duration-lamp` (cek pemakai lain dulu).
3. Tes yang ikut berubah: `conv-lamp-contrast.test.ts`, `lib/motion.test.ts`, `app-toolbar.test.tsx`, `sidebar-recents.test.tsx`, `workspace-tab-bar.test.tsx`.
4. `works-design.md` (Status dot, §9, Lampiran A) dan lima skrip `apps/desktop/test/` yang disebut §4 rencana.
5. Butir 4-6 tugas: gerbang lokal, build, merge origin/main, Electron, screenshot gelap dan terang, badan PR 36.0g + 36.0h.

### Verifikasi sampai titik ini
- Vitest `status-icon`, `conv-lamp-contrast`, `motion`, `design-tokens`: 190 lulus, 0 gagal; `text-sweep` 4 lulus. Typecheck dan eslint berkas baru lulus.
- Build, Electron, dan screenshot belum dijalankan. Merge origin/main belum dilakukan.
