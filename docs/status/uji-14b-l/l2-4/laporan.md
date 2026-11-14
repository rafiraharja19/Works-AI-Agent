# Laporan 14b-L L2.4 Simpan otomatis dan penjaga

- Branch: `fase-14b-l2-4-simpan-otomatis`. Acuan: L0.2 (dialog "Leave without saving?").
- `apps/ui/src/lib/use-dirty.ts`: `useDirty(saved, draft, equal?)` → `{dirty, saveBlockedReason}` (alasan "No changes to save." untuk tombol primary nonaktif); `useLeaveGuard(dirty)` → `leave(proceed)` + `dialogProps`.
- `apps/ui/src/components/leave-guard-dialog.tsx`: Keep editing (kiri, Esc/klik luar), Discard changes (merah, kanan); teks sesuai mockup.
- Tes `apps/ui/src/lib/use-dirty.test.tsx`: 6 lulus. `tsc --noEmit` bersih.
- Belum dipasang ke pane (L3.13). Tanpa uji Electron (diuji di sub-phase pemakai).
- Toggle tersimpan otomatis dan Save untuk teks panjang: aturan pemakaian di pane (L3.13), bukan komponen baru.
