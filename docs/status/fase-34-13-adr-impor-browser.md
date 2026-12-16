# Fase 34.13 ⏸ — Draf ADR impor data browser (revisi E-5) — status

Status: **ADR diputuskan pemilik 2026-12-16.** Hanya dokumen; E-5 di `ARCHITECTURE.md` §15.1.B sudah direvisi. Irisan U-1..U-6 hanya USULAN. PR tidak boleh di-merge tanpa persetujuan pemilik.

## Hasil
- ADR: [design/adr-impor-data-browser.md](../design/adr-impor-data-browser.md): opsi A–E, keputusan per kategori, model ancaman, referensi Orca, rekomendasi, dampak rencana, 5 pertanyaan terbuka.
- Status "draf ADR menunggu keputusan pemilik" ditambahkan di `docs/PLAN.md` dan `docs/design/rencana-fase-25-34.md`.

## Sumber Orca (`stablyai/orca` @ `154d728b`, lisensi MIT; clone sementara sudah dihapus)
Dibaca di `src/`: `main/windows-dpapi/chromium-local-state-key.ts:4,17,26-31`; `main/windows-dpapi/current-user-unprotect.ts:1`; `main/browser/cookies/sources/browser-cookie-key.ts:140-158`; `.../browser-cookie-decryption.ts:69,126,168`; `main/browser/cookies/chromium/scan-source-rows.ts:63`; `.../chromium-cookie-snapshot.ts:4,23,70`; `main/browser/cookies/sources/browser-cookie-firefox-import.ts:102-116`; `main/browser/cookies/sources/browser-cookie-detection.ts:161`; `main/browser/cookies/browser-cookie-import-write.ts:47,255`; `main/browser-passwords/browser-password-chromium-import.ts:21,130-141`; `main/browser-passwords/browser-password-vault-file.ts:100`; `renderer/src/components/browser-pane/import/BrowserDataImportDialog.tsx:355`.

## Sengaja tidak dilakukan
Tidak menjalankan kode Orca; tidak membaca kode macOS/Linux, CLI, atau database uji; tidak membuka profil, cookie, kata sandi, atau data browser nyata di komputer ini; tidak mengubah kode produk atau E-5.
