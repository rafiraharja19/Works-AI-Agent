# Status: Perbaikan Picker Google Drive (`fix-picker-drive-modal`)

- Status: selesai (sebelumnya: **selesai (merge ke main)**; ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-12-01 (worker Orca Works Debugger, Antigravity)
- Branch / worktree: `fix-picker-drive-modal` di `D:\Works-AI-Agent\fix-picker-drive-modal`
- Keputusan pemilik (item 48, 2026-12-01): **Opsi A** — Picker di browser sistem sebagai jalur resmi (ADR §10 D-1 b1 / perilaku 25d.5), dengan pesan jelas di halaman loopback dan UI Works; hapus modal Picker 25d.5b secara bersih; perbaiki bug berkas terpilih tidak sampai ke composer; R-1 persempit CSP.
- Rujukan: `docs/status/fase-25d-5.md`, `docs/status/fase-25d-5b.md`, `docs/status/audit-fase-25d.md` (S-2a, R-1), `docs/ARCHITECTURE.md` §10 (ADR D-1), `docs/design/rencana-fase-25d.md`.

## 1. Gejala (uji live pemilik, Electron dari `main` terbaru)
1. Attach > Google Drive membuka jendela modal "Works: Google Drive" (`apps/desktop/src/drive-picker.mjs`, #803). Isi modal adalah halaman Google **"Sign in to your Google Account / You must sign in to access this content"** dengan tombol **Sign in**.
2. Saat pemilik menekan **Sign in**, halaman Picker (`https://docs.google.com/picker?protocol=gadgets&origin=http://127.0.0.1:<port>&oauth_token=...`) terbuka di browser sistem (Edge), memuat daftar berkas Drive dengan benar, **tetapi saat berkas dipilih dan ditekan Select, berkas tidak terkirim ke composer chat Works**.

## 2. Hasil Audit & Bukti Empiris (Electron 44.9.2 / Chromium 152, UA asli)
Bukti tersimpan di `docs/status/komparasi/bukti/fix-picker-drive-modal/`:
- `audit-report.json` — catatan lengkap request jaringan, header respons (`Content-Security-Policy`, `X-Frame-Options`), `will-frame-navigate`, `console-message`, dan daftar host per `resourceType`.
- `audit-1-modal-signin.png` — jendela modal Electron memuat halaman loopback + iframe `https://docs.google.com/picker?...` (tanpa error CSP).
- `audit-2-accounts-google-in-electron.png` — navigasi langsung ke `https://accounts.google.com/ServiceLogin?service=wise&continue=https%3A%2F%2Fdocs.google.com%2Fpicker` di `BrowserWindow` Electron (redirect ke `flowName=WebLiteSignIn`).
- `audit-3-accounts-google-after-next.png` — hasil submit email di `accounts.google.com` pada Electron UA asli (`Chrome/152.0.7977.167 Electron/44.9.2`): langsung diturunkan ke tantangan CAPTCHA (*"Type the text you hear or see"*).
- `r1-csp-verify.json` — bukti Electron bahwa CSP baru tanpa `*.google.com` tetap memuat `apis.google.com/js/api.js`, `gapi.load('picker')`, dan iframe `https://docs.google.com/picker` dengan `0` galat CSP.

### Evaluasi Hipotesis Modal (25d.5b)
1. **(a) Partisi modal tanpa cookie Google — TERBUKTI.** `partition: "works-drive-picker"` adalah sesi memori kosong tanpa cookie Google. Meski `oauth_token` sah, iframe `docs.google.com/picker` tetap mensyaratkan cookie sesi Google aktif sehingga menampilkan layar Sign-in.
2. **(b) `setWindowOpenHandler` meneruskan popup ke Edge — TERBUKTI.** Klik **Sign in** di iframe memicu `window.open` ke `https://docs.google.com/picker?...`; `drive-picker.mjs:66-69` langsung memanggil `shell.openExternal(target)` dan mengembalikan `{ action: "deny" }`.
3. **(c) CSP / `X-Frame-Options` — TERBUKTI SEBAGIAN.** CSP tidak menghalangi iframe Picker (0 galat CSP), tetapi `accounts.google.com/v3/signin/identifier` mengirim `X-Frame-Options: DENY` sehingga login tidak bisa berjalan di dalam iframe.
4. **(d) Google memblokir sign-in di browser tertanam — TERBUKTI.** Dengan UA asli Electron tanpa pemalsuan, `accounts.google.com/ServiceLogin` menurunkan sesi ke `flowName=WebLiteSignIn` + CAPTCHA (*"Type the text you hear or see"*), selaras kebijakan RFC 8252 Google; cookie Edge tidak dapat dibagikan secara sah ke Electron.

### Akar Masalah Berkas Terpilih Tidak Sampai ke Composer
1. **Penyebab langsung pada uji live (tab lepas tanpa induk loopback):** Karena tombol Sign in pada modal 25d.5b membuka `https://docs.google.com/picker?...` langsung sebagai tab top-level di Edge (bukan `http://127.0.0.1:<port>/picker?n=<nonce>`), tidak ada halaman induk loopback, `picker.js`, `setCallback`, maupun `POST /result`. Klik **Select** di tab lepas itu tidak punya `window.parent` untuk mengirim hasil ke Works.
2. **Ketidakcocokan nama field backend vs frontend (`mime_type`/`size` vs `mimeType`/`sizeBytes`):** `services/agent/drive_picker.py:_clean_docs()` mengembalikan `{"id", "name", "mime_type", "size"}` (snake_case), sedangkan `apps/ui/src/lib/files/google/picker.ts` membaca `file.mimeType` dan `file.sizeBytes` (camelCase) sehingga metadata `mimeType`/`sizeBytes` dari hasil poll selalu kosong/hilang (sebelumnya tertutup karena mock tes memakai camelCase).
3. **Origin eksplisit & galat muat `gapi` di `_PAGE_JS`:** `PickerBuilder` sebelumnya tidak menyetel `.setOrigin(location.origin)` secara eksplisit untuk handshake `postMessage` pada port loopback acak, dan bila `apis.google.com/js/api.js` gagal dimuat (`typeof gapi === 'undefined'`), halaman tidak mengirim `POST /result {action: 'error'}` sehingga polling Works menggantung hingga timeout 300 detik.

## 3. Perubahan (Keputusan Pemilik: Opsi A + Perbaikan Bug + R-1)
1. **Kembalikan ke browser sistem & hapus modal 25d.5b secara bersih:**
   - `apps/desktop/src/drive-picker.mjs`: disederhanakan hanya menyisakan fungsi murni `isDrivePickerUrl` dan `shouldOpenExternally` (kode jendela modal `createDrivePickerWindows`, `isPickerNavigationAllowed`, `pickerSessionOf` dihapus).
   - `apps/desktop/src/main.mjs`: `setWindowOpenHandler` (jendela utama dan side chat) meneruskan URL Picker loopback langsung ke browser sistem lewat `shell.openExternal(url)`.
   - `apps/desktop/test/drive-picker.test.mjs`: diperbarui menguji `isDrivePickerUrl` dan `shouldOpenExternally`.
   - `apps/desktop/test/25d-5b-picker-modal.mjs`: dihapus.
   - Dokumen (`docs/status/fase-25d-5b.md`, `docs/design/rencana-fase-25d.md`, `docs/ARCHITECTURE.md` §10.5, `docs/security-model.md`, `docs/status/audit-fase-25d.md`, `docs/PLAN.md`, `docs/design/works-design.md` Lampiran A §11): menandai 25d.5b digantikan oleh `fix-picker-drive-modal` (D-1 b1) tanpa menghapus riwayat.
2. **Perbaikan jalur berkas terpilih ke composer + pesan UI jelas:**
   - `apps/ui/src/lib/files/google/picker.ts`: membaca `file.mime_type ?? file.mimeType ?? ""` dan `file.size ?? file.sizeBytes ?? undefined`; menampilkan pesan `notify.action(...)` saat Picker dibuka di browser (*"Google Drive Picker opened in your browser. Select files there, then return to Works."* / versi folder).
   - `services/agent/drive_picker.py`: menambahkan `.setOrigin(location.origin)` pada `PickerBuilder`, mengirim `POST /result {action: 'error'}` bila `gapi` gagal dimuat, serta memperjelas tampilan & teks panduan halaman loopback (*"Choose in Google Drive. When finished, return to Works."* / *"Done. Your selection has been sent to Works. You can close this tab and return to Works."*).
   - Tes regresi di `apps/ui/src/lib/files/google/drive-25d5.test.ts` (payload snake_case persis output `drive_picker.py` + verifikasi toast browser) dan `services/agent/test_google_drive_25d5.py` (`.setOrigin(location.origin)`, guard `typeof gapi === 'undefined'`).
3. **R-1 Penyempitan CSP (`services/agent/drive_picker.py`):**
   - Menghapus seluruh wildcard `https://*.google.com` menjadi host eksplisit (`script-src 'self' https://apis.google.com https://docs.google.com https://*.gstatic.com`, `style-src 'unsafe-inline' https://*.gstatic.com https://docs.google.com https://apis.google.com`, `frame-src https://docs.google.com https://apis.google.com`, `connect-src 'self' https://docs.google.com https://apis.google.com https://*.googleapis.com`).
   - Terverifikasi di `test_google_drive_25d5.py` dan uji Electron nyata (`r1-csp-verify.json`: 0 galat CSP, iframe `https://docs.google.com/picker` termuat).

## 4. Hasil Pengujian
- Backend: `test_google_drive_25d5.py` + `test_docs_sync.py` — **23/23 lulus**.
- Desktop unit: `npm test -w @works/desktop` — **91/91 lulus** (termasuk `drive-picker.test.mjs`).
- UI: `npm run typecheck -w @works/ui` lulus, `npm run lint -w @works/ui` lulus, `vitest run src/lib/files/google/drive-25d5.test.ts` — **11/11 lulus**.
- Electron nyata: verifikasi R-1 CSP (`r1-csp-verify.json`) — **0 galat CSP**, iframe `https://docs.google.com/picker` termuat.
