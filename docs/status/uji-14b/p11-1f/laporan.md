# 11.1f Sidebar ikut mockup

Keputusan pemilik 2026-11-13 (via main chat): lebar sidebar 280 px mengikuti `sidebar-kanal`; **mencabut keputusan 2.6 (240 px)**. Mockup seksi `sidebar` (240 px) bertentangan dan tidak diubah.

| Beda | Perubahan | Berkas |
|---|---|---|
| N1 label filter terpotong | Lebar sidebar 280; tombol segmen `flex-auto` (lebar sesuai isi) sehingga "Desktop/WhatsApp/Telegram" utuh | `app-sidebar.tsx`, `sidebar-recents.tsx` |
| S3/SB2 badge Inbox | Expanded: pil tint `bg-accent/12` + `text-accent`; rail: lingkaran solid 16 px (2 digit tetap pil) | `app-sidebar.tsx` |
| S3 judul Works | 14 px/600 (`text-body font-semibold`) | `app-sidebar.tsx` |
| S3/SB1 tombol tutup, hint Ctrl K | Dipertahankan (5.1a varian B; mockup diam soal Ctrl K) | — |
| S4 titik status | Sudah sesuai mockup `.dot` 8 px; tes vitest gen/waiting/unread sudah ada (`sidebar-recents.test.tsx`) | — |

Dampak 280 px: `APP_SIDEBAR_PX` 240→280 di `routes/chat.tsx`; breakpoint wide 1560, medium 1048. **Jendela 1520–1559 px kini layout medium (sebelumnya wide).** 1488 tetap medium; 1712/1920 wide. Berkas luar sidebar (izin main chat): `chat.tsx`, `chat-viewport.test.ts`, tes Electron `p5-1`, `p2-5`, `g1` (angka 240→280, query 1560/1048; tanpa assert dilonggarkan). `docs/design/apple-design.md` §3.2 + baris §11 diperbarui.

## Bukti
- vitest `@works/ui`: 177 file / 1331 tes lulus (sebelum perubahan segmen); `src/components` 834 lulus sesudahnya. typecheck bersih, lint 0 galat.
- Electron `p2-5`: 30/30 lulus (sidebar nyata 280, 1488→medium, 1712→wide).
- Electron `p5-1`: assert 280 dan animasi lulus; **2 gagal bawaan**: "toggle toolbar: rail → expanded" dan "kolom chat kembali ke posisi awal". Penyebab: toolbar chat `bare` (5.6, commit 4d2a3d22) tidak punya tombol "Toggle sidebar"; tidak terkait lebar.
- Electron `g1`: 26/28; **2 gagal bawaan** "label grup 11 px" (kode 12 px sesuai mockup `.grp`; tes/dokumen sebut 11). Tidak terkait 280.
- **Baseline `origin/main` (452a82d5, worktree sementara, build sendiri, `WORKS_DATA_DIR` sementara):** kegagalan yang sama persis.
  - `p5-1`: 48/56 lulus. Gagal 2 kasus × 4 kombinasi tema/lebar: "toggle toolbar: rail -> expanded" dan "kolom chat kembali ke posisi awal" (mis. `388.8->296.8`, `604.8->512.8`).
  - `g1`: 26/28. Gagal "light expanded: label grup 11 px" dan "dark expanded: label grup 11 px" (terukur `12px`).
  - Jadi keempat kasus **bawaan, bukan regresi PR ini**; tidak diperbaiki di sini (usul sub-phase T-n: perbarui tes ke toolbar chat tanpa tombol toggle dan ke label grup 12 px mockup). Di branch ini p5-1 dan g1 gagal pada kasus yang sama dan tidak ada kasus lain.
- Tidak diuji: 1920 di Electron (hanya 1280/1712 di gerbang; logika 1920 = wide, sama dengan 1712); 
- PNG berdampingan terang+gelap 1280+1712: `sidebar-kanal-all-*` dan `sidebar-expanded-*` di folder ini (mockup vs Works).

## Kenapa `docs/design/apple-design.md` diubah
Aturannya (§Sumber kebenaran langkah 4 dan §3.2 "Ukuran baku") menulis lebar sidebar 240 px sebagai ukuran baku dan mewajibkan keputusan baru dicatat di §11. Karena 11.1f mengganti 240 → 280 (keputusan pemilik), dokumen diperbarui agar tidak bertentangan dengan kode: satu frasa di §3.2 dan satu baris di §11.
