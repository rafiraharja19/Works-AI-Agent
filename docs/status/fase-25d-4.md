# Status: Fase 25d.4 Spike masuk Google untuk Drive di Electron

- Status: selesai (PR #795 di-merge 2026-11-28; keputusan D-1..D-3 sudah dipilih pemilik)
- Diperbarui: 2026-11-28 07:05 WIB (worker Antigravity `orca_session_id:965b085c`, Gemini 4 Neon High — Works Debugger)
- Branch / worktree: `fase-25d-4-spike-google` di `D:\Works-AI-Agent\fase-25d-4-spike-google`
- Langkah terakhir selesai: audit kode lama (`39a0ba67^`) dan arsitektur Electron/backend Works, uji empiris spike di Electron 44.9.2 / Chromium 152 (A1, A2a, A2b, A3a, A3b), uji isolasi `google_oauth.py` (36/36 lulus), penulisan ADR §10 di `docs/ARCHITECTURE.md` dan bukti di `docs/status/komparasi/bukti/fase-25d-4/`
- Langkah berikutnya: pemilik memilih D-1, D-2, D-3 di `docs/ARCHITECTURE.md` §10.5 dan merge PR dokumen; setelah itu baru mulai irisan 25d.5
- Menunggu: keputusan pemilik (D-1 jalur auth & pemilih berkas, D-2 tempat panggilan Drive REST, D-3 penyimpanan kunci) dan merge PR dokumen
- Rencana disetujui: [docs/design/rencana-fase-25d.md](../design/rencana-fase-25d.md) (baris 25d.4–25d.6)
- Bahan: [docs/ARCHITECTURE.md](../ARCHITECTURE.md) (§10), [electron-spike-report.json](komparasi/bukti/fase-25d-4/electron-spike-report.json), tangkapan layar di `docs/status/komparasi/bukti/fase-25d-4/`
- Aturan khusus alur: hanya dokumen keputusan dan bukti yang di-PR-kan; kode spike tidak di-commit; tidak menyentuh `apps/ui/src/lib/files/**`; tidak menggunakan atau menyimpan rahasia pemilik

## Ringkasan langkah yang dicoba

1. **Audit kode lama (`39a0ba67^`) dan kode Works saat ini**
   - Membaca seluruh berkas lama yang dihapus pada 2026-10-21 via `git show 39a0ba67^:apps/ui/src/lib/files/{google/*,sources/drive.ts,sinks/drive.ts}`: memakai GIS token client (`https://accounts.google.com/gsi/client`), Google Picker (`https://apis.google.com/js/api.js`), 4 variabel build `VITE_GOOGLE_*`, token di memori modul, scope `drive.file`, dan preferensi folder `works.drive.folder` di `localStorage`.
   - Membaca arsitektur Electron Works (`apps/desktop/src/main.mjs`, `csp.mjs`, `static-files.mjs`, `permissions.mjs`, `preload.cjs`): UI disajikan pada custom privileged scheme `app://works`, CSP ketat (`script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self' <backend> https://cdn.jsdelivr.net/pyodide/`, `frame-src 'self' blob: data: about:`), `Referrer-Policy: no-referrer`, dan `setWindowOpenHandler` selalu `{ action: "deny" }` sambil mengalihkan URL `https://` ke browser sistem (`shell.openExternal`).
   - Membaca OAuth Google backend (`services/agent/google_oauth.py`, `routers/email.py`, `secret_store.py`, `remote_access.py`, `apps/ui/src/components/settings/email-card.tsx`): klien OAuth Desktop app milik pemilik disimpan terenkripsi Fernet (master key Windows Credential Manager), PKCE S256, pendengar loopback `127.0.0.1:<port>/callback`, refresh token hanya di `secret_store`, access token hanya di memori, dan rute tidak masuk `remote_access.ALLOWED`.

2. **Uji empiris di Electron 44.9.2 (Chromium 152.0.7977.167, Node 24.22.0)**
   - Dijalankan dengan skrip spike sementara di luar repo (tidak di-commit), `WORKS_DATA_DIR` terisolasi, `NO_PROXY=127.0.0.1,localhost`, tanpa kredensial rahasia pemilik (memakai ID/kunci/token sintetis). Seluruh proses Electron spike ditutup bersih sesudah uji.
   - **A1 — `app://works` + CSP Works aktual (`buildCsp()`):**
     - `https://accounts.google.com/gsi/client` → **diblokir** (`script-src 'self' 'wasm-unsafe-eval'`).
     - `https://apis.google.com/js/api.js` → **diblokir** (`script-src 'self' 'wasm-unsafe-eval'`).
     - `fetch("https://www.googleapis.com/drive/v3/about?fields=user")` → **diblokir** (`connect-src 'self' http://127.0.0.1:18999 https://cdn.jsdelivr.net/pyodide/`).
     - `Referrer-Policy: no-referrer` mencegah pengiriman header `Referer`.
   - **A2a — `app://works` + CSP dilonggarkan sementara + `setWindowOpenHandler` Works (`action: "deny"`):**
     - GIS membangun URL popup `https://accounts.google.com/o/oauth2/v2/auth?...&origin=app://works&ss_domain=app://works&redirect_uri=gis_transform&display=popup&response_type=token&response_mode=form_post`.
     - Penolakan popup langsung memicu `error_callback({ type: "popup_failed_to_open", message: "Failed to open popup window" })`. Mengalihkan URL GIS ke browser sistem tidak dapat mengembalikan token karena GIS bergantung pada `window.opener`/`postMessage`.
   - **A2b — `app://works` + CSP dilonggarkan sementara + popup `BrowserWindow` dipaksa `action: "allow"`:**
     - Server nyata `accounts.google.com` langsung menolak pada tahap validasi pertama (bahkan sebelum validasi `client_id`) dengan `invalid_request` dan tautan kebijakan `https://developers.google.com/identity/protocols/oauth2/policies#secure-response-handling`, bidang ditolak **`origin = app://works`**.
     - Sebagai pembanding, permintaan OAuth langsung dengan `redirect_uri=http://127.0.0.1:9999/callback` lolos validasi protokol dan baru berhenti di `Error 401: invalid_client` (namun untuk klien nyata di dalam embedded Chromium Electron tetap melanggar kebijakan RFC 8252 / `disallowed_useragent`).
     - Bukti gambar: [a2b-gis-popup-app-origin.png](komparasi/bukti/fase-25d-4/a2b-gis-popup-app-origin.png) dan [a2b-direct-oauth-electron-ua.png](komparasi/bukti/fase-25d-4/a2b-direct-oauth-electron-ua.png).
   - **A3a & A3b — Google Picker iframe di `app://works` vs `http://127.0.0.1:<port>`:**
     - Di `app://works`, `PickerBuilder` menyusun iframe `https://docs.google.com/picker?protocol=gadgets&origin=app%3A%2F%2Fworks&oauth_token=...&parent=app%3A%2F%2Fworks%2Ffavicon.ico` → HTTP `403` (*"We're sorry, but you do not have access to this page"*).
     - Di `http://127.0.0.1:<port>`, `PickerBuilder` menyusun iframe dengan `origin=http%3A%2F%2F127.0.0.1%3A<port>` (dengan kunci/token sintetis tetap `403` karena validasi kunci/token nyata di server Google; perilaku live tanpa cookie Google di Electron memerlukan proyek Google Cloud pemilik).
     - Terbukti pula `gapi` Picker secara internal memasukkan `oauth_token` ke query string URL iframe `docs.google.com/picker`, dan pelonggaran CSP dengan `unsafe-eval` memicu *Electron Security Warning*.
     - Bukti gambar: [a3a-picker-app-origin.png](komparasi/bukti/fase-25d-4/a3a-picker-app-origin.png) dan [a3b-picker-loopback-origin.png](komparasi/bukti/fase-25d-4/a3b-picker-loopback-origin.png).

3. **Verifikasi OAuth loopback backend (`services/agent/google_oauth.py`)**
   - Menjalankan `unittest test_email_gateway` (26/26 lulus) dan `unittest test_oauth_admin_proses_21_6_11` (10/10 lulus) pada `WORKS_DATA_DIR` terisolasi — membuktikan alur PKCE S256 + pendengar loopback `127.0.0.1`, proteksi `state` sekali pakai, proteksi generasi saat disconnect, dan penyimpanan refresh token terenkripsi di `secret_store` sudah matang.
   - Verifikasi dokumentasi resmi Google Drive API: scope `drive.file` hanya memberi akses ke berkas/folder yang dibuat aplikasi atau dipilih lewat Google Picker (`setAppId` = nomor proyek OAuth); UI daftar berkas sendiri tanpa Picker tidak dapat melihat berkas/folder existing pengguna kecuali naik ke scope Restricted (`drive.readonly` + `drive.file` atau `drive`).

## Rekomendasi dan keputusan yang diminta dari pemilik

Detail lengkap dan tabel perbandingan ada di [docs/ARCHITECTURE.md §10](../ARCHITECTURE.md#10-adr-fase-25d4-masuk-google-untuk-drive-di-electron). Pemilik diminta memilih 3 keputusan sebelum 25d.5 dimulai:

1. **D-1 (Jalur masuk & pemilih berkas):** rekomendasi **(b1) OAuth loopback Desktop app + Google Picker via halaman loopback di browser sistem** (scope `drive.file` saja, nol relaksasi `script-src`/`frame-src` Electron, memanfaatkan sesi Google browser sistem). Alternatif: **(b3)** UI daftar berkas sendiri di modal Works (UX paling mulus, tanpa Picker API Key/App ID, tetapi harus naik ke scope Restricted `drive.readonly` + `drive.file` atau `drive`), atau **(b2)** Picker di iframe/jendela Electron (risiko tinggi `401`/Sign-in tanpa cookie Google + relaksasi CSP). Pilihan **(a)** GIS di renderer `app://works` tidak direkomendasikan karena terbukti ditolak Google dan terblokir oleh arsitektur Electron Works.
2. **D-2 (Tempat pemanggilan Drive REST API):** rekomendasi **proxy lewat backend FastAPI** (access token tidak pernah masuk ke renderer, CSP `connect-src` nol perubahan). Alternatif: **langsung dari renderer** (lebih dekat ke `drive-api.ts` lama, butuh `connect-src https://www.googleapis.com` dan access token `drive.file` jangka pendek di memori renderer).
3. **D-3 (Cara memasukkan kunci & pemakaian ulang klien OAuth):** rekomendasi **lewat Settings** (`secret_store` + `app_settings`, opsional memakai ulang Client ID/Secret Desktop app dari Email namun grant/refresh token Drive terpisah khusus `drive.file`). Alternatif: env build `VITE_*` (tidak direkomendasikan).
