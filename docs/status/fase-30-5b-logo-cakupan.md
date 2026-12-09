# Fase 30.5b: Cakupan logo penyedia

- Status: Langkah 1-3 selesai (kode, Vitest, Electron 157/157, screenshot); menunggu CI dan persetujuan screenshot pemilik.
- Daftar cakupan lengkap (sudah berlogo, belum berlogo, klasifikasi MASUK / DI LUAR PLAN / TIDAK PERLU): `docs/design/cakupan-logo-penyedia.md`.
- Diimplementasikan (MASUK, semua lewat `ProviderLogo` yang sudah ada, tanpa hex baru): heading grup model di Settings > Models (`providers-section.tsx`), kartu penyedia dan kunci bawaan Gemini/Groq/Anthropic di API keys (`keys-section.tsx`), judul dialog Import keys (`key-import-dialog.tsx`), ringkasan By model di Usage lewat prop `icon` `PaneRow` (`usage-section.tsx`), daftar preset Add provider (`provider-quick-add.tsx`).
- Hanya dicatat (DI LUAR PLAN): judul langkah "Connect {provider}", judul kartu "Get Ollama models", logo layanan pencarian/token agen.
- Tes: assertion logo ditambahkan di `keys-section.test.tsx`, `usage-section.test.tsx`, `provider-quick-add.test.tsx`; skrip Electron `apps/desktop/test/30-5b-logo-cakupan-interaksi.mjs` 77/77 (terang/gelap x 720/1280/1920); screenshot di `docs/design/screenshots/fase-30-5b-logo-cakupan/`.
- Catatan: `tsc --noEmit` gagal di `ui/context-menu.tsx` (modul `@radix-ui/react-context-menu` tidak terpasang di worktree), tidak terkait irisan ini.

## Perluasan pemilik 2026-12-09 (produk/layanan pihak ketiga) — status sesi

Langkah 1 selesai: `docs/design/cakupan-logo-penyedia.md` memuat tabel (d) C1–C22 dan B7–B9 dinaikkan menjadi MASUK. Sesi ini sudah dua kali compact, sehingga sesuai aturan proyek pekerjaan dihentikan di sini dan sisanya dipecah oleh main chat.

Sisa pekerjaan, urut:
1. Langkah 2: cari logo yang belum ada (GitHub, Google/Drive/Gmail, Telegram, WhatsApp, Tavily, Brave, Claude Code, Codex, Playwright, Edge/Chrome, MCP umum). Unduh ke folder kosong di `$env:TEMP`, hanya SVG, sanitasi, hapus folder sesudahnya; catat di `apps/ui/src/assets/logos/PROVENANCE.md`; tambah uji penjaga SVG aman.
2. Langkah 3: perluas pemetaan `ProviderLogo` (id produk + resolver nama MCP/plugin), tambah prop `icon` pada `PaneCard` (perubahan kit; tanyakan pemilik lewat `orca orchestration ask`), pasang di C1–C18 dan B7–B9, uji, skrip Electron + screenshot terang/gelap 720/1280/1920.
3. Catatan di `docs/design/rencana-fase-27-36.md` butir C1, deskripsi PR #909, CI hijau, worker_done.

## Langkah 2 selesai (sesi lanjutan)
Logo baru di `assets/logos/` (sanitasi + PROVENANCE + penjaga di `provider-logo-provenance.test.ts` + THIRD_PARTY_NOTICES): Orca 12 (chrome, edge, brave, gitlab, notion, playwright, slack, supabase, google, gmail, hermes.png, openclaw.png), simple-icons 4 (github, telegram, whatsapp, linear; mono), lobe-icons 1 (tavily). Claude Code=anthropic.svg, Codex=openai.svg, Drive=`google-drive-icon.tsx` (tanpa berkas baru). Tetap generik: id agen lain di developer-section, MCP/plugin tak dikenal. Berikutnya: Langkah 3 (pasang).

## Langkah 3 kode terpasang (belum screenshot/Electron)
`BrandLogo` + `BRAND_LOGOS` di `provider-logo.tsx` (alias claude-code, tavily_api_key, dll.; id tak dikenal = tanpa logo). `PaneCard` dapat prop `icon` (aditif). Terpasang: C1-C5 (access, connectors-card, plugins, catalog-tab), C6 git-row, C7/C8 badge Telegram/WhatsApp, C9, C10, C11, C13 (external-agents, developer-section; style-dashboard hanya kalimat = dilewati), C14/B9 keys, C16 Playwright (Edge/Chrome hanya di kalimat = dilewati), B7 judul Connect, B8 Get Ollama models. Vitest settings/inspector/knowledge lulus, tsc dan eslint bersih. Sisa: perluas `apps/desktop/test/30-5b-logo-cakupan-interaksi.mjs`, screenshot, rencana-fase-27-36 C1, deskripsi PR, CI.
