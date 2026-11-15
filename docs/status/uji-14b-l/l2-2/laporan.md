# Laporan 14b-L L2.2: ToolList

Komponen `ToolList` (acuan mockup `settings-lanjutan` #2, `.tl`). Belum dipasang ke pane (pemakaian = L3.5). Tanpa token baru di `styles.css`.

## Berkas
- `apps/ui/src/components/ui/tool-list.tsx` (+ `tool-list.test.tsx`, 9 tes)
- `apps/ui/src/lib/tool-descriptions.ts` (+ `tool-descriptions.test.ts`, 3 tes)

## Perilaku
- `ListToolbar` (L2.1): Search + menu "Show" (All / Selected / Not selected) + menu "Sort" (Source / Name); hitungan "x of y" hanya saat cari/filter aktif.
- Grup per sumber terlipat (grup pertama terbuka; saat cari/filter grup berisi hasil terbuka otomatis), subgrup "Read-only tools" / "Write tools", "Select all"/"Clear" per grup dan "Select all" per subgrup, kotak grup tiga keadaan (campuran).
- Nama mono ber-ellipsis (CSS `truncate`), dipotong di 120 karakter (`clipToolName`), tooltip nama penuh untuk nama > 28 karakter.
- Footer "N of M selected" (`role=status`) + "Clear all". Daftar `max-h-[60vh]` + gulir.
- Aksesibilitas: grup = `region` berlabel, tombol lipat `aria-expanded`, subgrup = `group` berlabel, tiap tool = checkbox bernama.

## Teks deskripsi baru (`tool-descriptions.ts`)
13 tool bawaan yang bisa dipilih subagen, teks disalin dari `tool_registry.BUILTIN_DESCRIPTIONS` (sudah disetujui, Inggris). Tool MCP: "MCP tool from {server}" / "MCP tool". Teks mockup (mis. "Read a text file from the workspace", nama `list_directory`) hanya ilustrasi; tidak dipakai.

## Belum/Tidak dicek
- Tool bawaan terkunci (26) dan tak ditawarkan (±22) belum diberi deskripsi: maknanya tidak diputuskan di brief; perlu keputusan teks sebelum L3.5 (Developer › Tools).
- Nama tanpa awalan server: tersedia lewat `label` per item, penyaringannya dikerjakan pemanggil (L3.5).
- Tooltip memakai ambang 28 karakter, bukan pengukuran piksel (ditandai `shortcut:`).
- Tinggi/ellipsis hanya diuji lewat kelas (jsdom tanpa layout); tanpa uji Electron, tanpa tangkapan layar terang/gelap.
- Lint: 1 warning `react-refresh/only-export-components` (ekspor `clipToolName`/`TOOL_NAME_LIMIT`), tanpa galat.
