# Fase 31.4b — Settings > Desktop, kartu Dependencies (UI)

Cabang: `fase-31-4b-settings-desktop-ui`. Sumber desain: `docs/design/mockup-settings-desktop-deps.html` (disetujui) dan keputusan DIPILIH di `fase-31-4a-settings-desktop.md`.

## Selesai
- Kode: `apps/ui/src/components/settings/dependencies-card.tsx` (agen luar: Claude Code, Codex, Ollama, LM Studio; Aturan Prompt: Ponytail, Caveman), klien API di `settings-api.ts`, logo lewat `BrandLogo`.
- Tanpa dialog konfirmasi; UI mengirim `confirm:true`; hasil inline, galat dengan Retry; progres indeterminate (reduced motion statis, waktu berjalan, tombol lain nonaktif).
- Update langsung hanya claude; Codex = Copy command; Ollama/LM Studio = buka `download_url` (https saja, `window.open` noopener); LM Studio `check_unavailable` ditampilkan jujur.
- Diff penuh dirender sebagai teks; Apply nonaktif sampai diff digulir habis; 409 `preview_changed` minta pratinjau ulang; `diff_too_large` memblokir Apply; Reset ke bawaan langsung (dengan progres).
- Perbaikan: `dependencies-card` ditambahkan ke `SOURCE_PANE` (settings-index); kelas fokus terlarang dibuang.
- Uji: typecheck, eslint (0 galat), Vitest penuh (dua kegagalan di atas sudah diperbaiki), Electron `apps/desktop/test/31-4b-settings-desktop-deps-interaksi.mjs` 188/188 (terang+gelap × 720/1280/1920 + reduced-motion, konsol 0 galat).
- Screenshot: `docs/design/screenshots/fase-31-4b-settings-desktop/` (daftar agen, update berjalan/sukses/gagal, Update all, copy, pratinjau belum/sudah dibaca, preview_changed, applying/applied, truncated, reset, check failed).

## Tersisa
- Persetujuan screenshot pemilik sebelum merge (kontrak ui-design). Jangan merge sebelum itu.
