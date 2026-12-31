# Works Security Model

Ringkasan batas keamanan, penyimpanan rahasia, enkripsi, permukaan renderer/remote, dan redaksi log untuk aplikasi desktop lokal Works.

## 1. Penyimpanan rahasia dan enkripsi

* **Master key:** kunci Fernet tunggal (`Works/master-key`) disimpan di **Windows Credential Manager** (`CredRead`/`CredWrite`, `services/agent/secret_store.py`), terikat ke akun Windows pengguna. Master key tidak pernah ditulis ke database SQLite, berkas konfigurasi, log, atau backup.
* **Siklus hidup master key:** jalur baca/dekripsi tidak pernah membuat kunci; kunci dibuat hanya pada penyimpanan pertama (belum ada ciphertext) atau lewat tindakan sadar pemilik `POST /api/secrets/master-key/new` (desktop saja, diaudit, ditolak bila kunci sudah ada). Sidik jari (SHA-256 terpotong) di `app_settings` mengenali kunci yang berganti. Ciphertext yang tidak terbaca tidak dihapus atau ditimpa. Aplikasi dari checkout sumber memakai `Works/master-key-dev` dan tes memakai backend memori; ini mencegah kunci aplikasi terpasang tertimpa, **bukan** batas keamanan: proses apa pun milik pengguna Windows yang sama tetap bisa membaca entri Credential Manager.
* **Ciphertext lokal:** seluruh nilai rahasia (kunci API provider, token bot kanal, kredensial OAuth Google, Picker API key, refresh token) dienkripsi menggunakan Fernet sebelum ditulis ke tabel `secrets` di `works.db`. Database yang disalin ke mesin lain tanpa master key tidak dapat didekripsi.
* **Backup:** salinan cadangan (`backup.py`) tidak pernah menyertakan rahasia maupun master key.
* **Metadata non-rahasia:** metadata konfigurasi yang tidak sensitif (seperti Google Cloud project number `google_drive.app_id` dan nama/ID folder simpan `google_drive.save_folder`) disimpan di tabel `app_settings`.

### Kartu rahasia (`request_secret`, Fase 26.3 dan 26.5)
* Nilai yang diketik di kartu dikirim UI langsung ke `POST /api/secrets/requests/{pending_id}` lalu disimpan di `secret_store`. Nilai itu tidak masuk argumen tool, jawaban kartu, state jeda, pesan, audit, log, atau event; model hanya menerima `secret:<name>` atau `cancelled`. Jaminan ini hanya untuk nilai yang diisi lewat kartu.
* Nama diambil dari state server, bukan dari permintaan. Body dibaca manual agar galat `422` bawaan tidak memantulkan masukan. Menimpa nilai yang ada perlu `overwrite: true`.
* Kanal selain `desktop` dan `web-remote` tidak mendapat kartu (`secret_needs_desktop`).

### Risiko sisa yang diterima (Fase 26)
* **Aturan izinkan tidak diperiksa ulang terhadap perintah merusak.** Pemeriksaan perintah merusak berlaku saat aturan dibuat dari kartu; pada perintah berikutnya hanya blocklist keras dan aturan tolak yang diperiksa ulang (rincian: `docs/design/rencana-fase-26-2-aturan-kartu.md`).
* **Nama rahasia dipilih model** (diterima pemilik 2026-12-03): model bisa meminta penimpaan nama yang sudah ada. Mitigasi: kartu menampilkan `secret:<name>` dan tombol Replace merah.

## 2. Kredensial Google dan pemisahan grant (Fase 19.8 & 25d.5a, ADR §10)

| Item | Lokasi penyimpanan | Enkripsi | Dikirim ke renderer? |
|---|---|---|---|
| OAuth Client ID (Desktop app, bersama Gmail & Drive) | `secret_store` (`gmail_oauth_client_id`) | Fernet (Credential Manager) | **Tidak** (hanya petunjuk tersamar mis. `1234…apps.googleusercontent.com`) |
| OAuth Client Secret (Desktop app) | `secret_store` (`gmail_oauth_client_secret`) | Fernet (Credential Manager) | **Tidak pernah** |
| Gmail refresh token (`gmail.modify`, `gmail.send`) | `secret_store` (`gmail_refresh_token`) | Fernet (Credential Manager) | **Tidak pernah** |
| Gmail access token | Memori proses backend saja (TTL ~1 jam) | — | **Tidak pernah** |
| Google Drive refresh token (`drive.file` saja) | `secret_store` (`drive_refresh_token`) | Fernet (Credential Manager) | **Tidak pernah** |
| Google Drive access token | Memori proses backend saja (TTL ~1 jam) | — | **Tidak pernah** ke renderer; hanya diserahkan via POST nonce sekali pakai ke halaman loopback Picker di browser sistem (ADR §10 D-1 b1, dikembalikan dari modal 25d.5b pada 2026-12-01) dan panggilan Drive REST lewat proxy backend (D-2) |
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
* **Gerbang remote (`remote_access.py`):** seluruh endpoint konfigurasi Google (`/api/google*`), Email (`/api/email*`), dan rahasia (`/api/secrets*`) tidak masuk daftar putih `remote_access.ALLOWED` sehingga selalu ditolak dengan `403 not_available_remotely` dari perangkat jarak jauh. Tanpa pengecualian: pengisian kartu rahasia (`POST /api/secrets/requests/{pending_id}`) hanya dari desktop (31.10 K7a, menutup S3 audit 26); handler juga menolak `overwrite` dari principal `web-remote`. Rute pembuatan aturan dari kartu izin (`/api/approvals/{pending_id}/rule`) sengaja tidak masuk daftar putih.
* **Electron CSP (`apps/desktop/src/csp.mjs`):** login OAuth dan Google Picker berjalan di browser sistem lewat loopback `127.0.0.1` (`shell.openExternal`, RFC 8252; ADR §10 D-1 b1; CSP halaman loopback di `drive_picker.py` dipersempit tanpa wildcard `*.google.com`), dan panggilan Drive REST diproksi backend (D-2), sehingga CSP Electron tetap ketat tanpa membuka `script-src`, `frame-src`, atau `connect-src` ke domain Google.

* **Pencarian web cadangan Brave (Fase 32.5, audit 32 S2/R6):** Kueri pengguna dikirim ke pihak ketiga kedua (Brave) saat Tavily gagal dan kunci Brave diisi pengguna. Sumber hasil disimpan di SQLite lokal bersama pesan chat. Keputusan pemilik 2026-12-12 (item 139): **risiko syarat layanan Brave diterima**. Alasan: pemakaian pribadi dan jarang. Works menyimpan sumber hasil pencarian Brave di basis data lokal, padahal syarat Brave melarang menyimpan atau menyimpan-sementara hasil. **Syarat tinjau ulang sebelum rilis publik:** hapus cadangan Brave, atau tandai sumber Brave agar tidak disimpan.

## 4. Redaksi log, audit, dan respons galat

* **Logger `httpx`:** level dinaikkan ke `WARNING` pada `google_oauth.py` agar URL token/callback yang mengandung kode otorisasi tidak tercatat.
* **Handler loopback OAuth:** `log_message` dimatikan agar query string `?code=...&state=...` tidak pernah masuk log/stderr.
* **Validasi dan galat API:** penolakan kunci (mis. `picker_key_rejected`, `invalid_app_id`, `client_missing`, maupun validasi `422`) tidak pernah memantulkan nilai rahasia atau kunci masukan.
* **Catatan audit (`audit_log`):** hanya mencatat nama aksi (mis. `"simpan konfigurasi Google Drive"`), tanpa client ID/secret, Picker API key, atau token.
* **Deteksi pola rahasia:** `secret_patterns.py` mendeteksi kunci API berawalan `AIza...` serta token bearer/JWT/literal agar tidak bocor lewat gerbang kandidat maupun impor skill.

## 5. Gemini Decision 1: Smart Approval dan Penyaring Kanal (Fase 26b, ADR §14)

* **Mati bawaan dan sakelar terpisah:** `smart_approval` (`False`), `smart_approval_judge` (`fast` bawaan, bukan `decision`), serta sakelar penyaring per kanal (`email_screening`, `telegram_screening`, `whatsapp_screening`, semua `False`) mati secara bawaan. Keberadaan kunci Gemini atau peran `decide` tidak menyalakan fitur secara otomatis. Seluruh endpoint pengaturan (`/api/approval-policy/settings`, `/api/email`, `/api/telegram`, `/api/whatsapp`, `/api/inbox`) hanya tersedia lewat token sesi lokal dan tidak ada di `remote_access.ALLOWED`.
* **Batas data keluar ke Google (`POST v1beta/decisions` via `google-genai` 3.7.0):**
  * Isi tidak tepercaya selalu dikirim di parameter `input`, tidak pernah disisipkan ke `instructions` atau `criteria` (keduanya statis di kode).
  * `secret_redaction.redact_secrets` dijalankan **sebelum** pemotongan teks pada smart approval (4.000 karakter) maupun penyaring kanal (2.000 karakter) agar rahasia di batas potong tidak bocor separuh.
  * Smart approval (`smart_approval.py`) hanya mengirim perintah+`cwd` (`run_shell`) atau path target+ringkasan (tanpa isi berkas/diff). Penyaring kanal (`channel_screening.py`) hanya mengirim pengirim, subjek (email), dan teks isi terpotong; lampiran, nama lampiran, dan media tidak pernah dikirim.
  * Pengirim tak dikenal atau surat gagal DKIM/DMARC tidak pernah memicu penyaring kanal.
* **Prinsip fail-safe dan urutan kebijakan:**
  * Urutan `approval_policy` (kanal → blocklist keras → aturan tolak → aturan izinkan/sesi → smart approval → Auto → amplop → kartu) tidak berubah; Decision hanya menambah sinyal dan tidak pernah melonggarkan blocklist, aturan tolak, `_RISKY`, `mcp_call`, atau `secrets`.
  * Di smart approval (`judge=decision`), hanya `choice="low"` dengan `confidence >= ambang` preset (`strict` 0,95 / `normal` 0,85 / `relaxed` 0,75; angka bebas ditolak 422) yang lolos; pola `injection_scan` dan galat apa pun (termasuk HTTP 400 safety `DecisionBlocked`, 429, 5xx, jaringan, respons rusak) menjadi `high` tanpa jatuh ke jalur `light` (jalur `light` hanya dipakai bila peran `decide` kosong).
  * Di penyaring kanal, `noul >= 0,70` → `"dicurigai injeksi"` + `mark_tainted`, HTTP 400 safety / `prompt_feedback.block_reason` → `"dicurigai"` + `mark_tainted`, galat lain → `"tidak dinilai"` dengan regex `injection_scan` tetap jalan. Pesan tidak pernah dibuang otomatis dan hasil bersih tidak pernah menghapus taint yang sudah ada.
* **Penyimpanan lokal dan log:** label Inbox (`app_settings` kunci `channel_screening_labels`, maks 50 entri / 7 hari) dan `audit_log` hanya mencatat metadata/status/skor/urgensi/taint tanpa isi pesan, subjek, pengirim, atau rahasia. Logger hanya mencatat nama kelas galat (`type(exc).__name__`). Biaya hanya dicatat di `usage_calls` (`output_tokens=0`) dan tidak tampil di pengaturan kanal.
* **Risiko sisa dan catatan audit 26b.9 ([docs/design/audit-fase-26b.md](design/audit-fase-26b.md)):**
  * **Kunci Gemini free tier:** Google boleh memakai data kiriman kunci gratis untuk pelatihan model, dan tier kunci tidak dapat dideteksi lewat API. Pengirim/subjek/cuplikan teks dari kanal yang dinyalakan ikut terkirim ke Google; peringatan tetap + konfirmasi sekali di UI (ADR §14.2) wajib menyertai irisan UI.
  * **Redaksi heuristik:** `redact_secrets` hanya menangkap pola yang dikenal (rahasia tanpa pola/awalan tetap bisa lolos, dan env rollback `AI_SECRET_REDACTION_ENABLED=false` menonaktifkannya).
  * **Temuan sedang pasca-audit 26b.9 (ditutup di 26b.9b):** (S1) `tainted_by` kini dipersistensikan di `pending_tool_calls.state` dan dipulihkan di `ChannelLayer.start_resume` (termasuk perpindahan kanal Email → Desktop dan re-pause berantai); (S2) ring buffer `channel_screening_labels` (50 entri / 7 hari) dan `latest_for_conversation` hanya menyimpan/memilih entri bertanda (`is_flagged`) sehingga pesan `clean` susulan tidak menutupi metadata `screening` kartu izin maupun menggeser entri bertanda.

## 6. Persetujuan WhatsApp (`claim → finalize`) dan Input Suara STT (Fase 27, audit 27.9)

