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
