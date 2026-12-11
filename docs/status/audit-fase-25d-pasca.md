# Audit Pasca-Perbaikan Fase 25d (#805 sampai #814) — Siap Build Ulang 1.12.3
- Status: selesai (ditutup batch hygiene 2026-12-06)

- Tanggal: 2026-12-01
- Pelaksana: worker Orca (Works Auditor, Antigravity)
- Branch: `fase-25d-audit-pasca` (dari `main` @ `5999febd`)
- Cakupan: seluruh perubahan sejak audit 25d.7 (#804, commit `465baaef`) hingga `origin/main` (`5999febd`): PR #805–#814 (CI keamanan, R-5 dokumen status, R-2/R-3 skrip uji Electron, R-4 token warna, S-1 SaveMenu, `fix-picker-drive-modal` + R-1 CSP Picker, `fix-provider-key-ditolak` + perbaikan Finish Setup `Add models`).
- Dasar: perintah pemilik 2026-12-01 (item 48: uji live lulus *"Semua berfungsi"*, lanjut audit pasca-perbaikan lalu build ulang `1.12.3`).
- **Kesimpulan:** **bersih, siap build ulang 1.12.3.** Tidak ada temuan blokir; empat rekomendasi (dokumen & satu edge case non-blokir) serta dua catatan dicatat di bawah.

## Temuan

### Blokir
Tidak ada.

### Rekomendasi
1. **REC-1 — Catatan rilis `1.12.3` belum diselaraskan pasca-#805–#814.**
   - Bukti: `docs/releases/1.12.3.md:3`, `docs/releases/1.12.3.md:14`, `docs/releases/1.12.3.md:22`, `docs/releases/1.12.3.md:28`.
   - Rincian: dokumen rilis masih menyebut Google Picker berjalan di jendela modal 25d.5b di dalam Works dan menyebut uji live Picker/Save to Drive belum dilakukan, serta belum mencantumkan kembalinya Picker ke browser sistem (ADR §10 D-1 b1), penyempitan CSP R-1, perbaikan pemetaan galat Gemini & Finish Setup `Add models`, maupun konfirmasi uji live pemilik 2026-12-01.
   - Saran: perbarui `docs/releases/1.12.3.md` pada PR build ulang `1.12.3` sebelum menerbitkan GitHub Release.
2. **REC-2 — Baris duplikat Fase `25d` di `docs/PLAN.md`.**
   - Bukti: `docs/PLAN.md:61-62`.
   - Rincian: terdapat dua baris tabel untuk Fase `25d` akibat penggabungan konflik antara `fix-provider-key-ditolak` (baris 61) dan `fix-picker-drive-modal` (baris 62).
   - Saran: gabungkan kedua baris menjadi satu baris Fase `25d` yang utuh tanpa menghilangkan tautan status mana pun pada pembaruan dokumen rilis.
3. **REC-3 — Edge case `quick_add` preset `gemini` bila `api_key_ref` sebelumnya non-default.**
   - Bukti: `services/agent/provider_admin.py:555-559`.
   - Rincian: saat `is_builtin_preset` dan baris `gemini` sudah ada dengan `api_key_ref` selain `env:GEMINI_API_KEY` (mis. diubah manual ke `secret:gemini_k_custom`), `quick_add` menyimpan `api_key` ke `secret_store.put("gemini_api_key", api_key)`, tetapi `effective_ref = existing.get("api_key_ref") or ref` mempertahankan ref lama sehingga kunci baru tidak dipakai oleh provider `gemini`. Pada konfigurasi bawaan (`env:GEMINI_API_KEY` dari migrasi `0002_providers.sql`), jalur bekerja benar.
   - Saran: bila `api_key is not None` pada `is_builtin_preset`, setel `api_key_ref = ref` (`env:GEMINI_API_KEY`) atau tulis ke nama rahasia yang sedang aktif.
4. **REC-4 — Status berkas `docs/status/*` dan angka uji lama di `works-design.md`.**
   - Bukti: `docs/status/fix-picker-drive-modal.md:3`, `docs/status/fix-provider-key-ditolak.md:3`, `docs/design/works-design.md:567`.
   - Rincian: kedua berkas status masih bertanda `"siap PR (menunggu CI)"` padahal sudah di-merge ke `main`; baris `fix-picker-drive-modal` di `docs/design/works-design.md:567` masih menyebut `"95/95 desktop"` dan `"19/19 Electron modal"` padahal unit desktop kini `91/91` dan skrip `25d-5b-picker-modal.mjs` telah dihapus bersih.
   - Saran: rapikan status berkas ke `"selesai (merge ke main)"` dan selaraskan ringkasan angka saat PR rilis `1.12.3`.

### Catatan
1. **CAT-1 — Nomor rilis Fase 25b (`1.12.4`).**
   - Bukti: `docs/PLAN.md:63`, `docs/design/rencana-fase-25d.md:13`, `apps/desktop/package.json:4`.
   - Rincian: KD-3 (2026-11-27) sudah memetakan Fase `25d` ke `1.12.3` dan menggeser Fase `25b` ke `1.12.4`. Selama build ulang ini tetap memakai `1.12.3` (`apps/desktop/package.json:4`), nomor `1.12.4` untuk `25b` tetap selaras. Bila pemilik memutuskan build ulang naik patch (mis. karena artefak `1.12.3` sebelumnya sudah tersebar), nomor rilis `25b` (`1.12.4` → `1.12.5`) memerlukan keputusan pemilik.
2. **CAT-2 — Cakupan `shell.openExternal` pada jendela utama dan side chat.**
   - Bukti: `apps/desktop/src/drive-picker.mjs:6`, `apps/desktop/src/drive-picker.mjs:12`, `apps/desktop/src/main.mjs:155-158`, `apps/desktop/src/main.mjs:246-249`.
   - Rincian: `setWindowOpenHandler` hanya meneruskan `http://127.0.0.1:<port>/picker?n=<nonce>` (satu-satunya URL `http://` yang diizinkan) serta tautan `https://` luar ke browser sistem lalu selalu mengembalikan `{ action: "deny" }`; skema lain (`file://`, `javascript:`, `http://` non-picker) ditolak. Kode jendela modal 25d.5b yang sebelumnya memuat iframe Google di dalam Electron telah dihapus bersih.

## Ringkasan Audit Baca-Kode

### 1. Keamanan
| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| CSP halaman Picker dipersempit (R-1) | Lulus | `services/agent/drive_picker.py:251-257` — wildcard `https://*.google.com` dihapus; host eksplisit `https://apis.google.com`, `https://docs.google.com`, `https://*.gstatic.com`, `https://*.googleapis.com`; `default-src 'none'`, `base-uri 'none'`, `form-action 'none'` |
| `shell.openExternal` & batas jendela Electron | Lulus | `apps/desktop/src/drive-picker.mjs:6,12`, `apps/desktop/src/main.mjs:155-158,246-249` — hanya `isDrivePickerUrl` (`127.0.0.1:<port>/picker?n=...`) dan `https://`; selalu `{ action: "deny" }` |
| Token OAuth tidak masuk log, berkas, atau URL tersimpan | Lulus | `services/agent/drive_picker.py:78,143-144,213-230` — URL hanya memuat nonce (`?n=`); `log_message` dibisukan; `Referrer-Policy: strict-origin`; `Cache-Control: no-store`; handoff token via `POST /session` sekali pakai dengan `X-Picker-Nonce` (`compare_digest`) + cek `Host` & `Origin` |
| Kunci API tidak bocor di log atau pesan galat | Lulus | `services/agent/providers/errors.py:13,57-92` (`upstream_diagnostic` hanya mengekstrak `http=<int>` dan token `[A-Z][A-Z0-9_]{1,48}` tanpa teks bebas/header/kunci); dipakai di `chat_pipeline/stream_response.py`, `chat_pipeline/resume_response.py`, `run_manager.py:222-223`; `user_reason` (`errors.py:126-148`) hanya mengembalikan string baku |
| IPC dan preload tidak melebar | Lulus | `git diff --name-only 465baaef..origin/main -- apps/desktop/src/` hanya menyentuh `drive-picker.mjs` dan `main.mjs`; `preload.cjs` dan handler IPC tidak berubah |

### 2. Kebenaran
| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| Pemetaan galat Gemini 401/403/404/429/5xx & 400 | Lulus | `services/agent/providers/errors.py:95-105,126-180`; UI `apps/ui/src/lib/describe-error.ts:7-15`, `apps/ui/src/lib/chat/answer-retry.ts:7-28` — `401` dan `403`/`400` khusus kunci → `provider_rejected`; `403` izin/layanan/wilayah & `400` wilayah → `provider_permission_denied`; `404` → `model_not_found`; `400` non-kunci → `provider_bad_request`; `429` → `rate_limited`; `5xx` → `provider_unavailable` |
| Pengembalian `Try again` pasca-perbaikan kunci | Lulus | `services/agent/key_pool.py:98-107` (`on_secret_changed` membersihkan `disabled` dan cooldown untuk `secret:<name>` dan `env:<NAME>`); `services/agent/provider_router.py:689-694` (provider `gemini` non-default ref atau custom `base_url` memakai `_gemini_client_for`); `services/agent/secret_store.py:252-255` (`.strip()` nilai env) |
| Penerimaan berkas Picker snake_case/camelCase & origin | Lulus | `apps/ui/src/lib/files/google/picker.ts:20-28,75-80` (`file.mime_type ?? file.mimeType ?? ""`, `file.size ?? file.sizeBytes ?? undefined`); `services/agent/drive_picker.py:291,308-311` (`.setOrigin(location.origin)`, guard `typeof gapi === 'undefined'`) |
| Penghapusan modal 25d.5b tanpa kode mati/referensi | Lulus | `apps/desktop/test/25d-5b-picker-modal.mjs` terhapus; `rg` untuk `createDrivePickerWindows`, `isPickerNavigationAllowed`, `pickerSessionOf`, `works-drive-picker`, `25d-5b-picker-modal` di `apps/`, `services/`, `scripts/` menghasilkan **0 kecocokan** |
| Finish Setup `Add models` (preset `gemini`) | Lulus (lihat REC-3) | `services/agent/provider_admin.py:530-563` (izinkan `preset_id == "gemini"` tanpa menimpa model provider lain; tolak `preset_id=None, provider_id="gemini"`); `apps/ui/src/components/settings/provider-quick-add.tsx:360,376-382` (`role="alert"` di atas `<footer>`, label `"Adding…"`) |

### 3. Konsistensi UI (works-design §13)
| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| Token CSS, tanpa hex mentah di luar pengecualian | Lulus | `apps/ui/src/styles.css:263-268,334-339,405-410` (6 token `--code-*` ada di ketiga tema: dark, light, tasku-light); `chat-code-block.tsx:105-121` dan `chat-office-preview.tsx:22-28` dicabut dari `COLOR_LITERAL_FILES` (`eslint.config.js`); `rg` hex mentah di 7 berkas UI berubah = **0 kecocokan** |
| SaveMenu seragam (S-1) | Lulus | `apps/ui/src/components/files/save-menu.tsx`, `chat-artifact-image.tsx:24-36,53-86` (decode `data:` URL tahan CSP), `chat-export-dialog.tsx:86-112`, `inspector/files-card.tsx:126-135`, `lib/files/use-save-file.ts:22-45` |
| i18n Inggris, sentence case | Lulus | Seluruh string baru di `describe-error.ts`, `answer-retry.ts`, `picker.ts`, `drive_picker.py`, `provider-quick-add.tsx`, dan `save-menu.tsx` memakai Bahasa Inggris sentence case |

### 4. Ketepatan Dokumen
- `docs/security-model.md` dan `docs/design/rencana-fase-25d.md` sudah mencerminkan kembalinya Picker ke browser sistem (ADR §10 D-1 b1) dan penyempitan CSP R-1.
- Ketidakselarasan non-blokir dicatat pada **REC-1** (`docs/releases/1.12.3.md`), **REC-2** (`docs/PLAN.md:61-62`), **REC-4** (`docs/status/*`, `docs/design/works-design.md:567`), dan **CAT-1** (nomor rilis 25b `1.12.4`).

## Pengujian yang Dijalankan di `main` (`5999febd`)

- **Backend** (`run_offline_tests.py -k` & `unittest` terisolasi dengan `WORKS_DATA_DIR=<worktree>\.tmp-works-data`, `NO_PROXY=127.0.0.1,localhost`): **173/173 lulus, 0 gagal, 0 koneksi non-loopback diblokir** (`test_google_drive_25d5` 19, `test_google_settings` 5, `test_remote_access` 29, `test_provider_key_errors` 6, `test_answer_error_code` 3, `test_key_pool` 39, `test_secret_store` 21, `test_provider_failure_reasons` 3, `test_legacy_fallback` 13, `test_settings_api` 28, `test_docs_sync` 4, `test_route_inventory` 3).
- **Desktop** (`npm test -w @works/desktop`): **91/91 lulus** (termasuk `drive-picker.test.mjs`).
- **UI**:
  - `npm run typecheck -w @works/ui`: **lulus (0 galat)**.
  - `npm run lint -w @works/ui`: **lulus (0 galat, 57 peringatan lama `react-refresh`)**.
  - Vitest terfokus (`--maxWorkers=2`: `src/lib/files/google`, `answer-retry.test.ts`, `provider-quick-add.test.tsx`, `session-cards-5e.test.tsx`, `chat-export-dialog.test.tsx`, `chat-media-blocks.test.tsx`, `chat-stream-status.test.tsx`, `conversation-menu.test.tsx`, `design-tokens.test.ts`): **lulus (exit 0)**.
  - `node apps/ui/scripts/test-file-sources.mjs`: **OK**.
