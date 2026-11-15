# Laporan 14b-L L4.1: landing mengikuti mockup L0.1

Cabang `claude/fase-14b-l4-1-landing-900e09`. Diuji di Electron nyata (CDP, data seed sementara, jendela 1100x760), terang + gelap x motion Full + Reduced: `apps/desktop/test/l4-1-landing-interaksi.mjs`, 12/12 lulus. Tangkapan layar di folder ini (`landing-<tema>-<motion>-1-awal.png` / `-2-pesan.png`), dibandingkan dengan `../l0-1/landing-awal-*.png`.

## Perubahan batas (disetujui main chat, 2026-11-15)
Brief awal hanya `chat-landing-state.tsx` + `chat-suggestions.tsx`. Kenyataan di `main`:
- Kartu "Can help/Limits" dan catatan monospace sudah dihapus di 11.2g; tes baru menjaganya.
- `chat-suggestions.tsx` = chip saran setelah analisis berkas, bukan landing: **tidak disentuh**.
- Batas diperluas ke `chat-composer.tsx` (lebar landing) dan `routes/chat.tsx` (transisi).

## Berkas
- `components/chat-landing-state.tsx`: lebar `--chat-column-width` tanpa padding horizontal (sebelumnya 720 px terukur); menyimpan posisi composer/sapaan saat ditutup; `LandingGreetingGhost` (sapaan memudar, `TWEEN_BASE`).
- `components/chat-composer.tsx`: `max-w-2xl` landing -> `max-w-(--chat-column-width)` (sama dengan chat). Radius sudah `rounded-3xl` = token 20 px (laporan L0.1 menulis 24 px; yang terukur 20 px).
- `routes/chat.tsx`: saat landing -> percakapan, composer dianimasikan dari posisi tengah ke bawah (`animate(..., TWEEN_BASE)`, hanya `y`) dan sapaan hantu memudar. Dilewati bila reduced motion (OS atau Settings > Appearance).
- `components/chat-landing-state.test.tsx` (baru), `apps/desktop/test/l4-1-landing-interaksi.mjs` (baru).

## Hasil
- Vitest penuh hijau (1507), `design-tokens` + `motion` hijau, `npm run lint` 0 galat, `tsc` bersih.
- Electron: composer 768 px, radius 20 px; tanpa kartu/catatan mono; transisi ~250 ms (28-32 posisi antara terukur per frame); Reduced: hanya 2 posisi (awal, akhir), tanpa antara.
- Composer percakapan biasa: kelas lebar/radius tak berubah (tes regresi); 143 tes composer lama hijau.

## Beda dengan mockup
- Cabang `isLanding` di `routes/chat.tsx` **tidak disatukan** jadi satu pohon (composer chat membawa banyak prop/dock); efeknya diperoleh lewat animasi posisi composer + sapaan hantu. Hasil visual sama (composer turun, sapaan memudar bersamaan), struktur DOM berbeda.
- Mockup: pill model "Gemini 2.5 Pro"; Works: "Auto" (data seed). Banner "not connected" di atas adalah keadaan seed, bukan landing.
- Sapaan sedikit lebih besar di Works (large-title) dari 26 px mockup; token tipografi dipertahankan.

## Belum/Tidak dicek
- Tanpa kunci dan `#/pair` kosong: bukan cakupan L4.1 (L4.2/L4.3).
- Jendela sempit/lebar selain 1100 px; placeholder berputar di Electron (hanya vitest); mode Incognito pada landing.
- Sapaan hantu memakai `position: fixed` dari posisi terukur; belum diuji dengan panel rail/side chat terbuka saat pesan pertama.
- Tangkapan gelap tidak dibandingkan mata satu per satu dengan PNG L0.1 (otomatis lulus).
