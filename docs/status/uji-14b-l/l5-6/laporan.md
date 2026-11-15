# L5.6 WebAppFrame UI — laporan

Branch `fase-14b-l5-6-webapp-frame-ui`. **Titik berhenti: PR terbuka, tidak di-merge.**

## Temuan utama
Tampilan 10b-4 (W5.1–W5.4, F9) sudah ada di `chat-artifact-webapp.tsx` sejak commit `31c86658` dan tetap utuh di atas mekanisme L1.7 (`src=webapp-frame.html`, `postMessage`). Isi fase ini = membuktikan di Electron nyata (L1.7 belum pernah diuji dengan kartu chat nyata, hanya harness) dan melengkapi tes. **Komponen tidak diubah**; protokol/CSP L1.7 tidak disentuh.

## Berkas (3)
- `apps/ui/src/components/chat-artifact-webapp-frame.test.tsx`: +2 tes (placeholder sampai masuk viewport lalu iframe terpasang; izin tidak berubah oleh klik tak tepercaya). Total 6 tes lulus (sumber + "From", batas waktu → galat + Retry + Open in panel, tidak timeout setelah load, dokumen frame/sandbox).
- `apps/desktop/test/l5-6-webapp-interaksi.mjs`: skrip uji Electron (CDP, data sementara dari `seed_ui_audit.py`, percakapan "W5 Web-app").
- `docs/status/uji-14b-l/l5-6/` (laporan + PNG).

## Hasil uji Electron nyata (terang + gelap, 1280×900): 12/12 lulus
Per tema:
1. iframe "Kalkulator mini" terpasang, `sandbox="allow-scripts"` saja.
2. Widget interaktif: klik tombol "Hitung" di dalam iframe (input CDP) → hasil "5" tampil (`…-2-widget-sesudah-klik.png`).
3. Baris izin "This app can suggest messages · Allow" tampil; klik → "Allowed" nonaktif.
4. Dari dokumen frame nyata + CSP-nya: `fetch` ke https luar dan ke `app://works/api/health` gagal (`TypeError`), `parent.document` ditolak.
5. Batas waktu: setelah 15 dtk kartu menjadi galat "This app took too long to load." dengan Retry dan Open in panel (`…-4-batas-waktu.png`).
6. Retry mengganti galat kartu itu dengan iframe baru (`…-5-retry.png`).

Tangkapan: `l5-6-{terang,gelap}-{1..5}-*.png`. Lint: `npm run lint` 0 galat (38 peringatan lama); `design-tokens.test.ts` 117 lulus.

## Belum / Tidak dicek
- "From <source>" tidak tampil di Electron: seed tidak memberi `source` pada artifact (hanya diuji di Vitest).
- Batas waktu disimulasikan dengan mencegat peristiwa `load` iframe di fase tangkap (CDP `Fetch` tidak menjangkau skema `app://`); bukan frame yang benar-benar macet.
- Tombol "Open in panel" hanya diperiksa ada, tidak diklik di Electron; varian panel (`display_hint: panel`) dan lebar 1712 tidak diuji.
- Panel varian `panel` memakai `rounded-xl border`, inline memakai bingkai ChatBlock: dibiarkan (keputusan visual di luar mockup).
- Skrip uji kadang gagal di awal bila mesin sibuk (iframe belum ter-mount); sudah ada ulang-buka percakapan, 12/12 pada run terakhir.
- Tes unit/e2e backend lain tidak dijalankan.