* **Persetujuan bernomor WhatsApp (`whatsapp_gateway.py`, Fase 27.2):**
  * Hanya DM E.164 dari nomor di daftar putih `wa_store.number_allowed` (di luar grup/`from_me`, batas 30 pesan/jam) yang dapat menjangkau kartu izin; opsi `approve_session` tidak pernah ditawarkan.
  * Pola `claim → finalize` (sejajar Telegram): melewati nomor yang sedang `active` atau `_starting`, memvalidasi kedaluwarsa (`APPROVAL_TTL_SECONDS = 120` detik) dan angka sah sebelum klaim atomik `_starting`, memverifikasi ulang `pending_id` di server (`layer.pending_approval`), serta baru menghapus `pending` berbasis identitas objek (`_clear_pending`) dan mengisi `active[number]` sesudah `answer_approval` berhasil.
  * Tidak ada deny diam-diam: balasan tak dikenal dibalas petunjuk angka sah dan kartu tetap terbuka; kartu kedaluwarsa dibersihkan dengan audit `blocked` tanpa memanggil `answer_approval`.
* **Backend & UI input suara STT (`routers/stt.py`, `chat-composer.tsx`, Fase 27.4 & 27.5):**
  * `POST /api/stt` dilindungi `LocalAccessMiddleware` (Host loopback, Origin, `Authorization: Bearer <WORKS_API_TOKEN>`, gagal tertutup 503), tidak masuk `remote_access.ALLOWED` (ditolak `403 not_available_remotely` dari `web-remote`), dan dibatasi 20 permintaan/menit (`KeyedLimiter`).
  * Validasi di batas kepercayaan: hanya `audio/webm` dan `audio/ogg`, batas keras 5 MB (`Content-Length` + streaming), batas durasi 120 detik (klaim + probe wadah biner di memori), field multipart whitelist, dan tag bahasa BCP-47.
  * **Tanpa simpan audio:** multipart diurai langsung di memori (`MultipartParser`, tanpa `SpooledTemporaryFile`), tidak ditulis ke disk/DB/`audit_log`, dan log galat hanya mencatat kode/nama kelas serta token diagnostik aman (`upstream_diagnostic`), tanpa kunci API, audio, atau transkrip. Di klien, array potongan `MediaRecorder` langsung dikosongkan dan track mikrofon dimatikan saat selesai/unmount; izin `"media"` di Electron hanya diberikan ke origin tepercaya (`permissions.mjs`).
  * Transkripsi memanggil Gemini Flash (`gemini-3.5-flash-lite`) lewat `provider_router` + `key_pool` tanpa tools (`temperature=0.0`, instruksi sistem melarang mengikuti perintah lisan); semua galat penyedia dipetakan ke status non-500 tanpa membocorkan kunci/isi galat.
* **Risiko sisa dan catatan audit 27.9 ([docs/design/audit-fase-27.md](design/audit-fase-27.md)):**
  * **Kunci Gemini free tier & `Auto-send`:** audio dikirim ke Google Gemini (diperingatkan di `Settings > Chat > Voice & Input`); kunci free tier tunduk pada kebijakan pelatihan Google. Opsi `Auto-send after transcription` mati bawaan agar pemilik meninjau transkrip sebelum kirim.
  * **Catatan rendah `R1`–`R4`:** `/pause`/`/new` tertahan saat kartu izin WhatsApp `pending` (`R1`), probe durasi wadah biner bersifat *best-effort* pada berkas manipulatif yang sudah tertahan token lokal + 5 MB + 20/mnt (`R2`), tombol Mic tampil di `web-remote` dan margin auto-stop 120 dtk (`R3`), serta klik ganda saat `getUserMedia` pending (`R4`).



## 7. IPC font sistem dan rantai pasok font (Fase 28, audit 28.9)

* **IPC `desktop:list-system-fonts` (`apps/desktop/src/system-fonts.mjs`, `main.mjs`, `preload.cjs`, Fase 28.3):**
  * `assertTrusted(event)` lalu `validateListSystemFontsArgs`: renderer tidak boleh mengirim argumen apa pun; preload hanya mengekspos `listSystemFonts()` tanpa parameter (`contextBridge`).
  * Proses utama menjalankan perintah OS terpin (`powershell.exe` di `%SystemRoot%\System32\WindowsPowerShell\v1.0`, `/usr/sbin/system_profiler`, `/usr/bin/fc-list`) lewat `execFile` tanpa shell, timeout 5 dtk, `maxBuffer` 2 MiB; kegagalan mengembalikan `[]`.
  * Hasil hanya nama keluarga: `FONT_FAMILY_PATTERN` `^[A-Za-z0-9][A-Za-z0-9 '-]{0,79}$`, ekstensi berkas dibuang, maksimum 1500. Renderer memfilter ulang dengan `CODE_FONT_PATTERN` dan memasang nama lewat `style.setProperty` dengan tiap nama dikutip (`codeFontCss`); karakter `; { } ( ) \ :` ditolak sehingga tidak ada injeksi CSS.
* **Rantai pasok font (Fase 28.2):** empat paket `@fontsource*` dipin `5.3.1`, lisensi OFL-1.1, tanpa skrip instalasi dan tanpa dependensi, `integrity` sha512 di `package-lock.json`. Font dibundel lokal; CSP `font-src 'self' data:` memblokir font jarak jauh. `symbols-nerd-font-mono.woff2` disalin dari rilis `ryanoasis/nerd-fonts` v3.5.1 dengan hash di `THIRD_PARTY_NOTICES.md`.
* **Risiko sisa (audit 28.9, [docs/design/audit-fase-28.md](design/audit-fase-28.md)):** atribusi lisensi komponen Nerd Font belum diverifikasi lengkap (`S3`); `parseTextSize("constructor")` menerima kunci prototipe (`R3`, bukan injeksi); `CODE_FONT_PATTERN` mengizinkan tanda kutip sehingga nilai dapat merusak `font-family` tanpa keluar dari properti (`R4`); jalur `powershell.exe` bergantung `env.SystemRoot` proses utama (`R7`).

## 8. Primitif UI dan rantai pasok Radix (Fase 29, audit 29.9)
* Toast, dialog, dan menu merender pesan sebagai teks React/Sonner; tidak ada `dangerouslySetInnerHTML`/`innerHTML` pada primitif Fase 29. `window.open` selalu lewat `setWindowOpenHandler` + `shouldOpenExternally` di proses utama (`action: "deny"`).
* Dependensi baru `@radix-ui/react-context-menu` 2.4.4 (MIT, registri npm, integritas cocok, tanpa skrip pasang). Versi terbit 2026-12-07; lockfile menahan versi, jangan perbarui otomatis. Laporan lengkap: [design/audit-fase-29.md](design/audit-fase-29.md).
* Risiko sisa: tanpa cincin fokus (KC-1), `dangerouslySetInnerHTML` KaTeX/Mermaid/QR di luar Fase 29, `npm audit` `dompurify`/`ws` tinggi.

## 9. Penjaga injeksi Aturan Prompt (Fase 31, audit 31.9, R6)
* Penjaga di `prompt_rules.py` (pola `role_markup`, `url`, `code_block`, kata perintah "ignore/disregard/forget/override/bypass ...") hanya regex berbahasa Inggris. Ini bukan filter semantik: parafrase, bahasa lain, atau instruksi terselubung dalam kalimat biasa tidak tertangkap.
* Pertahanan sebenarnya berlapis: commit sumber aturan di-pin (SHA), diff ditinjau manusia sebelum Apply, dan gerbang gulir (pratinjau harus digulir tuntas sebelum Apply aktif). Regex hanya lapisan tambahan untuk pola kasar, jangan dianggap batas keamanan.
* Risiko sisa yang diterima: aturan berbahaya yang lolos regex tetap bergantung pada tinjauan diff pemilik.

### 9.1 Batas yang diketahui (audit Fase 31: R7, R9, R4)

* **R7 (ditutup di 31.10a):** `preview_hash` kini mengikat kandidat DAN basis (hash isi versi efektif saat pratinjau). Apply/reset yang terjadi di antara pratinjau dan apply menghasilkan `409 preview_changed`; pemilik meninjau ulang.
* **R9 (batas diketahui, tanpa perubahan kode):** satu baris diff > 2000 karakter membuat `truncated=True` selamanya, sehingga pembaruan sah dengan satu paragraf sangat panjang tidak bisa diterapkan dari Works. Perilaku fail-safe yang disengaja.
* **R4 (di luar model ancaman, dicatat saja):** TOCTOU antara `_pinned_binary` dan `subprocess.run` pada pembaruan agen eksternal: penyerang harus bisa menulis ke direktori biner sebagai pengguna yang sama, yang sudah setara kompromi akun.

## 10. Impor cookie dari berkas ekspor (Fase 34.14, ADR impor data browser §3.1)

Cookie adalah kunci login. Jalur impor berjalan sepenuhnya di main process Electron (`apps/desktop/src/cookie-import.mjs`).

* **Nilai cookie tidak pernah keluar dari main process.** Berkas dibaca setelah dialog OS di main (renderer tidak memberi path), dipecah di memori, lalu nilainya hanya dipakai untuk `session.cookies.set` ke partisi `persist:works-browser`. Renderer hanya menerima domain dan jumlah. Nilai tidak masuk IPC, log, `audit_log`, manifest, `works.db`, agen, atau model. Ada tes eksplisit untuk ini.
* **Partisi agen tidak disentuh.** Modul tidak memanggil `fromPartition`; partisi `persist:works-agent-tab` tidak bisa menerima cookie dari impor. Tes statis menjaga ini.
* **Tanpa pilihan awal.** Pratinjau per domain dengan kotak centang kosong dan tanpa "pilih semua"; commit butuh token sekali pakai dan himpunan bagian domain yang dikenal dan tidak kosong.
* **Batas dan validasi:** berkas maks 5 MB (baca terbatas), 5.000 cookie, 200 domain; domain, path, kedaluwarsa, secure, httpOnly, sameSite divalidasi; cookie kedaluwarsa dibuang; host lokal, loopback, jaringan privat, satu label, IPv6, dan host dengan port ditolak; karakter kontrol atau `;` di nilai ditolak.
* **Jar terenkripsi (E-7):** fuse `enableCookieEncryption` aktif (`electron-builder.yml`, dibuktikan di status 34.6 §E). Setelah menulis, jar diverifikasi dengan `cookies.get`.
* **Hapus data impor:** manifest `userData/browser/imported-cookies.json` hanya berisi domain, path, nama, secure (tanpa nilai); "Delete imported data" menghapus hanya cookie itu. Kegagalan simpan manifest membatalkan penulisan (rollback).
* **Audit:** `POST /api/audit/cookie-import` (`extra="forbid"`) mencatat aksi dan hitungan saja.
* **Risiko sisa yang diterima:** berkas ekspor berisi teks polos; UI memperingatkan pemilik untuk menghapusnya dan mengosongkan Recycle Bin. Cookie yang diimpor hidup di Works Browser dan bisa dipakai tab yang dibuka pemilik; ia bukan sesi yang dikendalikan agen.

## 11. Pemindai profil browser + snapshot (Fase 34.14b, ADR impor data browser §0, §3.4, §3.6)

Fondasi impor langsung (bookmark 34.14c, riwayat 34.14d, cookie Firefox 34.14e). Modul `apps/desktop/src/browser-import/` (`profiles.mjs`, `snapshot.mjs`, `os-confirm.mjs`) hanya di main process; tidak ada IPC renderer dan tidak ada UI di irisan ini. Tabel ancaman lengkap: [status/fase-34-14b-profile-snapshot.md](status/fase-34-14b-profile-snapshot.md) §B.

* **Deteksi tanpa membaca DB.** Chrome/Edge dari `%LOCALAPPDATA%` (`Local State`), Firefox dari `%APPDATA%` (`profiles.ini`); isi `Bookmarks`/`History`/`places.sqlite`/`cookies.sqlite` tidak dibuka (hanya `lstat`). Akar di luar folder pengguna (akun lain), symlink/junction yang keluar folder, dan nama folder profil bertanda path ditolak. Cookie Chrome/Edge tidak ditawarkan (`v20`).
* **Konfirmasi OS dulu, gagal tertutup.** (1) `UserConsentVerifier` (Windows Hello/PIN) lewat Windows PowerShell. (2) Hanya bila Hello tidak tersedia (belum disiapkan, kebijakan, tanpa perangkat): dialog kredensial Windows (`CredUIPromptForWindowsCredentials`), akun yang sedang login saja; nama pengguna diisi dan dikunci (`IN_CRED_ONLY` + `ENUMERATE_CURRENT_USER`), nama yang kembali harus sama, lalu diverifikasi dengan `LogonUser` memakai identitas proses sendiri. Kata sandi hanya di memori native proses PowerShell anak (tidak pernah string terkelola), dinolkan di `finally`, dan tidak pernah masuk argv, env, stdout, log, audit, atau berkas; satu-satunya keluaran skrip adalah `Verified`/`Denied`. Hello dibatalkan pengguna = ditolak tanpa fallback. Batal, salah, galat, timeout, bukan Windows = tidak ada berkas profil dibuka dan tidak ada folder salinan dibuat. Teks dialog Inggris ("Works wants to read data from your browser profile."). Akun tanpa kata sandi yang bisa diverifikasi (mis. akun Microsoft dengan PIN saja) ditolak: tidak ada jalur ketiga.
* **Snapshot lalu hapus.** Hanya berkas yang diminta kategori (+ `-wal`/`-shm`) disalin ke `<WORKS_DATA_DIR>/browser-import-tmp/<uuid>`; sumber dibuka read-only (tidak pernah ditulis, dihapus, atau dikunci); batas ukuran per berkas (JSON 5 MB, SQLite 128 MB, cookie 32 MB) berlaku juga saat menyalin; folder dihapus di `finally`; sisa dibersihkan saat start (`sweep`). Berkas terkunci (browser berjalan) = galat jelas `locked`, proses browser tidak disentuh. Satu snapshot sekaligus.
* **Audit:** `POST /api/audit/browser-import` (`extra="forbid"`): aksi, browser, kategori, jumlah berkas. Tanpa path, nama profil, atau isi.
* **Risiko sisa:** salinan sementara berisi data terang di disk selama pembacaan (izin pengguna saja, `0700`); keluar paksa meninggalkan salinan sampai start berikutnya. Pemanggil snapshot (34.14c+) wajib membuka salinan `mode=ro` dan tidak menyimpan path salinan.

