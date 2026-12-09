# Fase 30.9d — UI perbaikan audit Fase 30

Branch `fase-30-9d-ui-audit`. Keputusan pemilik (item 94): Side Chat ikut upload-limits; ChatCalc dark tetap hijau; logo Edge/Chrome/Claude Code/Codex dipasang; tile 32 px dan X 20 px diterima sebagai pengecualian target sentuh (tidak diubah). R7 (ukuran arbitrer) hanya dicatat.

- [x] S4 Side Chat: `gateAttachFiles` di `upload-limits.ts` (+ tes), MAX_FILES lokal dihapus
- [x] R2 tile: `alt=""` (nama dari span)
- [ ] S4 tes gerbang total composer/chat-store
- [x] R4 toggle ChatCalc "Variables", R6 aria-valuetext+controls, R5 tes kontras
- [x] R9 penjaga SVG diperluas, id unik, hash di PROVENANCE + tes
- [x] Logo inline: style-dashboard (Claude Code/Codex) + browser-section (Edge/Chrome); aset sudah ada, cakupan C13/C16 diperbarui
- [ ] Electron + screenshot, PR
