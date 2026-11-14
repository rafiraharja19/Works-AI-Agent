# p11-2h-sidebar-no-drag

- **Judul:** 14b 11.2h Tombol lipat sidebar bisa diklik
- **Branch:** `fase-14b-p11-2h-sidebar-no-drag`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P11 11.2 gelombang 2 ([rencana-p11-2-perbaikan.md](../../design/rencana-p11-2-perbaikan.md)); prasyarat 11.2d (PR 479) merge

## Brief

Bug: sidebar riwayat tidak bisa dilipat ke rail, karena tombol lipat tidak bereaksi pada klik mouse nyata. Keputusan P5: perbaiki wilayah drag saja, tanpa tombol baru.

Akar (laporan 11.2a §5):
- tombol "Collapse sidebar" di header sidebar (`app-sidebar.tsx:169-172`, kelas `.app-toolbar-drag`) terukur `-webkit-app-region: drag`;
- aturan no-drag di `styles.css:415` hanya berlaku untuk `.app-toolbar :is(button, a, …, [data-no-drag])`, jadi atribut `data-no-drag` di tombol tidak berpengaruh;
- di Windows, wilayah drag menelan klik.

Kerjakan:
1. `styles.css`: aturan no-drag juga mencakup kontrol interaktif di dalam `.app-toolbar-drag` (dan `[data-no-drag]` di mana pun). Periksa semua wilayah drag lain, mis. header pane/side chat, untuk tombol yang sama terjebak.
2. Tes Electron: setiap `button`/`a`/`input`/`[role=button]` yang terlihat di header sidebar dan toolbar harus `-webkit-app-region: no-drag`. Wilayah kosong header tetap `drag` agar jendela bisa digeser.
3. **Uji klik OS nyata dengan jendela Electron terlihat di depan** (bukan `.click()`/CDP): klik tombol lipat → rail 56 px; klik "Expand sidebar" → 280 px; `Ctrl+\` tetap bersiklus. 1280 dan 1712, terang+gelap. Bila klik nyata tidak bisa diotomasi, tulis langkah uji manual untuk pemilik dan lapor.
4. Laporan `docs/status/uji-14b/p11-2h/laporan.md`, PR, lapor. **Jangan merge.**

Batas: `styles.css` (aturan app-region), `app-sidebar.tsx`, tes Electron. Tanpa tombol baru (P5).

Baca:
- `CLAUDE.md`;
- "Aturan kerja tiap sub-phase" di `docs/design/rencana-perbaikan-pasca-audit-14b.md`;
- `docs/design/rencana-p11-2-perbaikan.md` (keputusan P1–P7);
- audit `docs/status/uji-14b/p11-2a/laporan.md`;
- fondasi `docs/status/uji-14b/p11-2d/laporan.md` (API `PaneHeading`/`PaneCard`/`Row`/`FormRow` di `apps/ui/src/components/kit.tsx`);
- masukan `docs/design/foto-11-2-pemilik/masukan.md` beserta fotonya (foto 3 = contoh benar).

Aturan:
- Keputusan P1–P7 mengalahkan mockup lama. Bila ada pilihan visual baru, berhenti dan tanya main chat.
- `WORKS_DATA_DIR` sementara; DB nyata tidak disentuh.
- Prasyarat worktree baru: `npm ci`, `node node_modules/electron/install.js`, `npm run build` di `apps/ui`.
- Gelombang 2: 11.2c, 11.2e, 11.2f paralel; 11.2h menyusul. Jangan sentuh berkas sesi lain (tabel rencana).
- Aturan giliran:
  - jangan akhiri giliran saat tugas latar berjalan (`timeout` maks 10 menit per perintah, atau Monitor);
  - commit + push tiap kemajuan, lalu periksa commit ada di remote;
  - akhiri dengan laporan akhir atau laporan hambatan.
- Tes yang gagal: jalankan baseline di `origin/main` dulu. Assert tidak dilonggarkan.
- Commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti:** PR terbuka.

## Latar (background)

Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b pasca-audit, gerbang akhir P11. Masukan pemilik dari demo 11.2 (2026-11-14) diaudit di 11.2a; keputusan P1–P7 ada di `docs/design/rencana-p11-2-perbaikan.md`. Gelombang 1 (11.2b kotak jawaban, 11.2d fondasi kartu Settings, 11.2g landing) sudah merge. Main chat (Opus) memeriksa dan merge. Balas bahasa Indonesia, ringkas.