## 12. Riwayat langsung dari profil browser (Fase 34.14d, ADR impor data browser §3.5)

Satu kategori: riwayat. Memakai snapshot 34.14b (konfirmasi OS dulu, salinan sementara, dihapus di `finally`). Modul `apps/desktop/src/browser-import/history.mjs` di main process; renderer hanya menerima id buram, jenis browser, nama profil, dan JUMLAH.

* **Baca:** `History` Chromium (`urls`) dan `places.sqlite` Firefox (`moz_places`) lewat `node:sqlite` `readOnly`, hanya pada salinan. Kolom waktu Chromium dibaca sebagai `CAST(last_visit_time / 1000 AS INTEGER)` karena `node:sqlite` melempar galat untuk bilangan di atas 2^53.
* **Normalisasi:** hanya `http(s)`; kredensial, query string DAN fragment dibuang (sering memuat token); dedup per URL ternormalisasi; judul teks polos dan dipangkas; terbaru dulu; maksimum 2.000 entri; baris tersembunyi dan tanpa kunjungan dilewati.
* **Pratinjau:** jumlah dan catatan "query and fragment removed". Tanpa daftar URL. Impor hanya setelah konfirmasi di pratinjau.
* **Penyimpanan:** berkas riwayat tab browser (`userData/browser/history.json`, milik main), bukan `works.db`, bukan agen/model, bukan log. Entri impor ditandai `imported: true`; "Delete imported data" hanya menghapus entri bertanda itu. `MAX_HISTORY` naik 500→2.000 (keputusan pemilik, opsi A); entri impor disisipkan urut waktu kunjungan dan impor baru menggantikan himpunan impor sebelumnya.
* **Audit:** `POST /api/audit/history-import` (`extra="forbid"`): aksi dan hitungan saja. Tanpa URL, judul, atau nama profil.
* **Risiko sisa:** `history.json` ditulis ulang tiap navigasi (hingga sekitar 0,5 MB); kegagalan tulis ditelan `persist` sehingga hasil impor bisa dilaporkan berhasil padahal gagal simpan; riwayat tersimpan sebagai teks terang di profil data Works (sama seperti riwayat browser tab biasa).


## 13. Cookie langsung dari profil Firefox (Fase 34.14e, ADR impor data browser §0 butir 3, §3.1, §7 U-5)

Satu kategori: cookie, hanya Firefox. Chrome dan Edge TIDAK ditawarkan (cookie `v20` app-bound). Memakai snapshot 34.14b (konfirmasi OS dulu, salinan sementara, dihapus di `finally`). Modul `apps/desktop/src/browser-import/cookies.mjs` di main process membaca `moz_cookies` lewat `node:sqlite` `readOnly` pada salinan; validator, penolakan host lokal/privat, dan batas 5.000 cookie / 200 domain dipakai bersama impor berkas (`collectCookies` di `cookie-import.mjs`).

* **Pratinjau:** hanya domain + jumlah; default kosong, tanpa "select all"; hanya domain terpilih ditulis ke sesi `persist:works-browser` (bukan partisi agen).
* **Nilai cookie:** hanya di memori main; tidak ke renderer, log, audit, agen/model, atau berkas lain; manifest tanpa nilai; galat SQLite tidak diteruskan.
* **Profil non-Firefox:** ditolak sebelum konfirmasi OS atau penyalinan.
* **Pembatalan:** pembatalan saat menunggu Windows membuang hasil terlambat.
* **Risiko sisa:** salinan sementara berisi cookie terang di disk selama pembacaan (izin pengguna saja); cookie yang diimpor adalah sesi login nyata. Tabel ancaman: [status/fase-34-14e-firefox-cookies.md](status/fase-34-14e-firefox-cookies.md) §B.

## 14. Side chat dengan tool tulis (Fase 34.1–34.3, audit 34.15)

Side chat tidak lagi incognito: memakai tool, mode, dan folder kerja main chat. Arsitektur: [ARCHITECTURE.md](ARCHITECTURE.md) §16.1; audit diff: [status/fase-34-1-side-chat-tools.md](status/fase-34-1-side-chat-tools.md), [status/fase-34-2-send-to-main.md](status/fase-34-2-send-to-main.md).

* **Izin sama dengan main.** Tool tulis/shell memunculkan kartu izin yang terikat tab (`pending_tool_calls.side_chat_id`) dan tampil di Inbox dengan nama tab. "Allow for this session" di-key percakapan induk, jadi berlaku lintas main dan semua side chat induk (keputusan D-4, bukan per tab).
* **Penjaga `main_chat_busy_folder`.** Tool tulis dan shell di side chat ditolak selama ada Run main hidup di folder kerja yang sama, pada panggilan langsung maupun eksekusi ulang setelah izin. Ini mencegah dua penulis pada folder yang sama; bukan batas keamanan terhadap folder lain.
* **Tanpa kebocoran ke main/remote.** Tanpa tombol Send tidak ada baris yang masuk ke `messages` main (usulan `send_to_main` hanya baris `side_proposals`). Kartu side chat tidak masuk Telegram/WhatsApp; rute side chat tidak ada di `remote_access.ALLOWED`; `side_chat_id` ditolak `403 not_available_remotely` di luar desktop/web-remote. Keputusan Send/Don't send bersifat compare-and-set (`409 proposal_already_decided`); daftar berkas dihitung server dan bebas traversal (`check_rel_path`).
* **Konten tidak tepercaya.** Kartu "From side chat" di-escape dan bertanda `untrusted` bila tab memakai sumber web; Run yang membaca kartu di-taint sehingga memori otomatis diblokir gerbang `learning.untrusted_source`.
* **Audit dan pemulihan.** Giliran tercatat di `audit_log`; checkpoint berlabel `side chat` bisa di-rollback dari daftar induk. Menghapus tab menghentikan Run dan mencatat kartu menunggu sebagai `denied`.
* **Risiko sisa:** judul/isi kartu yang disunting pemilik tidak disaring semantik (`redact_secrets` hanya di jalur tool); side chat di folder berbeda dari Run main tidak dijaga.

## 15. Terminal tertanam dan agent CLI (Fase 34.4–34.5c, audit 34.15)

Terminal adalah akses shell penuh sebagai pengguna Windows; batasnya ada di jalur IPC, bukan sandbox. Rincian: [status/fase-34-4-terminal-pty.md](status/fase-34-4-terminal-pty.md), [status/fase-34-5b-agent-hooks.md](status/fase-34-5b-agent-hooks.md), [status/fase-34-5c-agent-cli-terminal.md](status/fase-34-5c-agent-cli-terminal.md).

* **IPC `terminal:*`** hanya dari frame utama Works yang tepercaya (`assertTrusted`, sub-frame ditolak), sesi dimiliki satu `webContents`. Renderer hanya mengirim id shell dari daftar tetap (atau id katalog agent + boolean `resume`); executable, argumen, dan path dipetakan di main dari konstanta/variabel sistem, bukan `PATH` atau renderer. `cwd` divalidasi atau folder rumah.
* **Env (E-1)** tanpa `WORKS_*` dan awalan kunci penyedia (token sesi backend dan kunci API Works tidak masuk shell). Sejak 34.15 (G-7) ada juga heuristik: nama yang memuat `SECRET`, `TOKEN`, `PASSWORD`, `PASSWD`, `API_KEY`, `PRIVATE_KEY`, `CREDENTIAL` (tak peka huruf) dibuang, begitu pula variabel `*_URL`/`*_URI`/`*_DSN`/`CONNECTION_STRING` yang nilainya memuat kredensial (`user:pass@`, `password=`; `sqlite:///x.db` tetap). Rahasia yang namanya dan nilainya tidak berpola tetap lolos; variabel umum (`PATH`, `HOME`, dsb.) tidak disentuh. Heuristik ini juga berlaku untuk Run code (PTY bersama); menjalankan agent CLI di terminal juga kehilangan `ANTHROPIC_*`/`OPENAI_*` dari env.
* **Batas sumber daya (E-2):** 6 PTY (dibagi dengan Run code), 64 KiB per tulis, cols 2–500, rows 1–200; kontrol aliran 512/128 KiB. Semua PTY dibunuh (pohon proses) saat tab/jendela ditutup, reload, dan keluar aplikasi.
* **Privasi:** keluaran hanya di memori xterm; tidak ke DB, log, konteks agent, atau storage. Log hanya id dan kode keluar.
* **Server hook status agent (34.5b):** loopback, token acak 192 bit per sesi, `Host` persis `127.0.0.1:<port>`, POST JSON, 64 KiB, 30 event/dtk per pane, penolakan seragam 403 kosong. Hanya melapor status; tidak mengubah izin agent. Hook Claude dipasang per peluncuran lewat berkas settings sementara; konfigurasi global pemilik tidak disentuh. Env hook (`WORKS_PANE_KEY`, `WORKS_AGENT_HOOK_PORT`, `WORKS_AGENT_HOOK_TOKEN`) hanya disuntik ke PTY tab agen CLI; shell biasa dan Run code tidak menerimanya, sehingga program di terminal biasa tidak dapat memalsukan status agen.
* **Risiko sisa:** XSS di renderer Works berarti akses shell (CSP tidak diubah); Git Bash di folder pengguna yang bisa ditulis bisa diganti pihak yang bisa menulis di sana; agent di folder `PATH` yang bisa ditulis sama; proses yatim setelah keluar paksa proses main belum diuji; Git Bash/WSL nyata belum dijalankan.

## 16. Tab browser, partisi agen, dan API loopback (Fase 34.6–34.9e, audit 34.15)

Dua partisi persisten terpisah dari sesi Works: `persist:works-browser` (pemilik) dan `persist:works-agent-tab` (agen). Keduanya tanpa preload dan tanpa `window.works`/IPC Works. Daftar sub-ancaman: [status/fase-34-6-browser-tab.md](status/fase-34-6-browser-tab.md), [status/fase-34-9-grab-draw.md](status/fase-34-9-grab-draw.md), [status/fase-34-9b-debugger-api.md](status/fase-34-9b-debugger-api.md), [status/fase-34-9c-browser-mode-tab.md](status/fase-34-9c-browser-mode-tab.md), [status/fase-34-9d-browser-agent-banner.md](status/fase-34-9d-browser-agent-banner.md).

