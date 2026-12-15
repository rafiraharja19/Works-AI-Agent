# Rencana dan draf ADR: Computer Use (R.4) dan kendali agen di tab browser

Status: **draf, keputusan pemilik 2026-12-15** (CU-1, CU-2, BT-3, CU-8 dipilih pemilik; butir lain mengikuti usulan draf). Asal: butir I5 catatan pemilik "Daftar Prompt PLAN (Audited)" dan irisan R.4 di [rencana-fase-27-36.md](rencana-fase-27-36.md). Belum ada kode yang ditulis. Kolom "Pilihan lain" mencatat opsi yang tidak dipilih.

Sumber Orca (`stablyai/orca`, MIT, HEAD 2026-12-15, dibaca lewat `gh api` tanpa clone):
- Computer Use Windows: `native/computer-use-windows/runtime.ps1`, `src/main/computer/*` (sidecar, `action-contracts/`), `src/cli/computer/*`, `src/shared/computer/*`. Permukaan perintah dari `orca computer --help` (Orca 1.4.304).
- Kendali tab browser: `src/main/browser/cdp/debugger/electron-debugger-lease.ts`, `cdp-debugger-channel.ts`, `src/main/browser/cdp/commands/*`; permukaan perintah `orca tab|snapshot|goto|click|...`.

## 1. Keadaan sekarang

| Hal | Keadaan di `main` |
|---|---|
| Browser control agen | Ada (15.7-a, 19.10a, 19.10b): `services/agent/browser_control.py`, `tools_browser.py`. Edge/Chrome lewat plugin MCP Playwright (CDP `127.0.0.1`). Mode `works` (profil terpisah) dan `personal` (browser harian lewat Playwright Extension). Izin per situs, tool berbahaya selalu kartu, kata sandi hanya lewat `vault_fill`, hasil di situs tak diizinkan diganti penolakan |
| Tab browser di aplikasi | Hanya rencana: 34.6 🔒 (`WebContentsView`, partisi sendiri, tanpa preload dan IPC Works), 34.7, 34.9 🔒 (Grab element, Draw), 34.12 ⏸🔒 (Picker Drive). Agen **tidak** mengendalikan tab ini di rencana sekarang |
| Computer Use | Hanya R.4 (ADR, dokumen saja). Tidak ada kode; `pyautogui` ada di daftar paket terlarang sandbox `execute_code` |

## 2. Cara kerja Orca

### 2.1 Computer Use di Windows

| Bagian | Cara kerja Orca |
|---|---|
| Runtime | Sidecar PowerShell `runtime.ps1` yang memakai Windows UI Automation (`UIAutomationClient`) dan Win32 (`SendInput`, `PostMessage`, `SetForegroundWindow`). Komunikasinya satu respons JSON per baris lewat pipe, tanpa dependensi tambahan |
| Aksi | `list-apps`, `list-windows`, `get-app-state` (snapshot accessibility ringkas), `wait`, `click`, `perform-secondary-action`, `scroll`, `drag`, `type-text`, `press-key`, `hotkey`, `paste-text`, `set-value`, `launch-app` (tanpa merebut foreground) |
| Target | Per jendela: id jendela dipegang agen (bukan tebakan `MainWindowHandle`). Jendela yang hang ditolak dengan batas waktu |
| Pagar | Aplikasi diblokir berdasar penggalan nama (`1password`, `bitwarden`, `dashlane`, `lastpass`, `nordpass`, `proton pass`). Kombinasi tombol berbahaya diblokir per platform (`computer-blocked-key-combos.ts`, desainnya dari `vercel-labs/agent-desktop`, Apache-2.0). Target ber-integritas lebih tinggi (dijalankan sebagai administrator) ditolak, tidak dikirimi input. Proses browser dikenali tersendiri (`Test-OrcaBrowserProcess`). Validasi paste dan teks ketik |
| Hasil | Snapshot pohon dan diff pohon (`computer-snapshot-tree-diff.ts`), pemulihan galat yang terstruktur |

### 2.2 Kendali tab browser

Orca mengendalikan tab browsernya sendiri lewat `webContents.debugger` (CDP di dalam proses Electron, **tanpa port debugging**). Akses debugger diatur dengan sewa (`electron-debugger-lease.ts`): banyak pemilik, lepas otomatis. Perintahnya: snapshot accessibility dengan ref elemen (`@e1`), goto, click, type, screenshot, tab create/list/switch/close, profil sesi per tab, dan catatan pengguna per tab (`tab annotations`).

