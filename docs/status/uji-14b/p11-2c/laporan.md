# 11.2c Code font jadi Combobox: laporan

Branch `fase-14b-p11-2c-code-font`. Keputusan P2 ([rencana-p11-2-perbaikan.md](../../../design/rencana-p11-2-perbaikan.md)); acuan visual foto 3 (Interface font).

## Perubahan
- `apps/ui/src/components/settings/appearance-section.tsx`: Code font = `Combobox` (cari, `Row` dari `@/components/kit`). Opsi 1 "Default (JetBrains Mono)" (nilai `""`), lalu font monospace terpasang; tiap baris dipratinjau dengan fontnya. Nilai tersimpan yang tidak ada di daftar tetap jadi opsi terpilih, berlabel "(not installed)" bila daftar berhasil dimuat (tanpa API: nama saja). Blok galat "font tidak valid" dihapus. Lebar kontrol `w-72` agar "Default (JetBrains Mono)" tidak terpotong.
- `apps/ui/src/lib/local-fonts.ts` (baru): `queryLocalFonts()` → family unik → saring monospace dengan canvas (lebar "iiii" = "WWWW", diukur dengan dua fallback `monospace`/`serif` supaya font simbol tanpa glyph huruf gugur) → urut abjad, hanya nama lolos `CODE_FONT_PATTERN`. Cache per sesi; gagal → coba sekali lagi 1,5 dtk, lalu daftar kosong dan tidak di-cache. Tanpa API (web/remote) → daftar kosong, pemilih hanya Default + nilai tersimpan.
- `apps/desktop/src/permissions.mjs` (baru) + `main.mjs` `configureSession`: izin `local-fonts` ditambahkan ke set izin, dievaluasi lewat `permissionAllowed(permission, url, isTrustedUrl)`; hanya `app://works` (dan origin dev yang sudah tepercaya). Tanpa IPC baru.
- `CODE_FONT_PATTERN`/`normalizeAppearance` tidak diubah: nilai lama dari storage tetap terbaca.
- Mockup `docs/design/mockup-14b.html` + spec `settings.md`: baris Code font = pemilih + popover cari; keadaan `appearance-font-salah` diganti `appearance-font-kode` ("Code font terbuka"); `gerbang-mockup.mjs` disesuaikan.

## Catatan keamanan (untuk PR)
`local-fonts` memberi halaman daftar nama/family font terpasang (`queryLocalFonts`). Tidak ada jalur berkas, tidak ada akses tulis, dan data font mentah tidak dibaca (hanya `family`). Izin hanya untuk origin tepercaya (`app://works`, dev UI); origin lain, termasuk iframe/sandbox, ditolak seperti izin lain. Risiko residu: daftar font dapat dipakai sidik jari, tetapi UI hanya memuat konten lokal aplikasi sendiri.

## Uji
| Uji | Hasil |
|---|---|
| vitest `local-fonts.test.ts`, `appearance-section.test.tsx` (canvas tiruan, cadangan tanpa API, nilai lama, kegagalan tak di-cache) | lulus; seluruh vitest UI 1347 lulus; `tsc` bersih |
| `units.test.mjs` + `mockup-spec.test.mjs` (izin `local-fonts`: origin tepercaya ya, asing/kosong tidak, izin lain tetap) | 69 lulus, 0 gagal |
| Electron nyata, jendela terlihat, `apps/desktop/test/p11-2c-code-font-interaksi.mjs` (terang+gelap, 1280/1712) | 25/25: `queryLocalFonts` ada; Default pertama; Consolas/Cascadia/Courier New ada; Arial/Segoe UI tersaring; pratinjau font pada baris; memilih Consolas memasang `--font-code-user` dan `--font-code` berawalan "Consolas"; tombol menampilkan pilihan; nilai lama "Font Hantu" tampil "(not installed)" |

PNG (Combobox terbuka, 1280 dan 1712, terang dan gelap, plus keadaan terpilih): `p11-2c-sesudah-{light,dark}-combobox-{1280,1712}.png`, `p11-2c-sesudah-{light,dark}-terpilih-1280.png`.

## Batas diketahui
- Heuristik canvas masih meloloskan sebagian font simbol berlebar tetap yang punya glyph huruf (mis. "Wingdings 2", "Marlett" tampil di daftar). Dibiarkan; bukan blocker.
- Pernah satu kali (1 dari ±12 lari) daftar kosong pada pembukaan pertama setelah Electron baru jalan; penyebab pasti tidak tertangkap (queryLocalFonts normal saat dipanggil ulang). Dimitigasi: satu kali coba ulang + kegagalan tak di-cache. Tidak terulang pada ≥10 lari berikutnya.