* **Isolasi halaman:** hanya http/https (navigasi, redirect, popup, sub-frame); `window.open` jadi tab Works (maks 8); semua izin perangkat ditolak; permintaan ke port backend, hook, dev UI, dan API agen diblokir di `onBeforeRequest`; unduhan selalu lewat dialog simpan, nama disanitasi, Mark-of-the-Web, tidak dibuka otomatis; judul dipotong 200 karakter dan dirender sebagai teks; log hanya host. Fuse `EnableCookieEncryption` aktif (E-7); mematikannya kelak menghapus semua cookie browser.
* **Grab element:** skrip di isolated world 1001, overlay shadow-root tertutup, hanya event `isTrusted`, dimulai hanya lewat IPC tepercaya; HTML maks 20.000 karakter dengan `value`, isi `textarea`, `script`, `input[hidden|password]` dibuang. **Draw/pin:** screenshot maks 1920 px/4 MB. Hasil hanya mendarat di composer; tidak ada kirim otomatis. Teks dibungkus `<untrusted_web_content source=…>` (tag penutup di-escape), turn pembawa ditandai `web_origin` dan di-taint (gerbang 22.1-a: tool sensitif butuh persetujuan); backend memindai tag yang sama pada lampiran. PNG beranotasi mewarisi tanda web. Batas diketahui: teks web yang ditempel manual tidak di-taint; taint hanya berlaku pada turn pembawa lampiran.
* **API agen loopback (34.9b):** `POST /rpc` saja, token acak 192 bit (banding waktu-konstan, hanya di memori main), `Host` persis `127.0.0.1:<port>`, `Origin` ditolak, JSON, 64 KB, penolakan seragam 403 kosong; tanpa `--remote-debugging-port`. Hanya menyasar tab `createBrowserTabs` (dan sesi harus sama dengan partisi); satu penyewa per tab; hasil `untrusted: true`; `type` menolak kolom sandi; galat CDP diganti `perintah gagal`; PNG/snapshot dibatasi.
* **Tab agen (34.9c–d):** `{port, token}` dikirim ke backend lewat endpoint tulis-saja `POST /api/browser/tab-agent/connection` (host dipaksa `127.0.0.1`; nilai tak ada di GET/status/log/audit/env PTY). Matriks izin sama dengan mode `works`: situs baru lewat kartu "Open <situs>", URL akhir diperiksa lalu `blank` bila ditolak, `evaluate`/`run_code`/unggah selalu kartu dan tidak didukung di mode `tab`, sandi hanya `vault_fill`, batas 100 aksi/600 dtk. Agen tidak mendapat cookie pemilik (partisi terpisah; renderer tidak bisa membuka tab agen sebagai tab pemilik). Banner menampilkan kendali agen, Stop melepas sewa lalu menghentikan giliran; input pemilik menjeda agen (`tab_paused_by_owner`).
* **Aplikasi lokal di tab baru (34.7b, Windows):** `netstat`/`tasklist` lewat `execFile` argumen tetap; tanpa command line/cwd; renderer hanya id buram. Stop memverifikasi ulang PID, nama proses, pemegang port, pengguna, dan bukan proses/port Works sebelum dan sesudah dialog; dicatat `local_app:stop` lewat `POST /api/audit/desktop-action`. Risiko diterima: jendela reuse-PID mikro antara cek akhir dan kill; pemalsuan entri audit oleh proses pemegang token backend.
* **Risiko sisa dan celah:** renderer memegang token backend yang sama sehingga secara teori dapat menimpa koneksi tab-agent (hanya menyebabkan penolakan layanan; API tetap butuh token 34.9b); port situs yang kebetulan sama dengan port acak Works ditolak; "Clear browsing data" belum menghapus bookmark impor dan belum menyentuh partisi agen (G-1); klik OS asli pada ambil alih belum diuji tangan (G-6).

## 17. Run code block (Fase 34.11, audit 34.15)

Kartu "Run" di chat menjalankan kode di PTY lokal; **tidak ada sandbox** (risiko diterima pemilik, dinyatakan di kartu). Tabel ancaman T1–T11: [status/fase-34-11-run-code-block.md](status/fase-34-11-run-code-block.md).

* Persetujuan hanya lewat klik Allow/Always allow di kartu (tanpa auto-approve). `prepare` tanpa efek samping; `start` butuh token sekali pakai milik main (acak, terikat `webContents`, kedaluwarsa 5 menit, maks 20 menunggu). Always allow disimpan di memori main per `<percakapan>:<bahasa>` sampai Works ditutup.
* Hanya id bahasa yang lewat IPC; interpreter, nama berkas, argv, cwd dipetakan di main. Env melewati filter E-1. Kode maks 256 KiB, berkas sementara mode 0600 di `<dataRoot>/run-code/<uuid>/`, dihapus setelah proses mati dan disapu saat start. Berbagi batas 6 PTY; tanpa timeout otomatis (kendali: tombol Stop).
* Audit `POST /api/audit/code-run` (`extra="forbid"`): bahasa, label interpreter, SHA-256 kode, hasil (`allowed|always_allowed|preapproved|denied|failed`); kode tidak pernah disimpan. CSP kembali tanpa `unsafe-eval`/jsdelivr (Pyodide dibuang).
* Belum diverifikasi: hanya Python yang dijalankan nyata di Electron; PowerShell/Bash/cmd/node lewat PTY tiruan.

## 18. Viewer, Add to chat, dan impor bookmark dari berkas (Fase 34.10, 34.10b, audit 34.15)

* **Bookmark HTML (34.10):** berkas dipilih lewat dialog OS di main; baca terbatas 5 MiB, pindai berhenti di 5.000 tag `<A>`; hanya URL http(s) dan judul teks polos; pratinjau hanya nama folder dan jumlah (tanpa URL); commit butuh token sekali pakai, batal tidak meninggalkan data; impor baru menggantikan set sebelumnya. Jalur profil (34.14c) memakai parser yang sama setelah konfirmasi OS (§11). **Celah:** "Clear browsing data" belum menghapus bookmark impor; hapus lewat "Delete imported data".
* **Add to chat (34.10b):** dari seleksi kode, seleksi terminal, dan header pratinjau berkas; menjadi chip composer, tidak terkirim sebelum Send; maks 64 KB teks dan 1 MB berkas; isi terminal/berkas dibungkus `<attached_content>` dengan catatan "data, bukan instruksi" dan tag penutup di-escape.
* **Catatan merek:** logo Firefox bermerek dagang Mozilla dipakai referensial untuk penggunaan pribadi; tinjau ulang sebelum rilis publik (34.14c).

## 19. Skema URL bebas di tab browser dan agen (Fase 34.17a, keputusan pemilik 2026-12-18)

Pemilik memutuskan: tab browser Works menerima **semua skema URL**, dan agen (`browser_control`) juga boleh membuka skema apa pun, termasuk `file:`. Ini **risiko yang diterima pemilik**, bukan celah tak sengaja.

* **Tetap berlaku:** batas panjang URL (2048), penolakan kredensial di URL (`user:pass@`), blokir port Works untuk http/https/ws/wss, partisi/sandbox tab, kartu izin agen (skema non-http(s) **selalu** minta kartu: tidak pernah ada di daftar situs yang diizinkan, tanpa izin sesi), dan taint konten halaman.
* **Risiko 1 — `file:` lokal terbaca agen:** setelah pemilik menyetujui kartu, agen dapat membuka `file:///C:/...` lalu membaca isinya lewat snapshot/teks halaman. Berkas apa pun yang bisa dibaca pengguna Windows (termasuk dokumen pribadi, kunci, dan `works.db` live) menjadi terjangkau. Mitigasi: kartu izin per navigasi dan taint; tidak ada mitigasi teknis lain.
* **Risiko 2 — `javascript:`:** diketik di bilah alamat atau dibuka agen dijalankan sebagai navigasi biasa menurut perilaku Chromium (skrip berjalan di halaman aktif tab, tanpa preload/`window.works`). Pemilik memilih "semua", jadi tidak diblokir.
* **Risiko 3 — protokol aplikasi eksternal:** skema yang tidak bisa dirender Chromium (`mailto:`, `tel:`, `ms-settings:`, skema aplikasi lain) tidak dimuat di tab; proses main memunculkan dialog konfirmasi (English) lalu `shell.openExternal` hanya bila disetujui, satu dialog per tab pada satu waktu. Subframe tidak pernah boleh memicunya. Tab agen tidak membuka aplikasi eksternal (pemuatan skema itu gagal di Chromium).
* **Skema yang dirender di tab:** `http(s)`, `file`, `data`, `blob`, `view-source`, `ftp`, `chrome`, `about`, `javascript` (sejauh Electron mengizinkan). Tombol "buka di browser sistem", Grab, dan Draw tetap hanya untuk halaman http/https.
* **Tidak berubah:** `bookmark-import.mjs` dan `browser-history.mjs` (impor dan riwayat tetap http/https; skema lain tidak dicatat).

## 20. Mode Full access (Fase 31d; backend 31d.1, UI 31d.2)

Rancangan dan keputusan: [design/adr-31d-full-access.md](design/adr-31d-full-access.md). Mode ini menghapus kartu izin, bukan batas lain (folder, berkas terproteksi, blocklist, aturan deny, batas browser, audit, Hard Stop). Kasus yang dulu menurunkan ke kartu sekarang ditolak dengan alasan.

* **Masih berkartu:** menghubungkan server MCP baru, dan `browser_manage` `allow_site`, `enable`, `set_mode` (menambah kemampuan browser yang menetap), juga di jadwal dan kanal.
* **Penegakan:** `work_mode.full_access_active()` lewat `approval_policy.evaluate`, sesudah batas keras; `tools_local._run_full_access` menjalankan atau menolak. Mode dibaca hidup di setiap panggilan tool: menurunkan berlaku pada aksi berikutnya (juga pada lanjutan otomatis, jadwal, dan subagennya; job yang dihapus berarti Manual), menaikkan pada giliran berikutnya.
* **Siapa yang menyalakan:** hanya desktop. Kanal yang berlaku: `desktop`, `scheduler`, `telegram`, `whatsapp`, `web-remote`. Percakapan asal email atau webhook tidak pernah Full access, juga sesudah dilanjutkan di desktop. Chat baru tidak mewarisinya. Side chat selalu memakai kartu. Fork membawa asal percakapan serta ikatan Team dan Bot.
* **Tampilan (31d.2):** Full access dipilih tanpa dialog di pemilih mode chat, pengaturan Team dan Bot, dan jadwal; pilihan yang tidak berlaku nonaktif dengan alasan. Lencana di header chat, Recents, pengaturan Team, dan daftar Bot; penolakan selalu tampil di aktivitas. Lencana hanya penunjuk: penegakan tetap di backend.
* **Pesan kanal:** progres, jawaban, pertanyaan, dan gagal di Telegram dan WhatsApp berawalan `[Full access]` hanya bila giliran dimulai Full access dan masih berlaku saat dikirim (`channel_progress.full_access_prefix`). Pesan susulan (aksi usulan, notifikasi jadwal) tidak berawalan.
* **Mode chat Bot:** `GET` mode dan baris percakapan mengembalikan mode yang berlaku menurut kebijakan Bot (`effective_work_mode`), sehingga lencana Full access tampil di desktop dan Web Remote; perangkat hanya-baca dan percakapan dari email atau webhook ditampilkan Manual. `PUT` mode di chat Bot ditolak `409 mode_set_on_bot`. Web Remote tetap tidak bisa membaca daftar Bot atau mengubah mode. Lencana di Web Remote yang diam baru diperbarui saat jendela difokuskan lagi, percakapan dibuka ulang, atau giliran berjalan.
* **Perangkat web-remote hanya-lihat (`can_approve = 0`):** tidak pernah Full access. Mode percakapan tidak diubah; aksi berisiko menunggu kartu, juga pada lanjutan otomatis, lanjutan kartu, dan subagennya, sampai pihak yang boleh menyetujui mengirim pesan baru (`app_settings`, `view_only_sender:<id>`).
* **Subagen:** mewarisi kebijakan Bot, mode giliran, dan tanda tercemar induk; yang dibaca subagen menandai induk. Delegate latar (`background: true`) tidak mewarisi mode giliran, jadi aksinya memakai kartu.
* **Hard Stop:** tray, Settings, dan `/pause` juga menghentikan setiap run yang sedang Full access, beserta subagen dan shell latar depannya. Run Manual, Plan, dan Auto lanjut (K-14). Resume tidak menjalankan ulang run yang dihentikan. Proses lepas (`run_shell` `background=true`, run `coding_agent`, juga dari subagen, jadwal, dan workflow) yang dimulai saat Full access berlaku ikut dihentikan beserta pohon anaknya, walau gilirannya sudah selesai atau modenya sesudah itu diturunkan; run `coding_agent` menjadi `cancelled` dan worktree-nya tetap ada. Proses yang dimulai di Manual, Plan, atau Auto (termasuk yang disetujui lewat kartu) lanjut. Tidak terjangkau: program yang dipisahkan sendiri oleh perintah latar depan atau lewat layanan lain (Task Scheduler, WMI), dan sisa dari sesi backend sebelumnya (dibersihkan saat aplikasi mulai, bukan oleh Hard Stop). Stop chat tetap tidak mematikan proses lepas.
* **Isi luar:** giliran yang sudah membaca web, lampiran, unduhan, atau hasil tool luar tidak boleh mengirim pesan, menjalankan perintah atau kode, mengisi vault, memanggil MCP yang bukan baca-saja (termasuk tulisan Google), atau mengubah izin browser. Juga ditolak: `schedule_manage` selain `pause`, tool buatan yang punya jaringan atau folder yang bisa ditulis, dan skrip skill berjaringan. Membaca ulang lampiran (`open_file`, `view_image`) menandai giliran. Selama Full access, daftar berkas tersimpan di prompt hanya memuat id, nama, ukuran, dan tanggal, tanpa ringkasan dan tanpa tanda; ringkasan yang sudah ada di prompt sebelum mode dinaikkan tetap menandai. Nama berkas masuk prompt tanpa tanda. Manual, Plan, dan Auto tidak berubah.
* **Workflow:** langkah satu run berbagi percakapan, jadi sesudah satu giliran membaca isi luar, semua langkah berikutnya mulai tercemar, juga sesudah langkah persetujuan, kartu, atau restart. Run baru mulai bersih. Langkah shell harus diletakkan sebelum langkah yang membaca isi luar.
* **Audit:** ditulis sebelum aksi, dengan mode, kanal, dan `tainted_by`. Gagal menulis = aksi dibatalkan.
* **Bukan sandbox:** `run_shell` hanya membatasi folder kerja; perintahnya bisa menjangkau apa pun yang dijangkau akun Windows, termasuk data dan berkas Works (juga `approval_policy.py`, `work_mode.py`, `bot_policy.py`, `tools_local.py`, yang hanya terproteksi dari tool berkas).
* **Celah yang diketahui:** `curl` lewat shell tidak menandai giliran; URL `web_search`/`web_extract` dan argumen tool MCP baca-saja bisa membawa data keluar; aksi browser bisa mengirim formulir atau mengunggah berkas. Tanda tercemar hanya per giliran: isi luar tetap ada di riwayat, jadi giliran berikutnya dari pesan pemilik boleh menjalankan perintah. Ringkasan otomatis (kompaksi) juga bisa membawa isi luar ke instruksi sistem giliran berikutnya tanpa tanda; riwayat mentah sudah membawa isi yang sama. Situs yang dibuka tanpa kartu tetap diizinkan untuk percakapan itu sampai aplikasi ditutup. Stop pada satu subagen tidak mematikan shell yang sedang dijalankannya (Stop chat dan Hard Stop mematikannya).
* **Webhook (celah G1, ditutup):** `webhook` dihitung kanal jarak jauh (`work_mode.REMOTE_CHANNELS`), jadi tidak pernah Full access atau Auto, juga lewat pewarisan Team atau Bot. Giliran webhook ditandai tercemar (`tainted_by=webhook`): aturan izinkan dan izin sesi tidak berlaku, dan tanda itu bertahan bila giliran dilanjutkan dari kartu di desktop.