## 3. Model ancaman

| Ancaman | Contoh | Pagar |
|---|---|---|
| Injeksi prompt dari layar | Teks di jendela atau halaman web menyuruh agen mengetik perintah | Semua hasil snapshot dan screenshot ditandai `untrusted`; aksi tulis selalu lewat kartu kecuali izin per aplikasi atau situs yang diberi pemilik |
| Aksi salah di aplikasi yang tidak dimaksud | Fokus pindah, klik mendarat di jendela lain | Target per jendela; aksi dibatalkan bila jendela target hilang atau berganti proses |
| Kebocoran rahasia | Agen membaca pengelola kata sandi atau mengetik ke kolom sandi | Blokir pengelola kata sandi (daftar Orca + tambahan pemilik); ketik ke kolom sandi ditolak (sama dengan `use_vault` browser) |
| Eskalasi | Agen memakai UAC, Task Manager, Windows Security, atau Works sendiri | Target ber-integritas tinggi ditolak; jendela Works sendiri dan jendela keamanan Windows diblokir; kombinasi tombol sistem diblokir |
| Remote | Perintah dari Telegram/WhatsApp/Web Remote saat pemilik tidak di depan PC | Computer Use **mati** di kanal remote (I5 butir 3) |
| Lari tak terkendali | Loop klik | Batas aksi per sesi (pola `browser_action_limit`), Hard Stop global, sesi berakhir saat Stop |
| Privasi | Screenshot berisi data pribadi masuk memori | Screenshot hanya jendela target, tidak pernah layar penuh; percakapan yang memakai Computer Use ditandai pribadi (pola mode `personal`): tidak masuk ekstraksi memori dan pembelajaran latar |

## 4. Keputusan Computer Use

| ID | Keputusan | Pilihan lain |
|---|---|---|
| CU-1 | **Salin sidecar UIA Orca** (`runtime.ps1` + `action-contracts`), dijalankan dari backend lewat stdio JSON per baris oleh `process_manager`. Tanpa dependensi Python baru *(dipilih pemilik)* | `pywinauto` (dependensi baru, pola sendiri); server MCP Computer Use pihak ketiga (kode luar menjalankan input) |
| CU-2 | **Langsung baca + aksi** dalam satu rilis Fase 43 *(dipilih pemilik)*. Irisan tetap dipecah (43.2 baca, 43.3 aksi) demi ukuran PR, tetapi aksi hanya boleh merge setelah Hard Stop 43.4 merge, supaya tidak ada build yang bisa beraksi tanpa Stop | Bertahap: rilis baca dulu |
| CU-3 | **Izin:** mati bawaan di Settings; dinyalakan per percakapan dengan kartu. Aksi tulis memunculkan kartu "Control <aplikasi>" dengan pilihan sekali atau "aplikasi ini di percakapan ini" (pola izin situs 19.10a). `hotkey`, `paste-text`, `launch-app`, dan ketik ke jendela baru selalu kartu, tanpa izin sesi. Tidak pernah disetujui otomatis oleh mode Auto, amplop jadwal, atau smart approval | — |
| CU-4 | **Hard Stop:** tombol Stop di chat dan bilah status, ditambah `Esc` fisik selama aksi berjalan. Sidecar memasang hook keyboard tingkat rendah yang mengabaikan input sintetis (`LLKHF_INJECTED`), supaya `Esc` yang dikirim agen sendiri tidak memicu Stop. Stop membunuh pohon proses sidecar | Hanya tombol Stop |
| CU-5 | **Browser lewat jalur browser:** jendela Edge/Chrome/Firefox ditolak oleh Computer Use dan agen diarahkan ke tool `browser_*`, agar izin situs, vault, dan penolakan situs tak diizinkan tidak terlewati | — |
| CU-6 | **Kanal remote:** mati tanpa pengecualian | Boleh dengan setelan eksplisit |
| CU-7 | Tidak tersedia untuk subagen; mode Plan hanya aksi baca; tidak di incognito. Agen eksternal (KX-5) memakai tool yang sama lewat Works MCP sesi dengan kartu yang sama | Dikunci untuk agen eksternal |
| CU-8 | **Penempatan:** fase baru **43 Computer Use** (setelah 34, karena memakai kartu izin dan chip status; bisa paralel dengan 35–42). Rilis ditentukan pemilik *(dipilih pemilik)* | Tetap di Cadangan |

## 5. Keputusan kendali agen di tab browser

