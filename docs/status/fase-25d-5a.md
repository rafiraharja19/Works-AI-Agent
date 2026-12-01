# Status: Fase 25d.5a Settings › Models & keys › Google (UI + backend)

- Status: selesai (PR #799 di-merge 2026-11-28)
- Diperbarui: 2026-11-28 07:51 WIB (worker Antigravity `orca_session_id:e4915c0d`, Gemini 4 Neon High — Works Backend & Works UI)
- Branch / worktree: `fase-25d-5a-google-settings-2` di `D:\Works-AI-Agent\fase-25d-5a-google-settings-2`
- Rujukan: [rencana-fase-25-34.md](../design/rencana-fase-25-34.md) (baris 25d.5a), [mockup-fase-25d.html](../design/mockup-fase-25d.html) (tab D8), [ARCHITECTURE.md](../ARCHITECTURE.md) (§10 ADR spike, keputusan D-1/D-2/D-3), [security-model.md](../security-model.md), [works-design.md](../design/works-design.md) (§13)

## Yang dikerjakan

### Backend (`services/agent/`)
- `google_oauth.py`: mempertahankan seluruh perilaku & simbol Gmail yang ada (`CLIENT_ID_SECRET`, `CLIENT_SECRET_SECRET`, `REFRESH_SECRET`, `SCOPES` Gmail, `begin_login`, `complete_login`, `access_token`, `disconnect`), dan menambahkan:
  - Pembantu klien OAuth Desktop app bersama (`save_client`, `remove_client`, `client_id_hint`).
  - Grant Google Drive terpisah sepenuhnya (`DRIVE_SCOPES = ("https://www.googleapis.com/auth/drive.file",)`, `DRIVE_REFRESH_SECRET = "drive_refresh_token"`, cache memori `_drive_access`, pendengar loopback PKCE S256 terpisah `_drive_pending`, penghitung generasi `_drive_generation`).
  - Konfigurasi Google Drive: `PICKER_API_KEY_SECRET = "google_picker_api_key"` terenkripsi Fernet di `secret_store`, `google_drive.app_id` dan `google_drive.save_folder` di `app_settings`, pembantu internal `picker_session_credentials()` (tidak diekspos endpoint status 25d.5a), dan `google_status()` tanpa nilai rahasia/token.
- `routers/google.py` + `main.py`: 8 endpoint desktop-only (`GET /api/google`, `PUT/DELETE /api/google/oauth-client`, `PUT/DELETE /api/google/drive`, `PUT /api/google/drive/folder`, `POST /api/google/drive/connect`, `POST /api/google/drive/disconnect`). Tidak ada yang masuk `remote_access.ALLOWED`.
- `routers/email.py`: alias lama `PUT/DELETE /api/email/oauth-client` didelegasikan ke `google_oauth.save_client` / `google_oauth.remove_client` sehingga Gmail dan Google Drive berbagi satu klien Desktop app dengan kontrak respons lama tetap utuh.
- `secret_patterns.py`: menambahkan `DRIVE_REFRESH_TOKEN`, `GOOGLE_PICKER_API_KEY`, dan awalan `DRIVE_`, `GOOGLE_DRIVE_`, `GOOGLE_PICKER_` ke daftar larangan pemetaan `env_refs` MCP/skill (menjaga `GOOGLE_OAUTH_CLIENT_*` tetap dapat dipakai server `workspace-mcp` terpisah).
- `test_route_inventory.py`: memperbarui daftar rute dan `EXPECTED_CONTRACT_SHA256` untuk 8 endpoint `/api/google*`.
- `test_google_settings.py`: uji simpan terenkripsi di `secret_store`, alias `/api/email/oauth-client`, Gmail tetap berjalan dengan klien bersama, isolasi scope/token `drive.file` vs Gmail, penolakan kunci tanpa memantulkan rahasia, privasi log/respons/audit/DB, larangan `secret_patterns`, dan penolakan `remote_access`.

### Frontend UI (`apps/ui/`)
- Segmen keempat `google` pada `Models & keys` (`?section=models&seg=google`) di `routes/settings.tsx` dan `components/settings/providers-section.tsx`, ikut `Search settings` (`lib/settings-index.ts`).
- `components/settings/google-section.tsx`: implementasi semua kartu dan keadaan D8 (`Google sign-in`, `Google Drive`, `Checklist` 3 langkah) mencakup keadaan kosong (callout `Save the Google sign-in client first.`), klien ada dari Gmail tetapi kunci Drive belum, kunci ditolak (border `border-destructive`, pesan galat inline di field, tanda `!` di Checklist), siap belum masuk (`Ready`, `Connect now`, `Replace`, `Edit`, `Change…`, `Remove Drive keys`), dan terhubung (`Connected`, `Sign out`, `Used by: Gmail · Google Drive`).
- `components/settings/email-card.tsx`: form input klien OAuth di `Remote › Email` diganti tautan ke `Models & keys › Google` (`?section=models&seg=google`); sambungan Gmail, sakelar kanal, pairing, dan daftar pengirim tetap utuh.
- `components/settings/keys-section.tsx`: menyembunyikan rahasia internal Google/Gmail/Drive (`gmail_oauth_client_*`, `gmail_refresh_token`, `drive_refresh_token`, `google_picker_api_key`) agar tidak duplikat di tab API keys.
- `lib/describe-error.ts`: menambahkan `client_missing`.
- Tes Vitest: `google-section.test.tsx` (baru), `models-keys-pane.test.tsx`, `email-card.test.tsx`, `keys-section.test.tsx`, `settings-index.test.ts`, `settings-panes.test.tsx`.

### Dokumentasi & Bukti
- [docs/security-model.md](../security-model.md): tempat kunci, enkripsi Fernet + Windows Credential Manager, pemisahan grant Gmail vs Drive, batas renderer/Picker/remote/MCP, dan redaksi log/audit/galat.
- Uji Electron: `apps/desktop/test/25d-5a-google-settings-interaksi.mjs` dan 14 tangkapan layar + `report.json` di `docs/status/komparasi/bukti/fase-25d-5a/` (semua 16 pemeriksaan lulus di 3 tema `light`, `dark`, `tasku-light`, lebar `1280x800`, `720x800`, `720x600`, tanpa scroll horizontal dan tanpa rahasia di `localStorage`).

## Checklist `works-design.md` §13
1. Hanya satu primary di permukaan ini? **Ya** (0 primary di `google-section.tsx`; `Add provider` tetap satu-satunya primary di `Models & keys`, diverifikasi `primary-buttons.test.ts`).
2. Baris ≤ 2 tombol? **Ya** (tiap baris di `google-section.tsx` dan `email-card.tsx` memiliki ≤ 2 tombol).
3. Semua warna dari token §2, tidak ada hex lepas? **Ya** (`design-tokens.test.ts` lulus; nol hex lepas).
4. Ukuran huruf hanya dari skala §3? **Ya** (`text-callout`, `text-footnote`).
5. Radius dan garis dari §4? **Ya** (`PaneCard`, `border-hairline`, `rounded-control`, `border border-destructive` saat galat field).
6. Bayangan hanya pada benda melayang? **Ya**.
7. Keadaan kosong, memuat, gagal, nonaktif ada? **Ya** (`PaneQuery`, semua 5 keadaan D8 termasuk galat field & tombol nonaktif).
8. Gelap dan 720 px benar? **Ya** (diverifikasi di Electron `dark`, `light`, `tasku-light` dan `720x800`, `720x600`).
9. Keyboard dan pembaca layar menjangkau semuanya? **Ya** (`label htmlFor`, `aria-invalid`, `aria-describedby`, `role="alert"`, `role="status"`, `sr-only` pada checklist).
10. Teks mengikuti §10? **Ya** (bahasa Inggris sentence case, judul konfirmasi destruktif berbentuk pertanyaan dengan tombol kata kerja).
11. Komponen bersama dipakai (bukan `<button>` mentah)? **Ya** (`Button size="sm"`, `PaneCard`, `Row`, `FormRow`, `Badge`, `PaneNote`, `PaneBlock`, diverifikasi `size-buttons.test.ts`).

## Langkah berikutnya
- Merge `origin/main` bila ada pembaruan sebelum push/CI akhir, buka PR, dan pantau `ci-ok` hingga hijau.
