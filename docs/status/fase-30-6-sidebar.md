# Fase 30.6: Sidebar (B13) resize tepi + accordion Bots/Recents

- Status: **kode + uji + Electron (61/61, terang/gelap x 720/1280/1920) selesai; menunggu CI dan persetujuan screenshot pemilik di PR**
- Branch / worktree: `fase-30-6-sidebar` di `D:\Works-AI-Agent\fase-30-6-sidebar`

## Keputusan pemilik
- Nilai KP-5 diubah dari 280 px (200-440) menjadi **245 px bawaan, rentang 190-360 px**, Bots dan Recents **terbuka** bawaan, mengikuti mockup Obsidian `D:\Obsidian-Vaults\mockup-works-unified.html` (baris 68-73 pegangan, 242-244 keadaan awal, 1125-1134 resize + klik ganda reset). Dicatat di `rencana-fase-27-36.md` KP-5.
- Pegangan: zona tarik 8 px di tepi kanan (pola Orca `useSidebarResize` + `sidebar/index.tsx`, `cursor-col-resize`), garis 2x28 px berubah 2x52 px `primary` saat hover/fokus/tarik (mockup `.resizer-v`).
- Bots: kerangka accordion berisi "No bots yet" (fitur Bots = Fase 35, tidak dibangun).

## Perubahan
- `app-sidebar.tsx`: lebar tersimpan `works.sidebarWidth` (disinkronkan lintas jendela lewat event `storage`), `role="separator"` + `aria-valuemin/max/now`, panah kiri/kanan 16 px, Home/End, klik ganda reset 245; accordion `works.sidebarSections` (`aria-expanded`).
- `sidebar-recents.tsx`: label "Recents" dipindah ke judul accordion (di luar target awal, perlu agar tidak ganda).
- Uji: `app-sidebar.test.tsx`, `sidebar-recents.test.tsx`.

## Tidak dikerjakan
- Mockup menyusutkan sidebar ke rail bila ditarik < 155 px; tidak termasuk permintaan pemilik.
