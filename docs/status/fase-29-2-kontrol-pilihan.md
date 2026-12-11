# Fase 29.2: primitif kontrol pilihan

- Status: **kode + uji selesai; menunggu CI dan persetujuan screenshot pemilik**
- Branch / worktree: `fase-29-2-kontrol-pilihan` di `D:\Works-AI-Agent\fase-29-2-kontrol-pilihan`
- Item papan: 76

## Selesai
- `Switch`/`SwitchRow`: prop `pending` (`aria-busy`, klik diabaikan, tetap fokus, knob `animate-pulse`). Ukuran 32x18 dan 28x16 tidak berubah.
- `Checkbox`: prop `indeterminate` (properti DOM + ikon minus, ikut warna `primary`), `bare` (tanpa `<label>`), `aria-describedby`. `Box` privat di `tool-list.tsx` dihapus; `ToolList` memakai `Checkbox`.
- `RadioGroupItem`: hanya token (`border-border-strong`, `bg-primary`, titik `primary-foreground`); sebelumnya `border-primary shadow` + ikon `Circle`. Dipakai `chat-export-dialog.tsx`.
- Filter status di Tasks > Activity: deretan `Button aria-pressed` diganti `SegmentedControl` (varian `inbox`, `radiogroup` "Filter activity").
- Uji: `components/ui/controls-29-2.test.tsx` (pending, indeterminate, radio panah, Select ArrowDown/Esc); `activity-tab.test.tsx` memakai `role="radio"`.
- Uji Electron `apps/desktop/test/29-2-kontrol-pilihan-interaksi.mjs`: Settings (chat, appearance, approvals, notifications) + Tasks Activity, terang/gelap, 720/1280/1920 (66 pemeriksaan OK); screenshot di `docs/design/screenshots/fase-29-2-kontrol-pilihan/`.

## Sumber ukuran dan perilaku
- Ukuran Switch, Select (`sm` 28 / `md` 32), SegmentedControl, Checkbox 16, Radio 16: tetap seperti sebelumnya (mockup-14b-spec/settings.md dan Lampiran A A4; selaras skala 29.1 untuk tinggi 28/32). Tabel `works-design.md` §9 menulis Switch 38x22, bertentangan dengan A4/mockup; tidak diubah (perubahan = keputusan pemilik).
- `pending`, `indeterminate`: perilaku baru; Orca tidak dibuka (mockup/PLAN diam; pola `aria-busy`/`indeterminate` dari `Button.loading` 29.1 dan `Box` lama).

## Sengaja dibiarkan
- Settings sudah memakai `Switch`, `Select`, `SegmentedControl`, `Checkbox` sebelum irisan ini; tidak ada `<input type=checkbox>`/`<select>` mentah tersisa di luar `components/ui`.
- Select tidak punya ukuran 24/36 (tak ada pemakai); Combobox tetap.
- `fonts.test.ts` gagal di worktree (modul `@fontsource-variable/geist` tak terpasang), tidak terkait.
