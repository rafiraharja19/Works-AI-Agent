# 14b 7.9b-2 UI Explain dari seleksi + versi
- Status: selesai (sebelumnya: menunggu pemilik (PR dibuka, belum merge); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-12 (sesi p7-9b-2-ui-explain, Sonnet 5.5)
- Branch / worktree: fase-14b-p7-9b-2-ui-explain di .claude/worktrees/fase-14b-p7-9b-2-ui-explain-6781da
- Langkah terakhir selesai: UI lengkap (tombol Explain di toolbar seleksi, popover memuat/hasil/galat, Explain again, navigasi versi, batas 20 catatan, galat budget_exceeded); vitest 1328 lulus, typecheck dan lint 0 galat; Electron 109/109 di 1280/1488/1712 terang+gelap tanpa galat halaman.
- Langkah berikutnya: tinjau/merge oleh main chat; lalu 10.8 Katalog bertanda.
- Menunggu: merge (izin pemilik, CI hijau)
- Rencana disetujui: `docs/design/rencana-7-9b-explain.md` (bagian 7.9b-2)
- Bahan: screenshot dan berdampingan-mockup di `docs/status/uji-14b/p7-9b-2/` (`sbs-<tema>-<keadaan>.png`); uji `apps/desktop/test/p7-9b-2-explain-ui.mjs`

## Catatan
- Uji Electron memalsukan POST explain-notes dan `.../again` di halaman (stub fetch); model tidak dipanggil. Backend sudah diuji di 7.9b-1.
- Parser: catatan otomatis tetap maks 6 dan satu per blok; catatan seleksi boleh berbagi blok, total maks 20. `quote` dipakai untuk garis bawah.
- Cancel/menutup saat memuat: popover tertutup, hasil tetap disimpan (backend sudah menulisnya).
- Jawaban lewat markdown: `quote` diperiksa backend terhadap isi mentah; seleksi yang melewati penanda markdown bisa ditolak (`quote_not_in_message`), UI menampilkan pesan "Select plain text".
- Di vitest jsdom `Range.getBoundingClientRect` di-stub.
