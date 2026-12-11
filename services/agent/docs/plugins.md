# Plugin sebagai paket (Fase 11)

Plugin = **manifest + skill + konfigurasi server MCP**, dipasang dari folder, zip, atau git (`https://`) dengan persetujuan pengguna. Tidak ada
Plugin SDK, tidak ada marketplace, dan tidak ada pembaruan otomatis.

## Format yang dikenali
Subset format plugin Claude Code (dari dokumentasi publik; belum diverifikasi ulang terhadap versi terbaru, jadi hanya bagian di bawah yang dipakai):

| Berkas | Dipakai |
|---|---|
| `.claude-plugin/plugin.json` | `name` (huruf kecil/angka/`-`, maks 32 karakter; id server "<plugin>-<server>" tetap maks 32), `version`, `description`, `license`, `mcpServers` inline |
| `skills/<nama>/SKILL.md` | tiap skill divalidasi `skill_format` (format agentskills.io) dan dipasang lewat `skills_store` |
| `.mcp.json` | `{"mcpServers": {id: {command, args, env, cwd} \| {type: "http", url}}}` |

**Tidak diimpor** (tampil sebagai "not imported" pada kartu persetujuan): `commands/`, `agents/`, `hooks/`, output style, LSP, dan semua yang lain.
`hooks` menjalankan perintah shell tanpa persetujuan per tindakan, jadi tidak pernah dijalankan. Server `sse` dan OAuth jarak jauh dilewati dengan peringatan.

## Alur
1. `POST /api/plugins/install {source, location, subdir?}` memvalidasi paket dan menaruhnya di antrean (`plugin_proposals`); isinya di `<data>/plugins/.staging/<nama>/`. **Belum ada yang aktif.**
2. Kartu persetujuan (Settings > Plugins) menampilkan semua komponen: skill, **perintah server MCP apa adanya** (command, args, variabel lingkungan), yang tidak diimpor, peringatan, dan lisensi.
3. `POST /api/plugins/{nama}/approve`: paket disalin ke `<data>/plugins/<nama>/`, skill dipasang (`skills_store.stage` + `approve`, asal `plugin:<nama>@<versi>`), server MCP didaftarkan `approved` dengan `trust=ask` lalu disambungkan.
4. `DELETE /api/plugins/{nama}` melepas plugin beserta skill dan server miliknya. Pembaruan lewat antrean yang sama; versi lama tetap aktif sampai disetujui.

## Aturan keamanan
* Tidak ada yang aktif sebelum `approve`; isi staging yang berubah sejak diajukan ditolak (hash).
* **Kode plugin tidak pernah di-import atau dijalankan di proses agent.** Satu-satunya jalan kode plugin berjalan adalah server MCP stdio, yang dijalankan `mcp_manager` sebagai proses terpisah dengan environment minimal. `plugin_store.py` tidak memakai `exec`/`eval`/`import_module`/`subprocess` (diuji).
* `${CLAUDE_PLUGIN_ROOT}` pada command/args/cwd diganti folder terpasang. Nilai `env` literal **tidak disimpan** (hanya `${VAR}` -> referensi `env:VAR`); sisanya diabaikan dengan peringatan.
* Skill atau server milik plugin tidak boleh menimpa yang bukan miliknya; konflik membatalkan pemasangan tanpa sisa file.
* Skill dan plugin tidak menambah izin; tool server MCP tetap lewat persetujuan (`trust=ask`). Zip: penjagaan zip-slip, symlink, jumlah/ukuran (dipakai bersama skill). Git: hanya `https://`, tanpa hook.
* Rute `/api/plugins*` tidak ada di daftar putih akses jarak jauh, dan agent tidak punya tool untuk memasang plugin.

## Plugin bawaan repo
`plugins/playwright` (Fase 12, D10): alat browser lewat server MCP resmi Playwright (`@playwright/mcp`, versi dikunci, Edge headless, profil terisolasi) plus skill `browser-use` berisi aturan pakai. Dipasang dari Settings > Plugins > folder; perintah `npx.cmd` terlihat apa adanya di kartu persetujuan dan setiap panggilan tool tetap `trust=ask`. Uji nyata: `scripts/manual/live_plugin_playwright.py` (lulus 7/7 pada 2026-10-22).

`plugins/deep-research` (Fase 32.6, M-45): hanya satu skill `deep-research`, tulisan sendiri (Apache-2.0), tanpa hook dan tanpa server MCP. Memecah pertanyaan, memakai `web_search`/`web_extract` dengan batas 6 + 8 panggilan, memakai `delegate` bila ada, dan menjawab dengan sumber per temuan serta bagian "Not answered yet". Dipasang dari Settings > Plugins > folder. Uji: `test_deep_research_plugin.py` (gerbang `catalog_verify`); kasus pemilik C20-01 di `docs/uji-kapabilitas.md`.

## Dari katalog terkurasi (19.2)
Item `plugin` di `catalog/curated.json` dipasang lewat `POST /api/catalog/recommended/{id}/install`: SHA yang dipin diambil, `plugin_store.inspect_plugin` harus menghasilkan hash yang sama dengan manifes, lalu paket masuk antrean usulan (`plugin_store.stage`). Persetujuannya satu-satunya di Plugins & skills (`POST /api/plugins/{name}/approve`); `POST /api/catalog/{id}/approve` untuk baris plugin ditolak (409). Baris Catalog mengikuti keputusan itu (`approved` atau `rejected`).

## Lisensi
Plugin membawa lisensinya sendiri (`license` di manifest ditampilkan saat persetujuan). Works tidak menyalin kode plugin ke repo ini; format yang dibaca adalah antarmuka yang didokumentasikan publik.
