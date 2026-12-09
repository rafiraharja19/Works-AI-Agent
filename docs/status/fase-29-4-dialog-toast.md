# Fase 29.4 Dialog tunggal dan toast kanan bawah

Status: PR terbuka (menunggu persetujuan screenshot pemilik). Cabang `fase-29-4-dialog-toast`, papan 78.

## Hasil
- `components/ui/dialog-styles.ts` (baru): konstanta bersama (ukuran, scrim, permukaan, kepala, kaki, judul, deskripsi).
- `dialog.tsx`: prop `size` (`sm` 400, `md` 480 bawaan, `lg` 672, `xl` 1024), radius 16 (`rounded-2xl`, keputusan pemilik 2026-12-10), permukaan `bg-popover` + `border-hairline-strong` + `shadow-popover`, `aria-modal="true"`, tombol tutup memakai `Button` 28 px (skala 29.1). Esc, klik latar, jebakan fokus, pengembalian fokus, `aria-labelledby`/`describedby` dari Radix.
- `alert-dialog.tsx`: varian konfirmasi dari konstanta yang sama (role `alertdialog`, tanpa X, tanpa tutup klik latar), lebar bawaan sm 400, `AlertDialogAction` menerima `variant` (`primary` | `destructive`).
- `app-toaster.tsx`: `bottom-right`, kartu 330 px, radius 12, lencana tutup, aksi = `Button` primary 24 px, `aria-live` dari Sonner, maks 3 terlihat. Durasi tak berubah (galat 4 dtk, Undo/aksi 5 dtk).
- Migrasi: semua pemakai `Dialog`/`AlertDialog`/`PromptDialog`/`ConfirmDialog` mewarisi primitif (18 berkas, tanpa ubah teks atau perilaku; `className` lebar lokal tetap menang). Semua toast lewat `AppToaster` (notify + Settings).
- Sengaja dibiarkan: `chat-image-lightbox`, `chat-file-preview-panel`, `chat-artifact-diagram` (layar penuh/panel ad hoc, bukan dialog; risiko regresi fokus).

## Sumber ukuran dan perilaku
- Mockup (`mockup-14b.html`): `.dlg` lebar 480, `.dlg.sm` 400, judul 15/600, kaki dengan tombol 13 px; `.toast.ta` kanan bawah 16/16, 330 px (works-design §9 Toast), radius 12, lencana × 20 px di sudut kiri atas, aksi tombol primary.
- works-design: radius dialog 12, bayangan benda melayang, ConfirmDialog `alertdialog` ≤ 400 fokus bawaan Cancel, JANGAN dialog bersarang.
- Konflik dicatat: mockup `.dlg` radius 16 vs works-design radius 12 → works-design menang (kontrak ui-design: works-design mengalahkan mockup).
- Keputusan irisan (tidak tertulis di sumber 1; tanpa Orca): offset bawah toast 120 px saat `[data-chat-composer]` ada, agar tidak menutupi composer. Terukur: tanpa ini toast menutupi tombol mic/kirim di 720 dan 1280.
- Orca tidak dipakai. Tanpa dependensi baru.

## Verifikasi
- Vitest `dialog-toast-29-4.test.tsx` (11 tes: aria, ukuran, Esc + fokus kembali, tutup, jebakan fokus, alertdialog, toast kanan bawah + aksi + tutup) lulus; `src/components` 181 berkas / 1555 tes lulus; satu suite gagal `menus-29-3.test.tsx` karena `@radix-ui/react-context-menu` belum ada di `node_modules` bersama (junction ke checkout utama, sudah ada sebelum irisan ini; CI memasangnya).
- Typecheck: satu galat yang sama (modul context-menu). Lint 0 galat.
- Electron (`apps/desktop/test/29-4-dialog-toast-interaksi.mjs`): 55 pemeriksaan OK, terang+gelap, 720/1280/1920 (dialog bantuan shortcut Ctrl+/, toast galat mikrofon). Screenshot: `docs/design/screenshots/fase-29-4-dialog-toast/`.
