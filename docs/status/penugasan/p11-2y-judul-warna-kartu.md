# p11-2y-judul-warna-kartu

- **Judul:** 14b 11.2y Judul kelompok lebih tegas + warna kartu gaya Apple grouped
- **Branch:** `fase-14b-p11-2y-judul-warna-kartu`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2, masukan demo ketiga (11.2x ∥ 11.2y)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Masalah (pemilik, foto: `docs/design/foto-11-2-pemilik-d/foto-2.png`, teks: `masukan.md` butir 2): di Settings, Tasks (termasuk tab Scheduled), Knowledge, dan Inbox, judul kelompok (mis. "General") terlalu samar, dan kartu tidak terbedakan dari latar sehingga isi kartu kurang terlihat. Berlaku terang dan gelap.

Keputusan pemilik (`docs/design/rencana-p11-2-perbaikan.md`, bagian "Masukan demo ketiga"):
- **P23 judul kelompok:** 1 px lebih besar dari isi kartu, tebal 600, warna teks utama (bukan abu). Settings 14/600 (isi 13); Tasks/Knowledge/Inbox 15/600 (isi 14, skala `.page-scale`).
- **P24 warna kartu, gaya Apple grouped:** terang = kartu putih di atas latar halaman abu; gelap = kartu sedikit **lebih terang** dari latar halaman. Garis 0,5 px tetap. Menggantikan "kartu tanpa latar" di P13.
- **P25 cakupan:** Settings, Tasks, Knowledge, Inbox. Chat dan rail sesi tidak berubah.

Titik kode (dicek main chat):
- `apps/ui/src/components/kit.tsx:63` `PaneHeading` (`text-footnote font-medium text-muted-foreground`) dan `PaneCard` (baris 69);
- `apps/ui/src/styles.css`: `.page-scale` (sekitar baris 895–915) dan token warna latar/permukaan; `components/page-shell.tsx`;
- latar panel Settings (`routes/settings.tsx` / `components/settings/*`);
- `apps/ui/src/components/inbox-page.tsx`: judul `SEC` (baris 162/178/191), kartu item `rounded-xl border-hairline` (baris 77, 195).

Kerjakan:
1. Satu sumber nilai: token CSS untuk latar halaman grouped dan latar kartu (terang + gelap), dipakai Settings, `PageShell`, dan Inbox. Pakai token warna Works yang sudah ada bila ada yang cocok (cek `docs/design/apple-design.md`); jangan angka warna tersebar.
2. `PaneHeading`: ukuran per konteks (Settings 14, halaman 15 lewat `.page-scale`), 600, warna teks utama.
3. `PaneCard` memakai latar kartu; latar area isi Settings/halaman memakai latar grouped. Periksa kontras kontrol di dalam kartu (input, segmented, tombol `bg-transparent`, hover `bg-surface`) tetap terbedakan di kedua mode.
4. Inbox: judul `SEC` dan kartu item mengikuti token yang sama.

Selesai bila:
- vitest UI hijau (tes pengunci kelas/token diperbarui);
- `test:ui-sweep` seksi terkait 0 kegagalan baru;
- uji Electron, terang + gelap, 1280 dan 1712: Settings (General, Appearance, satu bagian dengan form), Tasks (Reminders + Scheduled), Knowledge (satu tab), Inbox; sebelum/sesudah. PNG di `docs/status/uji-14b/p11-2y/`;
- laporan `docs/status/uji-14b/p11-2y/laporan.md`: token baru dengan nilai terang/gelap, rasio kontras teks utama di kartu, bagian "Belum/Tidak dicek";
- PR terbuka. **Jangan merge.**

Batas: `kit.tsx`, `styles.css` (token warna + `.page-scale`), `page-shell.tsx`, pembungkus Settings, `inbox-page.tsx`, tesnya, skrip uji Electron. Jangan sentuh `components/question-card/**` (11.2x paralel), chat, rail sesi.

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual yang tidak diatur P23–P25 (mis. nilai warna pasti bila token yang ada tidak cocok dan butuh warna baru, latar sidebar Settings, sudut/bayangan kartu); perubahan yang ikut mengubah chat atau rail; lebih dari 12 berkas.

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- jangan jalankan suite penuh berulang; commit + push tiap kemajuan;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti akhir:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b gerbang akhir P11. Gelombang 3 menyamakan Tasks/Knowledge dengan gaya Settings (PR 508–511: `PageShell`, `.page-scale`, `PaneCard`/`Row`/`FormRow`, judul kelompok di luar kartu). Pemilik demo ulang ketiga (11.2u) dan meminta judul kelompok lebih tegas dan kartu berwarna beda dari latar (P23–P25). 11.2x (buram kotak kode kartu izin) paralel. Main chat (Opus) memeriksa laporan + CI dan merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
