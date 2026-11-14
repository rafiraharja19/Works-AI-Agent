# 11.2n — Teks kosong kartu Sources saat pencarian web belum diatur

Keputusan pemilik P10: kartu tetap hanya memuat hasil web search; bila kunci Tavily kosong, teks kosong menjelaskan dan menunjuk ke Settings › Models & keys › API keys. Kalimat dan bentuk aksi dipilih pemilik (pilihan 1 kedua pertanyaan).

## Perubahan
- `sources-card.tsx`: komponen `EmptySources` membaca `secretsApi.list` (query `["secrets"]`, sama dengan keys-section; tanpa endpoint baru). Entri `tavily_api_key` dengan `source === "none"` → "Web search is off. Add a Tavily key to see sources here." + tautan teks accent "Add Tavily key" yang menavigasi ke `/settings?section=models` (API keys). Kunci terisi (gui/env), masih memuat, atau galat → teks bawaan "No sources for this answer".
- `i18n.tsx`: `sources.searchOff`, `sources.addKey`. `keys-section.tsx` tidak disentuh.
- Tes: `sources-card.test.tsx` (+2 keadaan, 10 lolos); `apps/desktop/test/p11-2n-sources-kosong-interaksi.mjs` (Electron nyata, terang+gelap, 1280, DB sementara + Tavily dikosongkan/diisi lewat API sementara) 10/10; `p6-5-sources-interaksi.mjs` memasang kunci palsu agar teks bawaan tetap teruji.

## Hasil
- vitest penuh 179 berkas / 1355 tes lolos; `test:ui-sweep` quick: 0 kegagalan baru.
- Electron: klik aksi → `#/settings?section=models`, kartu "API keys" tampil.
- PNG (folder ini): `{light,dark}-1-tavily-kosong`, `-2-aksi-buka-api-keys`, `-3-tavily-terisi-tanpa-sumber`, `-4-lima-sumber` (tak berubah).

## Catatan
- `p6-5-sources-interaksi.mjs`: 2 cek (latar hover/terpilih pada pemilih jawaban) gagal juga di `origin/main` (dijalankan dengan 3 berkas PR ini dikembalikan ke main: 4 kali gagal per cek, sama), jadi bukan akibat PR ini. Penyebab: tes basi sejak 11.2b (P1) yang menghapus semua kotak jawaban. Kedua cek diperbarui sesuai P1 (tanpa latar dan lebar garis tepi 0 pada keadaan hover dan terpilih; klik tetap memilih "Answer N of M", dicek terpisah). Tidak dilonggarkan. Hasil akhir p6-5: 0 gagal (terang+gelap, 1280+1712).