### Batas giliran Bot (audit 35.9)

Berlaku juga pada side chat Bot. Chat biasa tanpa Bot tidak berubah.

* **Mode (C3):** kebijakan Team dan Bot dibaca ulang di setiap aksi. Menurunkan mode berlaku pada aksi berikutnya di giliran yang sedang berjalan; menaikkan baru berlaku pada giliran berikutnya. Daftar tool, skill, MCP, dan folder masih potret awal giliran.
* **Jadwal (C2):** `schedule_manage` hanya melihat dan mengubah jadwal Team yang sama, milik Bot itu atau tanpa Bot. Selain itu `not_found`.
* **Coding agent (C4):** `coding_agent` `status`, `diff`, `stop`, dan `merge` hanya untuk run dari percakapan Team yang sama, milik Bot itu atau tanpa Bot. Selain itu `run_not_found`. Tombol Stop di Settings tidak dibatasi.
* **Mode jadwal Bot (C1):** giliran jadwal milik Bot memakai yang paling sempit antara mode jadwal, mode Bot sekarang, dan mode Bot di awal giliran. Kartu dari run jadwal yang dijawab di desktop atau kanal lain tetap dibatasi mode jadwal; giliran itu juga tidak mendapat tool kickoff Bot, papan item, dan profil subagent. Jadwal baru untuk Bot tanpa `mode` memakai mode Bot (Full access menjadi Auto). Migrasi 0092 sekali mengubah jadwal Bot lama `manual` menjadi `auto` bila mode efektif Bot `auto`, dengan catatan audit `schedule_mode_migration` dan tanda tangan ulang persetujuan envelope yang masih sah.

## 21. Mesin CLI di chat (Fase 37.2 sampai 37.4b; adapter Claude Code, belum didaftarkan)

Rancangan dan keputusan: [design/adr-cli-di-chat.md](design/adr-cli-di-chat.md). Kode: `services/agent/cli_engine/` (`permissions.py`, `claude.py`, `project_hooks.py`, `live_cards.py`, `works_mcp.py`).

**Mesin mati bawaan.** Aplikasi belum mendaftarkan adapter mana pun (`registry.register` hanya dipanggil tes). Bagian ini berlaku begitu adapter didaftarkan.

### Alat dan penjaga

* **Alat bawaan yang ditawarkan hanya `Read`, `Edit`, `Write`, `Bash`, `PowerShell`**, dan hanya bila giliran punya penangan izin serta folder kerjanya bersih atau dipercaya (di bawah). Selain itu `tools=[]`. `Grep`, `Glob`, `NotebookEdit`, dan subagen tidak ditawarkan. `strict_mcp_config`: server MCP dari konfigurasi CLI tidak dimuat; satu-satunya server MCP adalah `works` milik sesi (di bawah), dan hanya untuk sesi yang punya tool bawaan.
* **Command, skill, lampiran, dan tugas latar mati**, termasuk milik pemilik. `disable-slash-commands`: `/nama` menjalankan `` !`perintah` `` dan hook frontmatter tanpa lewat `PreToolUse`. `CLAUDE_CODE_DISABLE_ATTACHMENTS` (lampiran `@berkas`) dan `CLAUDE_CODE_DISABLE_BACKGROUND_TASKS` dipaksa lewat env proses dan lapisan settings flag, sehingga settings pengguna atau proyek tidak bisa menimpanya.
* **`/compact`** yang diketik di composer desktop dijawab ringkasan Works. Ringkasan itu tidak dikirim ke CLI (giliran hanya mengirim pesan), jadi konteks sesi CLI tidak mengecil karenanya. Teks `/compact` yang sampai ke CLI dijawab "isn't available" tanpa permintaan model.
* **Penjaga `PreToolUse`:** setiap panggilan alat dinilai di hook ini, dan kartu menunggu di sini. Hook gagal atau habis waktu = tolak. `can_use_tool` hanya mengulang vonis yang sama; pertanyaan tanpa vonis = tolak dan giliran dihentikan. Bendera bypass izin tidak pernah dirakit. Perubahan settings di tengah sesi ditolak (`ConfigChange`). Alat yang selesai tanpa vonis menghentikan giliran dan sesi (`tool_unguarded`; ini deteksi sesudah jalan, bukan pencegahan).
* **Urutan vonis** (alat bawaan CLI; tool `mcp__works__*` dinilai di listener, di bawah): settings proyek, pemetaan ke tool Works (jalur diselesaikan), larangan yang tidak bisa dibuka kartu (kebijakan Bot, Plan, folder yang dipakai chat lain, blocklist, aturan tolak), berkas rahasia atau PowerShell tak terperiksa, lalu gate yang sama dengan tool Works (`tools_local.gate_request`). Setiap vonis masuk audit; audit gagal ditulis = tolak. Sesudah kartu dijawab, pemeriksaan proyek, pemetaan, dan larangan diulang; yang berubah = tolak.
* **Di dalam folder kerja atau folder izin:** `Read` jalan tanpa kartu. `Edit`, `Write`, dan perintah mengikuti gate: aturan izinkan, izin sesi, smart approval (bila dinyalakan), dan mode Auto bisa meloloskan perintah tanpa kartu. Mode Auto tidak pernah menulis berkas tanpa kartu (CLI menulis sendiri, jadi tidak ada salinan Roll back), tetapi aturan izinkan dan izin sesi bisa.
* **Di luar folder itu:** kartu akses luar folder, hanya bila fitur itu dinyalakan; selain itu ditolak. Jalur `~` dan alat yang tidak dikenal (termasuk subagen dan MCP selain `mcp__works__*`) selalu berkartu. Perintah shell ditolak bila folder kerja sesi bukan folder yang boleh ditulis. Percakapan tanpa folder kerja memakai `engine-workspace` di folder data; berkas rahasia di sana ditolak.
* **Settings proyek tidak boleh ditulis agen:** `Edit`/`Write` ke `.claude/settings*.json` ditolak, begitu juga perintah shell yang menyebut berkas itu, termasuk yang hanya membacanya.
* **Isi luar:** alat di luar daftar lokal (MCP selain `works`, subagen, tak dikenal) dan `Read`/`Edit`/`Write` atas berkas unduhan menandai giliran, dengan akibat yang sama seperti di loop Works. Hasil tool lewat listener `works` (web, MCP, skill) juga dihitung untuk gerbang tool bawaan CLI, juga sesudah mesin mengeluarkan teks (37.4b; dicatat terpisah di `run_context.outside_beside_engine`).

### Tool Works lewat MCP sesi (37.4)

* **Listener** hidup di `127.0.0.1` pada port acak, menolak peer atau `Host` bukan loopback dan permintaan ber-`Origin`. Satu token acak per sesi, hanya di memori backend dan env anak (`WORKS_MCP_TOKEN`; argv hanya memuat nama variabel). Token menentukan percakapan, argumen tool tidak; token dicabut saat sesi ditutup atau dibatalkan. Di luar giliran yang sedang jalan setiap panggilan ditolak, dan akhir giliran membatalkan yang masih jalan.
* **Yang terbuka:** tool berstatus `SELECTABLE` di `tool_registry.py` ditambah tiga tool katalog `CLI_CATALOG` (37.4b, di bawah), disaring seperti chat (kebijakan Bot, mode Plan, kemampuan yang tersedia). Tool `LOCKED` lain (antara lain vault, `open`, `propose_bot`, `propose_bot_config`, `bot_item`) dan `UNLISTED` lain tidak terdaftar dan tidak bisa dipanggil.
* **Katalog (37.4b):** `find` dan `find_skill` hanya mengembalikan nama yang bisa dipanggil atau dibuka mesin ini; tool terkunci, skill nonaktif, belum disetujui, menunggu sambungan connector, atau dilarang untuk Bot tidak muncul. Deskripsi server MCP pihak ketiga dinetralkan dan ditandai data luar. `use_tool` menjangkau tool `SELECTABLE` yang ditawarkan dan tool MCP pihak ketiga; ia diurai ke tool tujuan sebelum semua pemeriksaan (tolak, Plan, kebijakan Bot, Hard Stop, berkas rahasia, kartu, audit), jadi kartu dan audit menyebut tool tujuan. `use_tool` ke `use_tool` atau `find`, nama yang menabrak tool Works, dan server MCP browser ditolak (server browser punya jalur otomatis tanpa kartu).
* **Tool MCP pihak ketiga selalu berkartu**, juga yang ber-hint baca, di Full access, dan dengan aturan izinkan. Pemeriksaan chat biasa (pin definisi, kebijakan Bot, mode Plan) tetap berlaku.
* **Tanpa kartu** hanya `find`, `find_skill` (nama saja), dan daftar baca `tool_registry.READ_ONLY` (`web_search`, `calculate`, `read_file`, `list_dir`, `search_files`, `memory_search`, `session_search`, `use_skill`), dengan aturan yang sama seperti chat: berkas rahasia (§25), di luar folder, dan hook "ask" tetap berkartu atau ditolak.
* **Selain daftar itu selalu berkartu**, juga di Full access; aturan izinkan, izin sesi, smart approval, mode Auto, dan amplop job tidak berlaku. Larangan (aturan tolak, Plan, kebijakan Bot, blocklist, penolakan Full access, Hard Stop) tetap menang. Kartu tidak menawarkan "untuk chat ini" (kecuali akses luar folder), kedaluwarsa = tolak, dan yang dijalankan persis argumen di kartu. Dua kartu dalam satu giliran diantre.
* **Memori (`memory_save`):** `memory_save` dari mesin CLI selalu dianggap tercemar kuat (panggilannya menandai giliran itu sendiri, tanpa menunggu teks mesin), jadi aturan §27 B1 berlaku. Satu pengecualian: bila pemilik baru menyetujui kartu wajib untuk panggilan itu dan kartunya menampilkan seluruh argumen, memori langsung tersimpan dengan cakupan percakapannya. Izin itu sekali pakai, untuk argumen persis di kartu. Argumen yang dipotong kartu (lebih dari 300 karakter termasuk nama kuncinya) tetap masuk antrean Memory. `about_me_update` tidak terbuka bagi CLI.
* **Di sisi CLI**, penjaga `PreToolUse` meloloskan nama persis `mcp__works__<SELECTABLE atau CLI_CATALOG>` tanpa kartu kedua, hanya bila sesi itu punya listener yang terikat giliran; pemeriksaan proyek tetap jalan. Mode Plan menolak semua `mcp__works__*`, termasuk tool baca (gagal tertutup).
* **`Bash` di dalam CLI mewarisi token**, jadi bisa memanggil listener tanpa lewat `PreToolUse`. Yang menjaganya kartu dan larangan di sisi server: panggilan seperti itu tidak mendapat lebih dari yang bisa diminta CLI lewat jalur biasa.
* **Batal:** perintah shell dihentikan lewat `cancel_event`; tool cepat yang sudah berjalan (tulis, memori) tetap selesai dan hasilnya dibuang. `run_shell` latar yang sudah disetujui hidup melewati giliran.
* **Kebijakan Bot/Team** sama dengan chat: penurunan mode berlaku pada panggilan berikutnya (§20, audit 35.9 C3); daftar tool, skill, MCP, dan folder adalah potret awal giliran.

### Blok aturan Works (37.4b)

* Saat sesi dimulai, mesin yang mendukung instruksi tambahan menerima blok dari `agent_context/rules/transport/engine-*.md` di atas preset miliknya. Blok hanya menyebut kemampuan yang benar-benar terdaftar untuk sesi itu, tanpa rahasia, token, atau jalur. Blok adalah petunjuk, bukan penjaga: izin tetap ditegakkan listener dan `PreToolUse`.

### Percaya per folder

