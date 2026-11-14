# Laporan 14b-L L2.8: Toaster

- `apps/ui/src/components/ui/app-toaster.tsx` (baru): `AppToaster` menggantikan `<Toaster>` inline di `routes/__root.tsx`. Pil gelap tengah-bawah tetap (`.toast` mockup: `--fill-primary`/`--on-primary`, 12 px, radius 10); durasi bawaan 4 dtk; z-index `--z-toast`.
- `lib/notify.ts`: `TOAST_DURATION` (galat 4000, Undo 5000); `notify.undo` bawaan 5 dtk (duration eksplisit tetap menang); `notify.error` menerima `retry` → tautan "Retry" (acuan toast L0.4). Tetap hanya `error` + `undo`.
- `eslint.config.js`: berkas baru diizinkan mengimpor `sonner`.
- Tes: `notify.test.ts` (durasi, Retry). Lulus: notify + design-tokens; `tsc` dan `eslint` bersih.
- Tidak dilakukan: uji Electron/visual (dilakukan di sub-phase pemakai); pemanggil `notify.error` belum diberi `retry` (L6); `styles.css` tidak disentuh.
