# Rencana R1 — ruang kosong di bawah viewport

> **Disetujui pemilik 2026-11-10.**

## Masukan pemilik
Di bagian paling bawah viewport masih ada ruang kosong, sehingga di bawah Settings (sidebar) tersisa ruang kosong. Ruang ini harus hilang. Foto: [foto-pasca-audit/r1-ruang-bawah.png](foto-pasca-audit/r1-ruang-bawah.png) (layar "Set up Works", tema gelap).

## Hipotesis awal (main chat, belum diverifikasi)
- Shell `apps/ui/src/routes/__root.tsx:83` memakai `h-dvh`; tinggi ini bisa berbeda dengan tinggi area isi jendela.
- Padding atau margin footer Settings di `apps/ui/src/components/app-sidebar.tsx` (sekitar baris 118).
- Jendela Electron `titleBarStyle: "hidden"` + `titleBarOverlay` (`apps/desktop/src/theme.mjs`): di Windows, jendela tanpa bingkai bisa menyisakan pita saat dimaksimalkan atau setelah di-resize.

## Sub-fase R1 (satu sesi Sonnet medium, satu PR)
1. **Audit** di Electron nyata:
   - ukur `window.innerHeight` vs `getBoundingClientRect()` html, body, `#root`, shell, sidebar, footer Settings, `main`, dan wadah gulir halaman;
   - cari elemen yang menyisakan pita bawah;
   - keadaan: jendela normal, dimaksimalkan, setelah resize; lebar 1280 dan 1712; terang + gelap;
   - halaman: Chat, Set up Works (onboarding), Settings (modal), Inbox, Tasks, Knowledge.
   - Hasil ditulis ke `docs/status/r1-ruang-bawah.md` (tabel angka per keadaan) sebelum memperbaiki.
2. **Perbaikan** di akar, satu tempat. Jarak bawah Settings di sidebar mengikuti mockup `sidebar-kanal`.
3. **Uji** Electron baru `apps/desktop/test/r1-ruang-bawah-interaksi.mjs`:
   - tepi bawah shell = tinggi area isi jendela (selisih 0px);
   - jarak footer Settings ke tepi bawah = nilai mockup;
   - semua keadaan dan halaman di atas;
   - screenshot berdampingan dengan mockup di `docs/status/uji-14b/r1/`.

## Titik berhenti
- Akar di jendela Electron/Windows (opsi `BrowserWindow`, perilaku maximize) → berhenti dan lapor, pemilik memutuskan.
- Keputusan visual yang tidak diatur mockup → tanya pemilik.
- Lebih dari 5 berkas.