* Folder **belum dipercaya** bila salah satu benar: (a) `.claude/settings.json` atau `settings.local.json` memuat sesuatu selain `$schema`, `permissions`, dan `hooks` kosong (hook, `env`, `apiKeyHelper`, plugin, atau kunci lain); (b) ada berkas petunjuk (`CLAUDE.md`, `CLAUDE.local.md`, `AGENTS.md`, `.claude/CLAUDE.md`, `.claude/AGENTS.md`, `.claude/rules/`) di folder kerja atau induknya. Untuk (b) keberadaannya saja cukup; isinya tidak dibaca. Di folder seperti itu tool bawaan mati, `setting_sources` hanya `user`, dan `CLAUDE_CODE_DISABLE_CLAUDE_MDS=1`, jadi tidak satu pun berkas petunjuk dimuat, termasuk `~/.claude/CLAUDE.md` pemilik.
* **Berkas milik pemilik tidak dihitung:** berkas petunjuk yang tepat di folder profil pengguna (`%USERPROFILE%`) atau di atasnya tidak memicu pertanyaan, kecuali folder kerjanya folder profil itu sendiri. Jalur dibandingkan secara kanonik (junction, nama pendek, besar-kecil huruf). `~/.claude` juga tidak dihitung. Petunjuk di folder induk lain tetap memicu.
* Pemilik bisa mempercayai satu folder untuk satu sidik SHA-256 atas jalur kanonik folder dan isi kedua berkas settings itu (`app_settings`, kunci `engine.trusted_folders`). `PUT` dengan sidik folder lain ditolak 409. Rutenya `GET|PUT|DELETE /api/conversations/{id}/project-trust`, hanya aplikasi desktop (kanal lain 403), folder diambil dari percakapan di server, dan percaya maupun cabut masuk audit. Isi settings berubah = tidak dipercaya lagi; berkas petunjuk tidak masuk sidik. Berkas settings yang tidak terbaca, lebih dari 1 MB, atau bukan objek JSON tidak pernah bisa dipercaya.
* **Folder dipercaya dimuat Claude Code tanpa pemeriksaan isi** (keputusan pemilik, 24 Desember 2026). Risiko yang diterima: petunjuk di folder tepercaya bisa memuat berkas lain di folder itu lewat `@`, termasuk `.env`, tanpa kartu; dan isi petunjuk yang berubah, atau berkas petunjuk baru, tidak ditanya lagi. Selama tombol Trust ditawarkan, catatan kaki dialog selalu menyebut keduanya beserta skrip yang dipanggil. `.claude/rules/` tampil per berkas `.md`, paling banyak 20 lalu jumlah sisanya; penelusurannya berhenti di 1000 folder dan tidak mengulang folder asli yang sama (junction berputar).
* **Dialog menampilkan nilai `env`** dan memperingatkan variabel yang mengalihkan server, proxy, akun, sertifikat, atau program yang jalan. Yang disamarkan: nilai variabel bernama rahasia (URL: tujuannya tetap tampil) dan userinfo URL. `*_TOKENS` bernilai angka tampil. Nama berisi `HEADERS`, `COOKIE`, `BEARER`, atau `AUTH` selalu disamarkan, apa pun bentuk nilainya. Untuk nama rahasia lain, nilai yang mirip perintah tampil: sesudah spasi di kedua ujung dibuang, masih berisi spasi putih, `| ; & < >`, backtick, atau `$`. Akibatnya kata sandi di nama lain itu yang memuat karakter tersebut terlihat di dialog, yang hanya dilihat pemilik.
* **Yang tidak tampil utuh tidak bisa dipercaya:** nilai tersamar yang nama variabelnya disebut di teks setelan mana pun di kedua berkas (hook, `apiKeyHelper`, nilai `env` lain, dan seterusnya; pencocokan kata utuh tanpa membedakan huruf besar, jadi sengaja berlebihan), dengan alasan yang terbaca; nilai rahasia yang terulang di luar `env` (disamarkan; salinan rahasia di bawah 4 karakter tidak dicari), `env` yang bukan pasangan nama dan nilai, teks yang tidak bisa dikirim, atau berkas lebih dari 100.000 karakter. Karakter tersembunyi tampil sebagai kode.
* **Batas yang diterima: rujukan yang dirakit saat jalan lolos.** Contoh: `AUTH_CMD=calc.exe` dengan hook `n=AUTH_; v=${n}CMD; eval "${!v}"` atau `env | grep ^AUTH_C`. Nilainya tampil `***` dan folder tetap bisa dipercaya; perintah perakitnya tampil.
* **Batas yang diterima: nama umum membuat folder tidak bisa dipercaya.** `env` bernama `TOKEN`, `AUTH`, atau `PWD` ditambah kata yang sama di perintah mana pun (`echo refresh token done`, `git log --grep auth`, `cd "$PWD"`).
* **Cabut percaya** menutup sesi CLI menganggur di folder itu dan mematikan pohon prosesnya tanpa menjalankan `SessionEnd`. Sesi sibuk ditutup sesudah gilirannya selesai: alatnya ditolak, tetapi hook yang sudah dimuat masih bisa jalan.
* **Percaya hilang = sesi CLI lama dilupakan.** Id sesi yang memuat isi folder tepercaya ditandai (`|trusted` di `conversation_engine_sessions.work_folder`). Bila saat sesi berikutnya dimulai folder itu tidak lagi dipercaya (dicabut, settings berubah, atau temuannya hilang), atau folder kerja percakapan diganti, id itu dihapus dan CLI memulai sesi baru tanpa petunjuk lama, juga sesudah aplikasi dimulai ulang. Percakapan di Works tetap utuh; konteks CLI hilang dan chat tidak memberi catatan. Cabut lalu percaya lagi sebelum ada giliran tetap meneruskan sesi lama.
* **Folder tanpa temuan dimuat tanpa bertanya**, termasuk `permissions.allow` proyek (skill tidak jalan). Aturan izinkan itu tidak melewati penjaga `PreToolUse`.
* Status folder diperiksa sebelum setiap alat dan sesudah kartu; bila tidak lagi bersih atau dipercaya, giliran dihentikan. Sesi baru dibuat bila status atau sidiknya berubah.

### Berkas rahasia

* Nama rahasia: `.env*`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `credentials*`, `secret*`.
* `Read`, `Edit`, dan `Write` atas berkas itu selalu berkartu sekali jalan, tanpa "Allow for this chat". Perintah shell yang menyebut namanya diperlakukan sama.
* Perintah PowerShell dengan sintaks yang tidak bisa diperiksa (variabel, blok skrip, subekspresi, array, shell lain) diperlakukan seperti berkas rahasia.

### Full access dan Hard Stop

* Berkas rahasia dan PowerShell tak terperiksa **ditolak tanpa kartu**, lewat alat berkas maupun shell.
* `tool_gate` (tool Works, MCP lain, subagen, tak dikenal) tetap berkartu.
* Penolakan Full access milik tool Works berlaku: tidak keluar dari folder izin, hook yang meminta kartu ditolak, dan giliran yang membaca isi luar tidak bisa menjalankan perintah. Blocklist dan aturan tolak tetap menang.
* Hard Stop mematikan giliran CLI Full access beserta proses anaknya, juga saat kartu terbuka atau CLI masih dimulai. Sesi Full access yang menganggur ikut ditutup, karena anak yang dilepas `&` hanya mati bersama sesinya. Sejak 37.4, sesi yang memegang token tool Works juga ditutup di mode apa pun, termasuk giliran Manual yang sedang menunggu kartu.

### Kartu dan kanal

* Kartu CLI hidup di memori, untuk `desktop`, `web-remote`, `telegram`, dan `whatsapp`; proses mati = kartu hilang. Jawaban dicari lewat id kartu (uuid4), tanpa mencocokkan `conversation_id`. Tanpa "Always allow". Kedaluwarsa = tolak; jawaban di luar opsi = tolak dan hentikan. Jawaban yang ditolak (kanal, pemilik kartu, atau syarat di bawah) tidak menutup kartu.
* **Telegram dan WhatsApp:** hanya chat asal kartu (kanal dan id chat/nomor sama, sudah lolos daftar izin) yang bisa menjawab; desktop dan Web Remote tetap bisa memutuskan kartu mana pun. Lanjutan dikirim dari sesudah kartu. Kartu tidak pernah dipotong: teks sebelumnya dikirim terpisah, di WhatsApp juga bila teks itu memuat tiga backtick (membongkar blok mentah). Balasan WhatsApp yang terlambat (lebih dari 2 menit) menolak kartu dan menghentikan run.
* **Bisa disetujui dari kanal chat hanya bila tampil utuh:** perintah dan folder, atau jalur berkas, ada persis di satu pesan (3760 karakter Telegram, 3350 WhatsApp), tanpa redaksi, karakter kontrol atau tak terlihat, dan (WhatsApp) tanpa tiga backtick. Selain itu hanya bisa ditolak. Kartu alat lain (`tool_gate`) selalu hanya bisa ditolak di kanal chat, karena datanya bisa terpangkas diam-diam di lapisan sesi. Isi berkas yang ditulis tidak tampil, sama seperti di desktop.
* **Izin di luar folder** dari kartu CLI butuh dialog Windows, juga dari desktop (server memeriksa buktinya); Telegram, WhatsApp, dan Web Remote hanya bisa menolak.
* Kartu berkas rahasia atau PowerShell tak terperiksa tunduk pada aturan shell per kanal (`WORKS_TELEGRAM_EXEC`), dan tidak dibuat di percakapan yang dibuka orang lain atau dari perangkat hanya-lihat.
* **Email tidak bisa menyetujui** (lebih ketat daripada rencana 37.3, yang tidak mengatur email), begitu juga webhook dan jadwal: hanya `Read` di dalam folder yang jalan. Sisanya ditolak, atau gilirannya dihentikan.
* Giliran bukan dari pemilik (`webhook`, `email`, `scheduler`) ditolak sebelum proses CLI dimulai, sehingga hook juga tidak jalan. Lampiran belum didukung.
* Kunci API Works dan penyedia dikosongkan dari lingkungan proses CLI; login memakai milik CLI sendiri.

### Batas yang diketahui

* **Hook tingkat pengguna** (`~/.claude`) selalu ikut jalan, paralel dengan penjaga, dan bisa menulis ulang input. Yang dijalankan CLI bisa berbeda dari yang dinilai dan ditampilkan di kartu.
* **Pencocokan teks bisa dilewati.** Berkas rahasia dan `.claude/settings*.json` di perintah shell dikenali dari teksnya: variabel, wildcard, `cd .claude` lalu nama berkas, atau jalur rakitan lolos. Blocklist punya batas yang sama ([tools-and-permissions.md](../services/agent/docs/tools-and-permissions.md)). Blocklist mengenali `/c/...`, `${HOME}`, `$USERPROFILE`, `%USERPROFILE%`, `..` di jalur, `~/.`, `rd /s/q`, variabel folder sistem, `(...) |`, dan `find <akar> -delete`, tetapi `cd ~ && rm -rf .` dan `[IO.Directory]::Delete` lolos. Daftar pipa yang disaring ekstensi (`-Filter *.pyc`) tidak diblokir mutlak.
* **Isi skrip tidak diperiksa.** Perintah yang menjalankan skrip dinilai dari baris perintahnya saja.
* **Sidik percaya hanya mencakup jalur folder dan dua berkas settings.** Skrip yang dipanggil hook dan berkas petunjuk bisa berubah tanpa meminta percaya ulang; dialog mengatakannya.
* **Hook folder terpercaya adalah kode yang jalan dengan hak akun Windows pemilik**, tanpa kartu, termasuk sebelum kartu pertama. Hook yang sudah dimuat bisa masih jalan sampai sesinya ditutup.
* **Bukan sandbox.** Perintah shell tidak dikurung di folder kerja dan jalan sebagai pengguna yang sama, jadi bisa membaca apa pun yang bisa dibaca akun itu, termasuk token API lokal.
* Jalur diperiksa sebelum CLI mengeksekusi; targetnya bisa berubah di antaranya.
* `cat` atas berkas unduhan lewat shell tidak menandai giliran. Hook `PreToolUse` milik Works (`tool_hooks`) tidak dijalankan untuk alat CLI.
* **Web Remote tidak mendapat baris pemberitahuan** saat tool mati di folder yang belum dipercaya, dan tidak bisa mempercayai folder. Draf "New chat" belum punya percakapan, jadi dialog percaya baru muncul sesudah percakapan ada.
* Di luar Windows hanya proses CLI yang dimatikan, bukan anaknya.

## 22. Baca dan pantau berkas untuk tab pratinjau (Fase 34.18a, PB-1 sampai PB-5)

Rancangan: [design/rencana-pratinjau-berkas-tab.md](design/rencana-pratinjau-berkas-tab.md) §6. Kontrak IPC: [ARCHITECTURE.md](ARCHITECTURE.md) §15.2.

