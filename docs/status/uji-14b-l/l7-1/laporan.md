# Laporan 14b-L L7.1: splash Electron

Branch `fase-14b-l7-1-splash`. Sumber: mockup splash L0.5 (keputusan pemilik 2026-11-15).

## Berkas
| Berkas | Perubahan |
|---|---|
| `apps/desktop/src/theme.mjs` | `splashHtml(message, detail, resolved, failed)`: logo W SVG inline (ubin biru + path W, `LOGO_W_PATH`), keyframe `wspin` (putar 360° + lompat 14 px, 1,2 dtk, `cubic-bezier(.2,0,0,1)`), `wshadow`, `wpulse`; `prefers-reduced-motion` = pulse, bayangan diam; `failed` = logo redup diam; `body.out main{opacity:0}` + transisi 250 ms; konstanta `SPLASH_FADE_MS`. |
| `apps/desktop/src/csp.mjs` | `SPLASH_CSP` baru (dipasang lewat `<meta>` karena data URL tanpa header). `buildCsp` tidak berubah. |
| `apps/desktop/src/main.mjs` | Hanya alur splash: `SPLASH(..., failed)`, `fadeOutSplash()` dipanggil di awal `loadUi()` (menambah kelas `out` lewat `executeJavaScript`, menunggu 250 ms, baru `loadURL`). Splash galat memakai `failed`. |
| `apps/desktop/test/units.test.mjs` | 3 tes baru (di bawah). |
| `apps/desktop/test/splash-interaksi.mjs` | Uji Electron nyata (CDP). |

## CSP splash
`default-src 'none'; style-src 'unsafe-inline'; img-src data:; base-uri 'none'; form-action 'none'`. Tanpa skrip, jaringan, bingkai. `'unsafe-inline'` untuk gaya hanya karena data URL tidak punya berkas CSS dan keyframe ada di dokumen. Fade dijalankan proses utama (`executeJavaScript`, tidak terkena CSP halaman), jadi tidak butuh skrip di splash. CSP aplikasi utama tidak berubah.

## Hasil
- `npm test` (units): 80 lulus, 0 gagal. Tes baru: kesamaan logo dengan `assets/icon.svg` (path, goresan, gradien, rx); animasi 1,2 dtk, lompat 14 px, reduced motion = `wpulse`, fade 250 ms, galat diam, tiga tema; CSP lewat meta sebelum `<style>`, tanpa `<script>`/`src=`.
- Electron nyata (`node test/splash-interaksi.mjs`, Electron 44.9.2, backend Python nyata, `WORKS_DATA_DIR` sementara, "UI" = server HTTP palsu lewat `WORKS_UI_URL`): terang, gelap, terang + reduced motion, gelap + reduced motion, galat. Dicek: latar body = `THEME_COLORS` (255/255/255 dan 28/28/30), `animation-name` `wspin`/`wpulse`/`none`, durasi 1,2 dtk, 0 skrip, meta CSP ada. Opasitas isi splash selama fade turun 1 → ~0 dalam kurva `--ease-standard` sebelum UI dimuat (lihat `hasil.json`, `frames`).
- Tangkapan layar (PNG penuh jendela, animasi dijeda di 150 ms): `splash-light.png`, `splash-dark.png`, `splash-light-reduced-motion.png`, `splash-dark-reduced-motion.png`, `splash-galat-dark.png`.

## Build `win-unpacked` (tata letak sama lewat `scripts/stage-app.mjs`)
Worktree tidak punya `apps/ui/dist` dan `build/python`; keduanya disalin dari checkout utama (hanya dibaca; UI itu bukan build baru, tidak relevan untuk splash). `node scripts/stage-app.mjs`: berhasil (app:28 ui:232 agent:428 python:9776); `theme.mjs` terpaket memuat keyframe baru. `npm run dist` (electron-builder/NSIS) **tidak dijalankan**.
Temuan di luar lingkup (tidak diperbaiki): `stage-app.mjs` tidak menyalin `subagent-icons.json` ke `resources/agent` (di installer disalin `extraResources`), jadi backend hasil stage gagal start (`StopIteration` di `store/subagents.py:39`) dan `test:packaged` gagal. Setelah berkas itu disalin manual ke `dist-app/Works/resources/agent/`, `node test/packaged-smoke.mjs` hijau (4 ok). Saran: tugas kecil terpisah untuk `stage-app.mjs`.

## Belum/Tidak dicek
- Exe terpaket tidak punya port debug, jadi splash di exe tidak ditangkap layar; hanya diuji lewat Electron dari sumber dan smoke test exe (backend siap).
- Fade diukur lewat opasitas terhitung, bukan rekaman video; tidak ada penilaian kilatan lewat tangkapan per bingkai di UI asli (UI palsu berlatar sama).
- Performa `rotateY` 3D di GPU lemah, DPI selain 100%, dan tema Tasku light di Electron nyata (hanya diuji unit).
- Jendela dengan splash galat tidak diuji ulang setelah "Retry"/pemulihan; alur `restartBackend` ("Restarting Works…") tidak dijalankan.
- `npm run dist` / installer NSIS.
