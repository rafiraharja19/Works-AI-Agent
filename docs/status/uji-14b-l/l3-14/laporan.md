# Laporan 14b-L L3.14 Navigasi pane panjang

- Branch: `fase-14b-l3-14-navigasi-pane` (base `fase-14b-3c-integrasi`). Berkas: `components/settings/pane-nav.tsx` (baru) + tes, `routes/settings.tsx`, `access-section.tsx`, `providers-section.tsx`.
- C0.2: `PaneNav`, satu tombol per kartu (judul kartu `PaneCard`, dibaca dari DOM), menggulir badan pane (bukan `scrollIntoView`, yang ikut menggeser dialog induk), bar menempel di atas, tampil bila ≥ 3 kartu. Dipasang di Models & keys, Access, Subagents. **Developer tidak**: berkasnya dikerjakan jalur B (L4.4a/L4.5); menyusul dengan menambah `"developer"` ke `LONG_PANES` di `routes/settings.tsx`.
- Kartu terlipat tidak dibuat (navigasi saja; lebih sempit).
- C0.4: hint "The first model is used; ..." tadinya diulang di tiap peran; kini satu kali di kaki kartu Roles. Baris "Risk: ..." per server MCP sudah tidak berulang sejak L3.6 (detail di sheet).
- C2.4: lencana "Read only" di Allowed folders memakai nada netral (bukan hijau); "Read and write" tetap kuning.
- Teks baru: hanya `aria-label` "On this pane" (tidak tampak); tombol memakai judul kartu yang ada. Dicatat di `keputusan-3c.md`.
- Tes: `pane-nav.test.tsx` (<3 kartu tersembunyi; daftar + gulir), `src/components/settings` 258 + `src/routes` 36 lulus; `design-tokens` + `motion` lulus; lint 0 galat.
- Electron nyata (`apps/desktop/test/l3-14-navigasi-pane-interaksi.mjs`): 20/20 lulus terang + gelap 1280 (nav tampil, klik tombol terakhir menggulir, Read only netral). Tangkapan: `light|dark-models|access|subagents.png`. Kartu terakhir yang pendek berhenti di dasar pane (batas gulir), bukan di puncak.