* **IPC di bagian ini hanya membaca** (tulis ada di §24). Pengirim harus frame utama jendela utama Works; tab browser, popout side chat, dan subframe ditolak.
* **Urutan pemeriksaan:** teks jalur (hanya huruf drive; UNC, `\\?\`, jalur perangkat, nama khusus Windows, dan aliran `::$DATA` ditolak), target tiap symlink/junction (UNC ditolak sebelum diikuti), `realpath`, keputusan backend atas jalur nyata, lalu baca dari satu handle. Identitas handle dicocokkan dengan jalur yang diperiksa; berkas yang ditukar ditolak (`changed`). Backend tidak menjawab = tolak.
* **Izin:** di dalam folder izin atau folder kerja percakapan terbuka langsung. Di luar itu hanya berkas yang dipilih pemilik lewat dialog; izinnya untuk jalur nyata berkas itu saja (`desktop/file-preview-grants.json` di folder data, maks 500). Berkas izin itu tidak bisa diisi lewat IPC, tetapi folder izin dan folder kerja percakapan bisa ditambah oleh UI lewat API yang sudah ada.
* **Selalu ditolak:** `forbidden_reason` (rahasia seperti `.env` dan kunci, data Works, profil browser, folder sistem), juga untuk berkas yang sudah dipilih, dan juga bila berkas pilihan diganti tautan ke sana.
* **Batas:** 50 MB (Office 25 MB, lihat tabel di bawah); 32 pemantau sekaligus (polling 500 ms); izin diperiksa ulang pada setiap pembacaan; pemantau dilepas saat tab ditutup (`unwatch`), jendela ditutup, atau halaman dimuat ulang. Biner (byte NUL di 8 KB pertama) tidak dikirim isinya.
* **Penambahan akar oleh UI yang disusupi (audit T1):** ditutup di backend oleh §23. Folder izin dan folder kerja baru butuh bukti konfirmasi Windows. Jalan yang masih terbuka ada di §23.
* **Batas yang diketahui:** `forbidden_reason` berbasis nama dan lokasi, jadi hardlink berkas rahasia dengan nama lain di folder izin tidak dikenali. Drive jaringan terpetakan ditolak sebelum jalurnya disentuh, lewat pemeriksaan teks backend (§28); bila backend mati, pemeriksaan itu dilewati agar Save As tetap jalan, jadi share sempat disentuh sebelum permintaan ditolak. Tautan ke volume tanpa huruf drive ditolak.

### Byte gambar, PDF, dan Office (34.18b-2)

Kode: `apps/desktop/src/file-media.mjs`. Semua aturan akses di atas tetap berlaku.

* **Byte yang dikirim:** hanya PNG, JPEG, GIF, WebP, AVIF, BMP, PDF, DOCX, XLSX, dan PPTX. Biner lain tidak dikirim isinya.
* **Cara menentukan jenis:** ekstensi jalur nyata DAN isi. Gambar dan PDF dicocokkan tanda awal berkasnya; Office harus zip yang memuat bagian utamanya (`word/document.xml`, `xl/workbook.xml`, `ppt/presentation.xml`). Tidak cocok = tanpa byte, dan tidak dikirim sebagai teks, jadi `.env` yang diganti nama menjadi `.png` tidak terbaca.

| Hal | Batas |
|---|---|
| Gambar dan PDF (ukuran berkas) | 50 MB |
| Word, Excel, PowerPoint (ukuran berkas) | 25 MB |
| Gambar (lebar x tinggi menurut header) | 120 megapiksel |
| Isi zip setelah mengembang | 200 MB, 5000 entri |
| Word: `word/document.xml` | 2 MB |
| Excel: XML lembar + `sharedStrings.xml` | 6 MB |
| PowerPoint: XML slide | 2 MB |

* **Zip dan XML:** diperiksa di proses utama sebelum renderer menerima byte. Ditolak: zip64, data di depan arsip, metode selain 0/8, entri di luar berkas, jumlah entri yang tidak cocok dengan central directory, nama entri yang berbeda antara local header, central directory, dan extra field Unicode, serta total byte terkompresi yang melebihi panjang berkas (entri bertumpuk). Ukuran mengembang dihitung dengan benar-benar mengembangkan tiap entri (yang terbesar antara itu dan angka di header), karena header bisa berbohong.
* **GIF dan Word:** batas piksel GIF memakai gabungan logical screen dan tiap frame berikut posisinya. Zip Office dengan nama entri `.`, `..`, `//`, UTF-8 tidak sah, atau extra field 0x7075 yang terpotong ditolak. Tautan di pratinjau Word tidak punya `href`, jadi tidak bisa diklik.
* **Batas yang diketahui:** batas XML dan piksel hanya mencegah jendela beku. Bagian XML yang diganti nama atau header gambar yang tidak lazim melewatinya; batas ukuran berkas dan zip tetap berlaku.
* **Tampilan:** Word di iframe `sandbox=""` dengan CSP `default-src 'none'`; sumber dari internet tidak diambil dan rumus Excel tidak dihitung (`office-preview.test.ts`).
* **Cabut izin:** "Stop showing this file" (hanya untuk berkas pilihan dialog) memanggil `file:revoke`. IPC itu hanya menghapus jalur dari daftar izin, tidak pernah menambah; pembacaan berikutnya ditolak.
* **Temuan PDF** (diuji di Electron, iframe URL blob, CSP aplikasi): JavaScript dalam PDF tidak berjalan dan membuka berkas tidak memunculkan dialog atau navigasi. Klik tautan `http` meminta jendela utama berpindah; `will-navigate` membatalkannya dan hanya meneruskan `https://` ke browser sistem. Jadi satu klik pemilik pada tautan `https://` di PDF membuka browser. Klik tautan `file:` tidak menghasilkan navigasi. PDF rusak menampilkan pesan bawaan penampil.

## 23. Konfirmasi Windows untuk akses folder (keputusan pemilik 24 Desember 2026)

Alasan: skrip di dalam UI memegang token lokal yang sama dengan UI, sehingga bisa menambah folder sendiri lalu membaca isinya.

**Cakupan klaim:** dialog melindungi penambahan folder dan persetujuan kartu akses luar folder. Ia **bukan** pertahanan terhadap UI yang sudah dikuasai penyerang: jalan lain di bawah "Batas" tetap bisa menjalankan perintah sebagai pengguna.

* **Yang butuh bukti:** baris folder izin baru (juga bila di dalam induk yang diizinkan, karena tetap berlaku sesudah induknya dicabut), akses yang naik ke `readwrite`, folder kerja atau worktree di luar folder izin `readwrite`. Mencabut dan menurunkan akses tidak butuh bukti.
* **Bukti:** HMAC-SHA256 atas jenis, akses, jalur akhir kanonik, id percakapan, masa berlaku, dan nonce. Sekali pakai, berlaku paling lama 120 detik. Kunci `WORKS_FOLDER_CONFIRM_SECRET` hanya dipegang proses utama dan backend; backend menghapusnya dari environment saat start.
* **Alur desktop** (`apps/desktop/src/folder-confirm.mjs`): UI hanya mengirim jenis, jalur, dan akses lewat IPC `desktop:grant-folder`. Proses utama menanyakan jalur akhir ke backend, menampilkan dialog Windows (tombol bawaan Cancel; akses disebut; karakter kendali, bidi, dan tak terlihat ditampilkan sebagai `<U+XXXX>`; jalur lebih dari 600 karakter tampil ditolak agar tidak terpotong), memeriksa ulang jalur sesudah dijawab, lalu sendiri memanggil backend. Bukti dan rahasia tidak pernah sampai ke renderer. Satu dialog pada satu waktu; sesudah Cancel ada jeda 5 detik yang berlipat sampai 60 detik.
* **Rahasia:** dibuat baru tiap proses backend, tidak ditaruh di `process.env` proses utama, dan dibuang dari environment backend sebelum proses anak apa pun dibuat.
* **Selalu ditolak:** UNC, akar drive, folder pengguna dan induknya, folder Windows, folder data Works, dan jalur berisi karakter kendali atau bidi. Junction dan nama pendek diselesaikan dulu. Hasil tercatat di audit.
* **Tes dan pengembangan:** tanpa rahasia, hanya `WORKS_DISABLE_LOCAL_ACCESS` yang melewati konfirmasi.
* **Pulihan cadangan dan database rusak:** izin hasil pulihan yang tidak sedang berlaku dibuang atau disempitkan; pemilik diberi tahu folder mana. Database rusak yang tidak terbaca berarti tidak ada folder yang dihidupkan lagi.
* **Amplop jadwal:** folder baru atau yang diperlebar harus di dalam folder izin. Jadwal lama dengan folder luar tetap memakainya sampai folder itu diubah (juga sesudah disetujui ulang untuk perubahan lain). Folder yang dicabut atau dipersempit dibuang dari semua amplop yang terkena, lama maupun baru; jadwal itu harus disetujui lagi dan pemilik diberi notifikasi. Persetujuan sesudah gerbang (awalan `g:` pada `envelope_hash`) juga disaring saat dijalankan. Yang tidak tertangkap: folder yang dicabut **sebelum** pembaruan ini dan masih tercantum di jadwal lama. Akibatnya, "Add to job permissions" tidak lagi menawarkan folder di luar folder izin. Folder luar lama itu juga ikut ke instruksi baru bila instruksi jadwal diubah lalu disetujui ulang lewat API, termasuk oleh skrip UI.

### Kartu akses di luar folder izin

Skrip UI memegang token yang sama dengan UI, jadi tanpa gerbang ini ia bisa menjawab sendiri kartunya.

* **Aturan:** backend menolak jawaban setuju dengan 403 `desktop_confirmation_required`; kartu tetap menunggu. Persetujuan butuh bukti sekali pakai dari proses utama sesudah dialog Windows dijawab Allow. Cancel tidak mengirim jawaban apa pun. Menolak (Deny) tidak butuh bukti.
* **Isi dialog:** SEMUA jalur di luar folder izin beserta jumlahnya (`move_files`: tiap pasangan yang salah satu sisinya di luar), lalu jumlah jalur di dalam. Lebih dari 10 jalur luar ditolak (400 `too_many_outside_paths`, pesan menyuruh membagi tindakan); teks lebih dari 30 baris juga ditolak. Tidak pernah ditampilkan sebagian. `move_files` dan `apply_patch` dengan lebih dari 10 jalur luar ditolak sebelum kartu dibuat. Izin yang dicabut sesudah dialog, sehingga ada jalur luar yang tidak ditampilkan, menggagalkan seluruh tindakan. Spasi beruntun tampil sebagai `<U+0020>`; baris sambungan jalur panjang diawali `↳`.
* **Tempat menyetujui:** hanya aplikasi desktop. Web Remote, Inbox, Telegram, WhatsApp, dan email hanya bisa menolak (email tidak bisa menjawab kartu).

### Batas

* Konfirmasi ini **tidak** melindungi kartu shell, mode Auto, mode Full access, atau tab terminal. UI yang disusupi masih bisa memakai jalan itu untuk menjangkau berkas di luar folder izin.
* **Server MCP stdio:** `POST /api/mcp/servers` (perintah bebas) lalu `.../approve` hanya butuh token lokal, tanpa dialog Windows. Skrip UI bisa menjalankan program sebagai pengguna, termasuk menulis `allowed_folders` langsung di `works.db`.
* **Run code:** `decision: "allow"` dikirim renderer (`apps/desktop/src/code-run.mjs`), tanpa dialog Windows, jadi skrip UI bisa menjalankan PowerShell atau Python sebagai pengguna.
* Kedua jalan di atas sudah ada sebelum gerbang ini dan setara dengan tab terminal, yang juga bisa dipakai skrip UI.
* Mencabut folder induk tidak mengosongkan folder kerja percakapan di dalamnya.
* Cadangan yang dipulihkan membawa pengaturan izin lain (mode, aturan) apa adanya. Folder amplop jadwal yang tidak diizinkan dan tidak ada di jadwal itu sebelum dipulihkan dibuang.
* Konteks Bot: bila folder dicabut di tengah giliran, kebijakan Bot yang usang masih bisa memunculkan kartu `write_file` biasa (tanpa `desktop_only`). Eksekusinya tetap ditolak `permission_denied`, jadi masalahnya hanya tampilan: pemilik melihat kartu yang tidak akan berhasil.

## 24. Simpan aman .docx, .xlsx, .csv (Fase 34.19c)

Rancangan: [design/rencana-fase-34-19c-simpan-aman.md](design/rencana-fase-34-19c-simpan-aman.md). Kode: `apps/desktop/src/file-save.mjs`. Belum ada tombol UI.

* **Penulisan hanya di proses utama.** Tidak ada rute backend yang menulis berkas pengguna, tidak ada rute remote, tidak ada tool agen.
* **Izin tulis:** hanya `file:edit` yang menerima jalur; ia memberi id di memori, dan `file:save`, `file:save-copy`, `file:versions`, `file:restore` hanya menerima id. Folder izin `readwrite` atau folder kerja percakapan langsung; selain itu (folder baca saja, berkas pilihan dialog) perlu dialog Windows. Izin baca tidak pernah cukup.
* **Selalu ditolak untuk tulis:** semua yang ditolak §22, ditambah jalur terlindungi (`is_protected`). `.docm`, `.xlsm`, proyek VBA, dan tanda tangan digital hanya bisa dilihat.
* **Urutan simpan:** periksa jalur dan izin, hash disk = hash saat dibuka, coba buka tulis, cadangan (hash = hash disk), berkas sementara di folder sama, `fsync`, periksa lagi, `rename`. Tanpa cadangan tidak ada penimpaan.
* **Cadangan:** `checkpoints` dengan `tool="file_save"`, tanpa percakapan (30 hari / 2 GB). Rute `POST /api/checkpoints/file-backup|file-versions|file-version` butuh bukti HMAC proses utama: jenis `file_save`, terikat pada jalur, sekali pakai. Versi hanya bisa dibuka untuk jalurnya sendiri.
* **Rollback umum tidak menyentuhnya:** `restore`, `diff`, dan `content` di `/api/checkpoints` menolak baris `file_save`, karena rute itu tidak meminta bukti.
* **Batas yang diketahui:** penolakan ACL tampil sebagai `locked`; ada celah beberapa milidetik antara pemeriksaan hash terakhir dan `rename`.

### Save a copy saat layanan Works mati (keputusan pemilik 25 Desember 2026)

* **Kapan:** hanya bila proses utama melihat proses backend sudah keluar (`exitInfo`). Backend hidup tetapi lambat, menolak, atau galat tetap ditolak. Halaman tidak bisa mengaku backend mati.
* **Yang dilewati:** hanya `writeDecision`, yaitu daftar folder terlarang milik backend (termasuk jalur terlarang §22 yang hanya diketahui backend). Tujuan dipilih pemilik sendiri lewat jendela simpan Windows.
* **Hanya berkas baru:** tujuan yang sudah ada ditolak walau pemilik menekan ganti di jendela Windows; dibuat dengan `wx`. Gagal menulis = berkas buatan sendiri dihapus.
* **Tetap berlaku:** folder data Works, alamat jaringan, symlink/junction, ekstensi sama, pemeriksaan isi, batas ukuran, hanya bingkai utama.
* **Tetap ditolak:** Save, Overwrite, Restore, dan daftar versi. Tab tetap "belum disimpan" untuk berkas asli.
* **Catatan:** satu baris di `desktop.log` tanpa nama berkas atau isi. Tidak ada audit susulan saat backend hidup lagi.

## 25. Berkas rahasia pada tool Works (keputusan pemilik 25 Desember 2026)

Berlaku untuk tool Works, baik dipanggil model lewat API maupun oleh mesin CLI lewat MCP sesi (§21). Alat bawaan mesin CLI punya aturannya sendiri (§21) dan memakai aturan nama yang sama.

* **Nama rahasia** (`permissions.is_secret_filename`): `.env*`, `*.pem`, `*.key`, `*.pfx`, `*.p12`, `id_rsa*`, `id_ed25519*`, `credentials*`, `secret*` (kecuali `secretar*`). Titik atau spasi ekor, `:stream`, dan tujuan symlink ikut dinilai.
* **Kartu `secret_file_access`:** sekali jalan, di SEMUA mode termasuk Full access, tanpa "selalu izinkan". Menyebut nama berkas, tidak pernah isinya.
* **Yang berkartu:** `read_file`, `view_image`, `edit`, `apply_patch`, `move_files`, `run_shell` yang menyebut namanya, `write_file` yang **menimpa** berkas rahasia yang sudah ada (berkas baru ikut izin tulis biasa), serta browser Works: `browser_file_upload`, `browser_drop`, dan alamat `file:` (`browser_navigate`, `browser_tabs` `new`).
* **Ditolak tanpa kartu:** jadwal, webhook, email, subagen, amplop izin, percakapan yang dibuka orang lain, perangkat hanya-lihat, dan Hard Stop (`secret_file_needs_owner`). Kebijakan Bot, mode Plan, blocklist, dan aturan tolak menang atas kartu. Di luar folder izin, berkas rahasia selalu ditolak.
* **Tanpa kartu dan tanpa isi:** `search_files` melewati isinya (`skipped_secret_files`), `send_message` menolak mengirimnya, `execute_code` lewat RPC mendapat `secret_file`, pembelajaran dari folder dan `bot_look_around` melewatinya. Halaman browser yang ternyata berkas rahasia lokal (mis. diklik dari daftar folder `file:`, atau dibaca lagi sesudah kartu) tidak ditampilkan (`secret_file`).

### Batas yang diketahui

Jalur berikut bisa membaca atau mengirim isi berkas rahasia tanpa kartu `secret_file_access`, karena tidak bisa diperiksa:

* **`run_shell`:** hanya teks perintah yang dicocokkan. Nama yang dirakit saat berjalan (variabel, wildcard, `type .e*`), arsip atau salinan seluruh folder, dan skrip yang membaca berkas itu lolos.
* **`execute_code`:** kode yang membuka berkas langsung (bukan lewat RPC) tidak diperiksa. Penjaganya hanya kartu `execute_code`.
* **`coding_agent`:** agent eksternal membaca apa pun yang dijangkau akun Windows. Penjaganya hanya kartu awal.
* **MCP pihak ketiga:** argumennya tidak punya arti baku bagi Works; tool baca-saja tepercaya jalan tanpa kartu. `browser_run_code_unsafe` dan `browser_evaluate` sama: kodenya tidak diperiksa.
* **Tautan keras** berkas rahasia dengan nama biasa tidak dikenali.
* **`open_file`** membuka lampiran yang diunggah pemilik sendiri ke chat itu; unggahan dianggap izin.
* **Kartu `edit`, `apply_patch`, dan `write_file`** hanya menyebut nama, tanpa diff: pemilik tidak melihat isi yang disetujui.

Skrip skill (`run_skill_script`) dan tool buatan (`run_tool`) jalan di kontainer tanpa folder pengguna.

## 26. Cakupan Team dan Bot pada pekerjaan tanpa pemilik (Fase 35.9)

Jadwal, auto-continue, webhook, workflow, dan `/bg` memakai Team dan Bot asalnya.

* **Team atau Bot yang mati** (`team_runtime.scope_error`: diarsipkan, dihapus, atau Bot pindah Team): pekerjaan tidak dijalankan, juga tidak dialihkan ke asisten umum.
  * Jadwal: run `skipped` berisi alasan, satu notifikasi `failed` per alasan, lalu maju ke waktu berikutnya tanpa mengejar yang terlewat. Jadwal sekali jalan selesai. Run now mencatat hal yang sama.
  * Auto-continue: tugas ditutup `superseded` dengan kode alasan.
  * Webhook menjawab `503` dan workflow `409`, dengan kode alasan. `/bg` menjawab `409`.
* **Galat satu jadwal atau satu tugas auto-continue** tidak menahan yang lain.
* **Anggaran:** auto-continue dan `/bg` memeriksa anggaran global, Team, dan Bot percakapan asal. Auto-continue yang tertahan menunggu, lalu kedaluwarsa sesudah 24 jam.
* **`/bg` dari chat Team atau Bot** berjalan sebagai Team dan Bot itu (kebijakan, folder, alat, mode, SOUL, memori). Chat biasa tidak berubah. Hasil `/bg` dan `delegate` latar disimpan di percakapan bercakupan sama.
* **Batas yang diketahui:** baris jadwal dengan `envelope` rusak hanya dicatat di log, tanpa run atau notifikasi. Auto-continue yang tertahan anggaran menempati slot klaim (10 per tick).

## 27. Injeksi prompt, teks tersembunyi, dan ekspor templat (Fase 35.9 B, B1 sampai B5)

Temuan: [status/audit-35-9-b.md](status/audit-35-9-b.md).

* **Tulis memori pada giliran tercemar kuat (B1):** `memory_save` masuk antrean persetujuan pemilik (`pending_owner_approval`), kecuali sudah disetujui utuh lewat kartu wajib mesin CLI (§21); `about_me_update` ditolak `untrusted_source`.
* **Taint subagen (B2):** taint kuat anak naik ke giliran induk (`run_context.merge_taint`, yang kuat tidak tertimpa yang lemah), jadi bacaan web lewat `delegate` memaksa kartu yang sama seperti bacaan langsung. Hasil pekerjaan latar yang tercemar ditandai `background_untrusted`.
* **Teks tersembunyi (B3):** nama Bot, `role_tag`, nama Team, dan butir daftar menolak semua karakter Cc/Cf/Co/Cs. Teks panjang (`soul`, `description`, `reason`) boleh baris baru, tab, ZWNJ, ZWJ, LRM, RLM, ALM; pengatur bidi dan karakter tag ditolak (emoji bendera subdivisi ikut ditolak).
* **Model pekerjaan latar (B4):** look around dan memory upkeep memakai peran `light`, bukan model Bot. Memori Bot (dan untuk look around, isi berkas folder Team) terkirim ke penyedia peran itu; kedua kartu menyebut nama modelnya.
* **Ekspor templat (B5):** token bot Telegram dan sandi di alamat ikut disensor. Selebihnya SOUL ditulis apa adanya, dan keterangan tombol Export menyebutnya.
* **Batas yang diketahui:** rahasia tanpa pola yang dikenal tetap terbawa ekspor; hasil `session_search` hanya bertanda `sessions`, bukan taint kuat; tanda `untrusted` dari hasil latar hilang setelah pesannya keluar dari jendela riwayat.

## 28. Ejaan lain untuk jalur yang sama (keputusan pemilik 26 Desember 2026)

Celah: `\\?\C:\...`, `\??\`, `\\localhost\C$\...`, dan `\\127.0.0.1\C$\...` lolos dari larangan jalur, sehingga folder terlarang jatuh menjadi kartu "di luar folder". Di mode Full access panggilan itu sudah ditolak (kartu luar folder tidak dijalankan), jadi tidak ada baca atau tulis tanpa kartu.

`store/audit.real_path` menyamakan ejaan sebelum semua pemeriksaan, hanya dengan olah teks untuk bagian jaringan:

* `\\?\`, `\\.\`, `\??\` diikuti `X:\` atau `UNC\` menjadi bentuk biasa.
* UNC ke komputer ini (localhost, `*.localhost`, 127.x, `::1`, `0.0.0.0`, nama dan alamat sendiri): `X$` menjadi `X:\`, `admin$` menjadi `SystemRoot`. `\\wsl$\<distro>\mnt\<x>` menjadi `X:\`.
* Ditolak: jalur perangkat (`PhysicalDrive`, `GLOBALROOT`, `Volume{...}`, pipe), share lain milik komputer ini, UNC tanpa nama host (tiga garis miring), dan jalur yang tidak bisa diselesaikan (`OSError`).
* Resolusi jalur tetap (daftar terlindung dan terlarang) diingat per proses, kuncinya jalur absolut, sehingga `WORKS_DATA_DIR` atau folder rumah yang berubah menghasilkan kunci baru.
* Folder izin, folder amplop jadwal, dan salinan izin saat pemulihan yang tersimpan dengan ejaan lama dikenali sebagai ejaan biasa.

### Komputer lain di jaringan (keputusan pemilik 29 Desember 2026)

Celah: `realpath`, `stat`, dan `exists` pada UNC membuka SMB atau WebDAV sebelum kartu izin muncul, jadi server jahat bisa menerima autentikasi Windows (NTLM).

Aturan: Works tidak menghubungi komputer lain sebelum kartunya disetujui.

* `real_path` menyamakan UNC, drive terpetakan, dan symlink atau junction lokal yang menuju jaringan hanya dengan olah teks, tabel drive Windows, dan pembacaan tautan di disk lokal.
* Pemeriksaan yang butuh berkas (identitas folder kode Works, isi `move_files`, nama asli berkas rahasia) ditunda sampai disetujui (`permissions.uncontacted`).
* Kartu luar folder menyebut "another computer on the network"; setelah disetujui, akses berjalan sekali. Di Full access, jadwal, dan kanal tetap ditolak, tanpa kontak.
* Folder kerja baru dan folder izin baru yang berupa tautan ke share ditolak tanpa kontak. Folder jaringan yang sudah tersimpan di daftar folder izin tetap bekerja seperti sebelumnya.

### Batas yang diketahui

* Works tidak bisa mencegah perintah shell yang sudah disetujui pemilik, atau yang boleh jalan tanpa kartu, menghubungi komputer mana pun.
* Symlink dan nama 8.3 di sisi server tidak diurai sebelum persetujuan; larangan berbasis nama hanya melihat ejaan yang diminta.
* Sebelum persetujuan, pemeriksaan identitas folder kode Works dilewati untuk jalur jaringan. Bila komputer ini disebut dengan nama yang tidak dikenali Works, hasilnya kartu, bukan penolakan; tool Works memeriksa ulang sesudah disetujui, kartu engine CLI tidak.
* Daftar checkpoint menandai berkas di jaringan sebagai "changed" tanpa melihatnya.
* Nama lain untuk komputer ini lewat DNS atau berkas `hosts` tidak dikenali (butuh kueri jaringan).
* Alamat IP sendiri dibaca sekali per proses.
* Folder yang dipasang dari volume tanpa huruf drive (hasil `realpath` berbentuk `\\?\Volume{...}`) kini ditolak.
* Junction yang dibuat tepat pada jalur tetap (terlindung atau terlarang) sesudah pemakaian pertama baru terlihat sesudah restart.
* `run_shell` tidak punya pagar jalur sama sekali; bukan soal ejaan.
