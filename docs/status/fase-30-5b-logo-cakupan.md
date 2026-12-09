# Fase 30.5b: Cakupan logo penyedia

- Status: PR terbuka, menunggu persetujuan screenshot pemilik.
- Daftar cakupan lengkap (sudah berlogo, belum berlogo, klasifikasi MASUK / DI LUAR PLAN / TIDAK PERLU): `docs/design/cakupan-logo-penyedia.md`.
- Diimplementasikan (MASUK, semua lewat `ProviderLogo` yang sudah ada, tanpa hex baru): heading grup model di Settings > Models (`providers-section.tsx`), kartu penyedia dan kunci bawaan Gemini/Groq/Anthropic di API keys (`keys-section.tsx`), judul dialog Import keys (`key-import-dialog.tsx`), ringkasan By model di Usage lewat prop `icon` `PaneRow` (`usage-section.tsx`), daftar preset Add provider (`provider-quick-add.tsx`).
- Hanya dicatat (DI LUAR PLAN): judul langkah "Connect {provider}", judul kartu "Get Ollama models", logo layanan pencarian/token agen.
- Tes: assertion logo ditambahkan di `keys-section.test.tsx`, `usage-section.test.tsx`, `provider-quick-add.test.tsx`; skrip Electron `apps/desktop/test/30-5b-logo-cakupan-interaksi.mjs` 77/77 (terang/gelap x 720/1280/1920); screenshot di `docs/design/screenshots/fase-30-5b-logo-cakupan/`.
- Catatan: `tsc --noEmit` gagal di `ui/context-menu.tsx` (modul `@radix-ui/react-context-menu` tidak terpasang di worktree), tidak terkait irisan ini.
