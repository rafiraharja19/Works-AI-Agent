# 11.2g — Halaman awal: sapaan + composer

Keputusan pemilik P4 (foto 8). Branch `fase-14b-p11-2g-landing`.

## Perubahan
- `apps/ui/src/components/chat-landing-state.tsx`: dihapus kartu "What I can help with" dan "Limits", tiga chip saran, catatan "No conversation yet…", dan impor `UnstyledButton`. Sisa: sapaan, composer, placeholder berputar. Transisi composer turun dan SetupBanner tidak disentuh.
- `apps/ui/src/lib/i18n.tsx`: dihapus 12 kunci tak terpakai: `bot.empty`, `bot.landingCanHelp{Title,Schedule,Research,Files,Web}`, `bot.landingLimits{Title}`, `bot.landingLimit{Dashboard,Consent}`, `bot.suggest{Schedule,Tasks,Plan}`. `bot.emptyHistory` (sidebar) tetap. i18n hanya satu bahasa (EN); tidak ada berkas ID.
- Grep: tidak ada pemakai kunci itu di tempat lain (src, tes).

## Uji
| Uji | Hasil |
|---|---|
| `npx vitest run` (apps/ui) | 177 berkas, 1341 tes lulus |
| `npm run build` (apps/ui) | hijau |
| `node test/ui-sweep.mjs --tier full --scope composer-landing` | 0 kegagalan |
| `node test/composer-interaksi.mjs` (Electron nyata, 1280 dan 1712, terang+gelap, landing dan chat, Enter kirim) | 166/166 lulus |

Data seed sementara (`WORKS_DATA_DIR` temp); DB nyata tidak disentuh.

## PNG (Electron nyata)
`landing-{light,dark}-{1280,1712}.png` di folder ini. Sapaan + composer berada di tengah vertikal; tidak ada kartu, chip, atau catatan. Banner "Works is not connected…" adalah SetupBanner (di luar lingkup; muncul karena data demo tanpa kunci).

## Catatan
- Gelombang `test:ui-sweep` memotret hanya tepi tiap lebar; PNG diambil dari `composer-interaksi` yang memotret 1280/1712 persis.
- Tidak ada tes khusus yang menegaskan ketiadaan elemen; pemeriksaan lewat PNG dan grep. Tidak ditambahkan karena perubahan hanya penghapusan.
