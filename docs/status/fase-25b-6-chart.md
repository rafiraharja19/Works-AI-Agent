# Status: fase 25b.6 Chart + Parametric
- Status: selesai (ditutup batch hygiene 2026-12-06)

- Diperbarui: 2026-12-02
- Branch: `fase-25b-6-chart` · Worktree: `D:\Works-AI-Agent\fase-25b-6-chart`
- Keadaan: implementasi dan uji lokal selesai; PR ke `main`. Jangan merge tanpa izin pemilik.
- Langkah berikutnya: CI `ci-ok` hijau, lalu laporan ke main chat.

## Yang berubah

- Chart (mockup tab `chart`): grafik menempel kartu di bawah garis rambut; area 200 + baris label sumbu X 22. Pie tetap 200.
- Legenda sendiri di bawah grafik (garis warna 10×3 + nama 12 abu), klik menyembunyikan seri, lebih dari 6 seri dilipat "Show more" (sebelumnya 8). Legenda Recharts dihapus.
- Tooltip bergaya popover radius 12; garis kisi 0,5 tanpa putus-putus; sumbu tanpa garis dan tanda.
- Parametric (tab `param`): slider `.chart-slider` (trek 6, isi aksen, kenop 16) di atas `input type="range"` asli; satu baris bergaris per parameter (label 12 abu, nilai mono 12 kanan); "Show analysis" plain pindah ke kaki kartu.
- Gaya slider hanya berlaku pada `.chart-slider`; slider lain tidak berubah.

## Beda piksel dari komponen/token bersama (diputuskan pemilik 2026-12-02: pertahankan app)

| Bagian | Mockup | App |
|---|---|---|
| "Show analysis" tinggi / huruf / tebal | 26,8 / 13 / 400 | 28 / 12 / 600 (Button `sm`) |
| "Show analysis" warna huruf | warna tautan | warna teks (Button `plain`) |
| "Show analysis" latar | warna kartu | transparan (tampak sama) |
| Tinggi tombol di lebar 720 | 26,8 (tombol), 17,4 (item legenda) | 40 (target sentuh); legenda dua seri 50 |
| Tinggi baris slider / item legenda 1280 | 34,4 / 17,4 | 33,6 / 16,8 (token tinggi baris) |
| Lebar kolom grafik dan slider | 650 (1280) / 624 (720) | 738,4 / 634,4 (lebar kolom chat) |

## Beda lain yang sengaja

- Sumbu Y tetap tampil (mockup tidak menggambarnya): menghapusnya menghilangkan skala data.
- Warna seri memakai token chart (baris rencana 25b.6); untuk dua seri pertama sama dengan mockup.
- Selisih ≤ 1 px: kotak parametric 220 vs 221 dan jarak kepala ke kotak 0,8 vs 0, karena garis rambut ada di isi bingkai `ChatBlock`, bukan di kotak grafik.
- Tanpa cincin fokus pada slider: keputusan 25c.2 (KC-1) untuk seluruh aplikasi. Panah, Home, End, dan Tab diuji.
- Sumbu Y otomatis: mengubah amplitudo saja menggeser label skala, bentuk kurva tetap (perilaku lama).

## Verifikasi

- Vitest 7 berkas (termasuk guard token, `controls-gate`, `primary-buttons`, a11y): 185 lulus.
- `npm run typecheck` lulus; lint dua komponen 0 error, 3 peringatan `react-refresh/only-export-components`.
- Electron nyata `apps/desktop/test/25b-6-chart-interaksi.mjs`: 70 cek lulus (light/dark × 1280/720; slider tetikus dan papan ketik, legenda, Show more, tooltip, Show analysis, tanpa scroll horizontal, tanpa error konsol). Data palsu di `.tmp-works-data`.
- Bukti dan angka banding: `docs/status/komparasi/bukti/fase-25b-6/` (`hasil-25b-6.json`).
