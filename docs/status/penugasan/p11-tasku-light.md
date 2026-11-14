# p11-tasku-light

- **Judul:** 14b Tema Tasku light di Appearance
- **Branch:** `fase-14b-tasku-light`
- **Model / effort:** claude-sonnet-5-5 / medium
- **Batch:** P27 tema Tasku light, langkah 2 (implementasi; setelah 11.2za/11.2zb merge)

## Brief
Langkah awal: `git fetch origin && git reset --hard origin/main` selama branch belum punya commit sendiri.

Baca:
- `docs/design/tasku-light/laporan.md`: peta token (§2), kontras (§3), **Keputusan pemilik** (§4), catatan implementasi (§5); pratinjau `docs/design/tasku-light/pratinjau.html`;
- P27 di `docs/design/rencana-p11-2-perbaikan.md`;
- `docs/design/apple-design.md` (token, tema).

Keputusan pemilik (ringkas; rincian di laporan §4):
- Appearance › Theme = System / Light / Dark / **Tasku light**. Light Apple tetap. System tetap memilih Light/Dark Apple; Tasku light hanya bila dipilih manual.
- Nilai token = tabel §2 laporan, dengan `--accent-link #a8360a`; `--accent`/`--primary` `#c2410c`; latar `#f3ecdc`, sidebar `#faf3e1`, kartu grouped `#fffaee`.
- Gaya tetap Works: Inter + Source Serif, radius 8/12/16, aksen tunggal (teal hanya `--status-info`). Tanpa dekorasi TasKU.
- Kontras tinggi ikut turunan TasKU (§2 baris terakhir).

Kerjakan:
1. `apps/ui/src/styles.css`: blok `:root[data-theme="tasku-light"]` (+ varian kontras tinggi). Periksa semua selektor `:not([data-theme="light"])`, `@custom-variant dark`, dan blok `prefers-color-scheme` agar Tasku light diperlakukan sebagai tema terang (bukan gelap).
2. `apps/ui/src/lib/theme.ts` (+ penyimpanan preferensi tema yang ada) dan kontrol Theme di Settings › Appearance: pilihan keempat "Tasku light" (ikon atau label sesuai pola segmented sekarang; bila segmented 4 opsi tidak muat, **berhenti dan tanya**). Tema kode/diagram/artifact/office preview (`use-code-theme.ts`, `chat-artifact-*.tsx`, `chat-office-preview.tsx`) memperlakukan Tasku light sebagai terang.
3. Electron (`apps/desktop`): warna `titleBarOverlay` / latar jendela mengikuti tema (cari pemetaan tema di `apps/desktop/src/theme.mjs`); Tasku light memakai latar `#f3ecdc` dan simbol gelap.
4. `design-tokens.test.ts`: pasangan kontras §3 untuk Tasku light.

Selesai bila:
- vitest UI hijau (tes token + pilihan tema baru); `test:ui-sweep --tier quick` 0 kegagalan baru;
- uji Electron nyata (data sementara), Tasku light di 1280 dan 1712: chat (dengan kode, diff, kartu izin), sidebar, Settings Appearance + General, Tasks, Knowledge, Inbox, dan strip tombol jendela; regresi singkat Light dan Dark (Appearance saja). PNG di `docs/status/uji-14b/tasku-light/`;
- laporan `docs/status/uji-14b/tasku-light/laporan.md`: token yang dipakai, rasio kontras terukur, daftar selektor tema yang diubah, "Belum/Tidak dicek";
- PR terbuka. **Jangan merge.**

Batas: `styles.css` (blok tema), `lib/theme.ts`, kontrol Theme Appearance, `use-code-theme.ts` dan komponen artifact/office preview hanya pada pemeriksaan tema, `apps/desktop/src/theme.mjs`, tes, skrip uji Electron. **Jangan membuka atau menyentuh `D:\VSCode\TaskuBuddyWebDevelopment`** (semua nilai sudah ada di laporan). Jangan sentuh berkas 11.2zc (`pending_tool_calls.py`, `resume_response.py`, migrasi).

**Titik berhenti (berhenti dan lapor ke main chat):** keputusan visual di luar laporan §4 (mis. ikon/label kontrol Theme, warna yang tidak ada di peta); perubahan yang mengubah Light/Dark Apple; lebih dari 12 berkas.

Aturan:
- DB nyata tidak disentuh; pakai `WORKS_DEMO_DIR` sendiri, jangan tutup demo milik pemilik;
- jangan jalankan suite penuh berulang; commit + push tiap kemajuan;
- commit `git -c user.name="RAFI RAHARJA" commit`, stage path eksplisit.

**Titik berhenti akhir:** PR terbuka.

## Latar (background)
Repo Works (Electron + React + FastAPI + SQLite lokal), Fase 14b. Pemilik ingin mode light aplikasi TasKU (proyek web pemilik) tersedia di Works sebagai tema tambahan. Audit palet (PR 520) memetakan token TasKU ke token Works dan pemilik sudah menjawab semua pilihan visual. Implementasi dikerjakan setelah perbaikan kartu izin 11.2za/11.2zb, sesuai urutan pilihan pemilik. Main chat (Opus) memeriksa laporan + CI; merge atas izin pemilik. Balas bahasa Indonesia, ringkas.