| ID | Keputusan | Pilihan lain |
|---|---|---|
| BT-1 | **Jalur:** proses main Electron memegang `webContents.debugger` tab 34.6 dengan pola sewa Orca, lalu membuka API JSON-RPC kecil di loopback bertoken acak per peluncuran (navigate, back, snapshot AX dengan ref, click, type, select, screenshot). Port debugging Chromium **tidak** dibuka | `--remote-debugging-port` lalu Playwright `connectOverCDP` (membuka renderer Works sendiri ke CDP; ditolak) |
| BT-2 | **Satu lapis izin:** mode ketiga `tab` di `browser_control` (di samping `works` dan `personal`). Nama tool `browser_*` tetap sama, jadi izin situs, tool berbahaya, `vault_fill`, batas aksi, dan pemeriksaan situs hasil memakai kode yang sudah ada | Tool baru `tab_*` dengan aturan sendiri |
| BT-3 | **Aturan seperti mode `works`** *(dipilih pemilik)*: situs yang diizinkan berjalan tanpa kartu, situs lain minta kartu "Open <situs>" (sekali atau untuk percakapan ini). Yang tetap berlaku: tool berbahaya (`evaluate`, `run_code`, unggah berkas) selalu kartu, ketik ke kolom sandi ditolak (`vault_fill` saja), hasil di situs tak diizinkan diganti penolakan, batas aksi per sesi, keluaran `untrusted`. **Pagar turunan:** seperti mode `works` yang memakai profil terpisah, tab yang dikendalikan agen memakai partisi sendiri (`persist:works-agent-tab`), terpisah dari partisi tab browser pemilik, sehingga login pemilik (misalnya Google dari 34.12) tidak terbawa ke sesi agen | Aturan mode `personal` (semua aksi yang mengubah halaman selalu kartu) |
| BT-4 | **Terlihat dan bisa diambil alih:** saat agen mengendalikan tab, tampil banner "Agen mengendalikan tab ini" dengan Stop. Klik atau ketik pemilik di tab menjeda agen sampai pemilik memilih Lanjutkan | — |
| BT-5 | Catatan Grab element 34.9 bisa dikirim ke agen sebagai konteks, tetap bertanda `untrusted` (pola `tab annotations` Orca) | — |

## 6. Irisan

### 6.1 Kendali agen di tab browser (sisip di Fase 34)

Urutan: `… 34.9 🔒 → 34.9b 🔒 → 34.9c 🔒 → 34.9d → 34.10 🔒 …` (`browser-tab.mjs` tetap berurutan).

| Irisan | Isi | Berkas | Selesai bila | Test |
|---|---|---|---|---|
| 34.9b 🔒 | **Debugger tab + API loopback (BT-1).** Salin pola sewa dan kanal debugger Orca; API loopback bertoken hanya untuk `webContents` tab browser, tidak untuk jendela Works | `apps/desktop/src/browser-tab.mjs`, `apps/desktop/src/browser-tab-agent.mjs` *(baru)* | Snapshot, navigate, click, type, screenshot di tab jalan lewat API | Token salah = tolak; `webContents` Works tidak bisa disasar; port debugging tidak terbuka (cek argv dan port) |
| 34.9c 🔒 | **Mode `tab` di `browser_control` (BT-2, BT-3).** Perute tool `browser_*` ke API 34.9b; aturan `works`; partisi agen `persist:works-agent-tab` terpisah dari partisi tab pemilik | `services/agent/browser_control.py`, `tools_browser.py`, Settings > Browser & vault | Agen membuka dan mengisi halaman di tab dengan kartu izin | Matriks izin sama dengan `works`; partisi agen tidak berbagi cookie dengan partisi tab pemilik; ketik ke kolom sandi ditolak; situs tak diizinkan setelah pengalihan = penolakan + `about:blank` |
| 34.9d | **Banner kendali + ambil alih (BT-4, BT-5)** di tab T13; perlu mockup keadaan baru T13 | `components/side-chat-browser.tsx`, mockup T13 | Banner tampil, Stop dan ambil alih bekerja | Vitest banner; uji Electron oleh worker |

### 6.2 Fase 43 Computer Use (baru)

Urutan: `43.0 ⏸ → 43.1 🔒 → 43.2 🔒 → 43.4 🔒 → 43.3 🔒 → 43.5 → 43.9` (Hard Stop sebelum aksi, CU-2).

