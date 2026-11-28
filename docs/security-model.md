# Works Security Model

Ringkasan batas keamanan, penyimpanan rahasia, enkripsi, permukaan renderer/remote, dan redaksi log untuk aplikasi desktop lokal Works.

## 1. Penyimpanan rahasia dan enkripsi

* **Master key:** kunci Fernet tunggal (`Works/master-key`) disimpan di **Windows Credential Manager** (`CredRead`/`CredWrite`, `services/agent/secret_store.py`), terikat ke akun Windows pengguna. Master key tidak pernah ditulis ke database SQLite, berkas konfigurasi, log, atau backup.
* **Ciphertext lokal:** seluruh nilai rahasia (kunci API provider, token bot kanal, kredensial OAuth Google, Picker API key, refresh token) dienkripsi menggunakan Fernet sebelum ditulis ke tabel `secrets` di `works.db`. Database yang disalin ke mesin lain tanpa master key tidak dapat didekripsi.
* **Backup:** salinan cadangan (`backup.py`) tidak pernah menyertakan rahasia maupun master key.
* **Metadata non-rahasia:** metadata konfigurasi yang tidak sensitif (seperti Google Cloud project number `google_drive.app_id` dan nama/ID folder simpan `google_drive.save_folder`) disimpan di tabel `app_settings`.

## 2. Kredensial Google dan pemisahan grant (Fase 19.8 & 25d.5a, ADR §10)

| Item | Lokasi penyimpanan | Enkripsi | Dikirim ke renderer? |
|---|---|---|---|
| OAuth Client ID (Desktop app, bersama Gmail & Drive) | `secret_store` (`gmail_oauth_client_id`) | Fernet (Credential Manager) | **Tidak** (hanya petunjuk tersamar mis. `1234…apps.googleusercontent.com`) |
| OAuth Client Secret (Desktop app) | `secret_store` (`gmail_oauth_client_secret`) | Fernet (Credential Manager) | **Tidak pernah** |
| Gmail refresh token (`gmail.modify`, `gmail.send`) | `secret_store` (`gmail_refresh_token`) | Fernet (Credential Manager) | **Tidak pernah** |
| Gmail access token | Memori proses backend saja (TTL ~1 jam) | — | **Tidak pernah** |
| Google Drive refresh token (`drive.file` saja) | `secret_store` (`drive_refresh_token`) | Fernet (Credential Manager) | **Tidak pernah** |
| Google Drive access token | Memori proses backend saja (TTL ~1 jam) | — | **Tidak pernah** ke renderer; pada 25d.5 hanya diserahkan via POST nonce sekali pakai ke halaman loopback Picker di jendela modal Works (D-1, revisi 25d.5b) dan panggilan Drive REST lewat proxy backend (D-2) |
| Google Picker API key | `secret_store` (`google_picker_api_key`) | Fernet (Credential Manager) | **Tidak** pada endpoint status Settings (hanya petunjuk tersamar `AIza…<last4>`); hanya diberikan saat sesi Google Picker dibuka (25d.5) |
| Google App ID (nomor proyek Google Cloud) | `app_settings` (`google_drive.app_id`) | Non-rahasia | Ya (untuk tampilan & `setAppId` Picker) |
| Save destination folder (`id`, `name`) | `app_settings` (`google_drive.save_folder`) | Non-rahasia | Ya |

### Invariant pemisahan grant
* Satu klien OAuth bertipe **Desktop app** dipakai bersama oleh Gmail (`Remote › Email`) dan Google Drive (`Models & keys › Google`), dapat dikelola lewat `/api/google/oauth-client` (dengan alias lama `/api/email/oauth-client`).
* Grant Gmail (`gmail.modify`, `gmail.send`) dan grant Drive (`drive.file`) menggunakan refresh token, cache access token memori, pendengar loopback PKCE S256, `state` sekali pakai, dan penghitung generasi yang **terpisah sepenuhnya**.
* Memutuskan sambungan Drive (`POST /api/google/drive/disconnect`) atau menghapus kunci Drive (`DELETE /api/google/drive`) tidak mencabut Gmail maupun klien OAuth bersama. Menghapus klien OAuth bersama (`DELETE /api/google/oauth-client`) mencabut dan menghapus kedua sambungan.
* Token dan kunci Google **tidak pernah** disimpan di `localStorage` maupun `sessionStorage` renderer.

## 3. Batas akses pihak ketiga dan akses jarak jauh

* **MCP & skill (`secret_patterns.py`):** nama rahasia milik Works (`WORKS_SECRET_ENV` termasuk `GMAIL_OAUTH_CLIENT_ID`, `GMAIL_OAUTH_CLIENT_SECRET`, `GMAIL_REFRESH_TOKEN`, `DRIVE_REFRESH_TOKEN`, `GOOGLE_PICKER_API_KEY`, serta awalan `WORKS_`, `DRIVE_`, `GOOGLE_DRIVE_`, `GOOGLE_PICKER_`) dilarang dipetakan ke `env_refs` server MCP maupun skill pihak ketiga.
* **Gerbang remote (`remote_access.py`):** seluruh endpoint konfigurasi Google (`/api/google*`), Email (`/api/email*`), dan rahasia (`/api/secrets*`) tidak masuk daftar putih `remote_access.ALLOWED` sehingga selalu ditolak dengan `403 not_available_remotely` dari perangkat jarak jauh.
* **Electron CSP (`apps/desktop/src/csp.mjs`):** login OAuth berjalan di browser sistem lewat loopback `127.0.0.1` (RFC 8252) dan Google Picker di jendela modal terkunci (sesi memori sendiri, tanpa preload, navigasi hanya ke Picker loopback dan `*.google.com`/`*.gstatic.com`/`*.googleapis.com` kecuali `accounts.google.com`; ADR §10 D-1, revisi 25d.5b), dan panggilan Drive REST diproksi backend (D-2), sehingga CSP Electron tetap ketat tanpa membuka `script-src`, `frame-src`, atau `connect-src` ke domain Google.

## 4. Redaksi log, audit, dan respons galat

* **Logger `httpx`:** level dinaikkan ke `WARNING` pada `google_oauth.py` agar URL token/callback yang mengandung kode otorisasi tidak tercatat.
* **Handler loopback OAuth:** `log_message` dimatikan agar query string `?code=...&state=...` tidak pernah masuk log/stderr.
* **Validasi dan galat API:** penolakan kunci (mis. `picker_key_rejected`, `invalid_app_id`, `client_missing`, maupun validasi `422`) tidak pernah memantulkan nilai rahasia atau kunci masukan.
* **Catatan audit (`audit_log`):** hanya mencatat nama aksi (mis. `"simpan konfigurasi Google Drive"`), tanpa client ID/secret, Picker API key, atau token.
* **Deteksi pola rahasia:** `secret_patterns.py` mendeteksi kunci API berawalan `AIza...` serta token bearer/JWT/literal agar tidak bocor lewat gerbang kandidat maupun impor skill.
