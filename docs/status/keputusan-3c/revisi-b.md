# Keputusan 3c · revisi B (R4, R5, R6)

| Item | Keputusan yang diambil | Opsi lain | Tangkapan layar |
|---|---|---|---|
| R4 | Hitungan "Installed · N" dan "Waiting · N" di label tab (tab lain tanpa hitungan; hitungan 0 tidak ditulis). Installed = skill terpasang + tool aktif/tersedia (bawaan, MCP, buatan) + plugin terpasang; Waiting = antrean skill + tool agen + plugin + katalog. Memakai kunci query isi tab (tanpa permintaan baru). Nama aksesibel tab ikut berisi hitungan | Mengecualikan tool bawaan dari Installed; menulis "· 0" | `uji-14b-l/revisi-3c-b/rev3cb-{light,dark}-tab-hitungan.png` |
| R5 | Tautan "Manage MCP servers" (teks dari rencana) di sebelah "Create tool" di kartu Tools, membuka `/settings?section=access` (bagian MCP servers ada di pane Access) | Tombol alih tepi kartu | `…-tautan-mcp.png`, `…-access-mcp.png` |
| R6 | `ToolList` mendapat `disabled` per item: kotak centang `disabled` + `aria-describedby` ke alasan (alasan = `description` dari backend, `tool_registry.locked_reasons`), baris abu-abu, tidak ikut hitungan "N of M selected" dan "Select all". Tool terkunci dikelompokkan di grup "Not available to subagents" (teks yang sudah ada), terbuka bawaan, tanpa subgrup Read-only/Write. **Komponen bersama berubah** (ToolList) | Menampilkan terkunci di grup asal | `…-tool-terkunci.png` |
| R6 | Baris "Not available to subagents: …" di bawah daftar **dihapus** (duplikat dengan grup terkunci) | Mempertahankan keduanya | — |