| Irisan | Isi | Berkas | Selesai bila | Test |
|---|---|---|---|---|
| 43.0 ⏸ | **ADR final + spike + mockup, BERHENTI.** Spike di PC pemilik: snapshot UIA Notepad dan Explorer, penolakan target administrator, hook `Esc` fisik vs `LLKHF_INJECTED`, `launch-app` tanpa merebut fokus. Mockup kartu "Control <aplikasi>", chip "Mengendalikan <aplikasi>", dan Settings > Computer Use | `docs/design/adr-computer-use.md` *(baru)*, mockup | Pemilik menyetujui ADR dan mockup | — |
| 43.1 🔒 | **Sidecar + kontrak aksi (CU-1).** Salin `runtime.ps1` dan `action-contracts` (aplikasi diblokir, kombinasi tombol diblokir, target administrator ditolak, validasi teks); jalankan lewat `process_manager` | `services/agent/computer_use/` *(baru)*, `native/computer-use-windows/runtime.ps1` *(salinan, atribusi MIT)* | Sidecar menjawab `list-apps` dan `get-app-state` | Sidecar palsu; aplikasi diblokir ditolak; proses browser ditolak (CU-5); kombinasi tombol diblokir ditolak |
| 43.2 🔒 | **Tool baca + toggle (CU-3, CU-6, CU-7).** `computer_list_apps`, `computer_list_windows`, `computer_get_app_state`, `computer_screenshot` (jendela saja) di `tool_registry`; Settings mati bawaan; opt-in per percakapan; `untrusted`; percakapan ditandai pribadi; `audit_log` | `tool_registry.py`, `tools_computer.py` *(baru)*, `approval_policy.py` | Agen membaca jendela aplikasi setelah opt-in | Mati = semua ditolak; kanal remote = ditolak; subagen tidak melihat tool; screenshot layar penuh tidak mungkin |
| 43.3 🔒 | **Aksi + kartu per aplikasi (CU-2, CU-3).** Merge hanya setelah 43.4. `click`, `scroll`, `drag`, `type_text`, `set_value`, `press_key`, `hotkey`, `paste_text`, `launch_app`; batas aksi per sesi | `tools_computer.py`, kartu izin | Agen mengetik di Notepad dengan kartu | Tanpa kartu tidak jalan; `hotkey`/`paste`/`launch` selalu kartu; jendela target hilang = batal |
| 43.4 🔒 | **Hard Stop (CU-4)** + chip "Mengendalikan <aplikasi>" | sidecar, `apps/desktop`, chip status | `Esc` fisik dan Stop menghentikan aksi < 1 detik | `Esc` sintetis tidak memicu Stop; Stop membunuh pohon proses |
| 43.5 | **Settings > Computer Use** sesuai mockup 43.0 (toggle, aplikasi diblokir tambahan, status) | `components/settings/computer-use-section.tsx` *(baru)* | Sesuai mockup | Vitest; uji Electron oleh worker |
| 43.9 | **Audit + dokumen:** `security-model.md` bagian Computer Use, `tools-and-permissions.md`, kasus `uji-kapabilitas.md`; uji live pemilik | dokumen | Kasus live lulus | Audit `securitymaxxing:diff` |

## 7. Pagar "jangan diadopsi" dari Orca (I5 bagian B)

Dicatat sebagai daftar tetap di ADR 43.0 dan `AGENTS.md`: (1) Orca Account, login cloud, self-delete account, `shared-links`; (2) SSH Hosts, `orcad`, VM, cloud devbox; (3) Mobile Emulator / iOS Simulator; (4) halaman pairing aplikasi HP khusus; (5) Team Bot Sharing, shared bot host, ruang grup multi-pengguna; (6) Source Control / PR page / Git Graph / Conflict Review sebagai halaman IDE penuh; (7) Telemetry, Star Nag, Pet, Feature Wall. Daftar ini melengkapi T-1..T-6 di [audit-orca-orkestrasi-2026-12-09.md](audit-orca-orkestrasi-2026-12-09.md) §7.

## 8. Belum terverifikasi

- Perilaku hook `WH_KEYBOARD_LL` dengan `LLKHF_INJECTED` dari sidecar PowerShell tanpa jendela pesan (spike 43.0).
- Cara backend Python memanggil API loopback di proses main Electron (34.9b); saat ini arah komunikasinya UI → backend.
- Daftar kombinasi tombol Windows yang diblokir Orca (berkas dibaca sebagian; disalin utuh di 43.1).
- `Test-OrcaBrowserProcess` di Orca: apakah menolak atau hanya menandai proses browser.
