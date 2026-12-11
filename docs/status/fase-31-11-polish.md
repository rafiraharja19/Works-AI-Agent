# fase-31-11-polish — dua temuan uji manual UI

Cabang `fase-31-11-polish`. Status: PR terbuka, menunggu persetujuan screenshot pemilik.

## Perubahan
1. Settings: label grup pertama ("General") diberi `pt-4` (token spasi ada) supaya tidak menempel ke kotak "Search settings" (`apps/ui/src/routes/settings.tsx`).
2. Margin Explain: `ChatExplainMarkers` menerima prop `underline` (dari sakelar `useMarginExplain()` di `routes/chat.tsx`). Mati: Highlight `explain-note` dihapus (garis bawah hilang), klik frasa dinonaktifkan, marker catatan tampil sebagai jalan masuk. Nyala: perilaku lama. Kartu margin tetap diatur `marginCardsAllowed` (aturan 30.8); Pin dan penyimpanan catatan tidak disentuh.

## Verifikasi
- Vitest `chat-explain-markers.test.tsx` (tes baru: sakelar mati; yang nyala sudah ada), typecheck, eslint berkas ubahan: lulus.
- Electron nyata: `apps/desktop/test/31-11-polish-interaksi.mjs` 23/23 lulus (terang+gelap, 720/1280/1920); screenshot di `docs/design/screenshots/fase-31-11-polish/` (`settings-sebelum|sesudah-*`, `margin-explain-on|off-*`; "sebelum" = kelas lama dikembalikan di DOM).
