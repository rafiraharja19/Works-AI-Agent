# Laporan 14b-L L3.1: pemilih ikon/tint subagen

Branch `claude/fase-14b-l3-1-pemilih-ikon-a23a2b`. Mockup L0.2 permukaan 9.

## Berkas (5 + foto)
- `apps/ui/src/components/settings/subagent-icon-picker.tsx` (baru): dialog "Choose icon": kisi 10 kolom × 50 ikon (`lib/subagent-icons.json`), baris "Tint" lima bulatan (Neutral, Blue, Green, Orange = `amber`, Violet), pratinjau `SubagentAvatar` + nama + "Preview on the Session rail", Cancel/Done. Pilihan baru hanya berlaku setelah Done; Cancel/Esc membuang.
- `apps/ui/src/components/settings/subagents-section.tsx`: baris "Icon" (pratinjau + "Change…") di form profil; `icon`/`tint` ikut `create`/`update`; `SubagentAvatar` di baris daftar profil. Jalur "Edit then create" dari usulan tidak menampilkan baris Icon (API usulan tidak menerima `icon`/`tint`).
- `apps/ui/src/lib/settings-api.ts`: `ProfileInput` + `icon`, `tint` (di luar daftar batas brief, satu baris tipe; API L1.1 sudah menerima).
- `apps/ui/src/components/settings/subagent-icon-picker.test.tsx` (baru, 4 tes): pilihan awal + nama aksesibel, simpan ikon+tint via PATCH, Cancel membuang, panah/roving tabindex + Esc.
- `apps/desktop/test/l3-1-pemilih-ikon-interaksi.mjs` (baru): uji Electron CDP, data dir sementara (seed), terang + gelap.

## Aksesibilitas
Kisi = `radiogroup` "Icon", tiap sel `role=radio` + `aria-label` nama ikon + `aria-checked`; roving tabindex; panah 2D, Home/End, Enter/Space memilih, Esc menutup dialog (fokus kembali ke "Change icon"). Tint = `radiogroup` berlabel "Tint". Dialog Radix (focus trap).

## Hasil
- `vitest src/components/settings`: 32 berkas, 234 tes hijau (termasuk `design-tokens.test.ts` dijalankan terpisah, hijau). `tsc --noEmit` 0 galat. `npm run lint` 0 galat.
- Electron nyata (data dir sementara, 1 slot): terang + gelap semua OK (avatar di daftar, baris Icon, 50 ikon + 5 tint, panah, Enter, Esc menutup pemilih saja, pilihan dibuang, simpan → API menunjukkan rocket/green). Satu kali percobaan awal Enter gagal karena skrip tidak mengirim `text` Enter (diperbaiki di skrip); satu putaran berikutnya 1 gagal tak terulang (waktu), putaran ketiga semua OK.
- Foto: `l3-1-{light,dark}-{daftar,form,pemilih,pemilih-violet,setelah-done,daftar-sesudah}.png`.

## Catatan keputusan
- Sel terpilih memakai `ring-1 ring-current` + latar tint `SubagentAvatar` (radius `rounded-md` 8, bukan 7 px mockup: token terdekat, sama dengan L2.9).
- Bulatan tint memakai token `accent`, `status-success`, `status-warning`, `status-pro`, `muted-foreground` (tanpa token baru).

## Belum/Tidak dicek
Kontras tiap tint di atas latar gelap secara terukur; pemicu fokus balik ke "Change icon" setelah Done di Electron (hanya vitest/Esc); layar sempit <720; profil dari usulan (tanpa pemilih, sengaja); suite vitest UI penuh (hanya `components/settings`); suite backend (tidak diubah).
