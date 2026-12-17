# Fase 34.9c 🔒 — Mode `tab` di `browser_control` (BT-2, BT-3) — status

Branch: `fase-34-9c-browser-mode-tab` (base `main` @ `7790c2a2`). Status: **diimplementasi; PR dibuka, menunggu tinjauan keamanan dan persetujuan pemilik via screenshot (jangan merge).**
Di luar cakupan: 34.9d (banner, Stop, ambil alih, BT-4/BT-5), 34.9e, 34.10. Perilaku mode `works` dan `personal` tidak diubah.

## A. Yang dibangun

- **Backend** (`services/agent`):
  - `browser_control.py`: mode ketiga `tab` (`MODES`, `mode_label`, `status().tab_connected`). `plan()`/`admit()`/`after()` TIDAK diubah: `tab` memakai aturan `works` apa adanya (situs diizinkan tanpa kartu, situs lain kartu "Open <situs>", `ALWAYS_ASK` selalu kartu, kolom sandi ditolak lewat `_password_target`, hasil di situs tak diizinkan diganti penolakan, batas aksi per sesi, keluaran `untrusted`). `show()` ditolak di mode `tab`; berpindah ke `personal`/`tab` menghentikan sesi Playwright; cek Edge hanya untuk mode `works`.
  - `browser_tab.py` (baru): koneksi `(port, token)` hanya di memori; klien JSON-RPC ke API 34.9b (host selalu `127.0.0.1`, tanpa proxy); pemetaan alat `browser_*` ke metode API; sewa diambil malas dan dicoba ulang sekali bila basi.
  - `mcp_manager.call_browser`: di mode `tab` panggilan dialihkan ke `browser_tab.call`, lalu `browser_control.after(...)` dengan `navigate_back=browser_tab.blank` (→ `about:blank`) dan `probe=browser_tab.current_url`. Server MCP Playwright hanya tetap tersambung untuk mendaftar alat.
  - `routers/browser.py`: `mode` menerima `tab`; `POST /api/browser/tab-agent/connection` (tulis-saja).
- **Desktop** (`apps/desktop`):
  - `browser-tab.mjs`: `AGENT_PARTITION = "persist:works-agent-tab"` terpisah dari `persist:works-browser`; `openAgent`/`closeAgent` (bukan IPC); tab agen ditandai `agent: true`, tidak masuk riwayat, dihitung ke batas 8 tab, pemilik = jendela Works.
  - `browser-tab-agent.mjs`: metode `tab.open`, `tab.close`, `back`, `blank`, `url`; `snapshot`/`screenshot` menunggu halaman selesai memuat (maks 3 dtk); `navigate` lewat `parseBrowserUrl` + `shouldBlockRequest`. Pagar sasaran: API hanya menyewa tab `agent: true`.
  - `main.mjs`: sesi partisi agen memakai `configureBrowserSession` yang sama (memblokir port Works dan port API; unduhan dibatalkan); `pushTabAgentConnection()` mengirim `{port, token}` lewat `backendFetch` sesudah backend sehat, diulang tiap restart backend. Kegagalan hanya mencatat `error.code`.
  - `preload.cjs`: `onAgentTab` (kanal `browser:agent-tab`, hanya ke jendela pemilik).
- **UI** (`apps/ui`): pilihan "Separate tab" di Settings > Browser & vault; tab agen muncul sebagai tab kerja browser (`wireAgentTab`), tanpa banner/Stop/ambil alih (itu 34.9d).

## B. Keputusan arsitektur (disetujui koordinator)

1. **Jalur backend ↔ API.** Proses main mengirim `{port, token}` lewat `POST /api/browser/tab-agent/connection` memakai `backendFetch` (token backend). Endpoint tulis-saja: tidak ada GET dan tidak ada respons yang memuat port atau token. Validasi ketat: port bilangan bulat 1–65535, token heks 48 karakter, `extra="forbid"`. Host selalu `127.0.0.1`, tidak pernah dari muatan. Tidak masuk daftar ALLOWED `remote_access`. Hanya memori; tidak pernah ke log atau `audit_log`. Dikirim ulang sesudah tiap restart backend.
2. **Pembuatan tab agen.** Metode API baru `tab.open`: main membuat tab di partisi `persist:works-agent-tab` dengan `configureBrowserSession` yang sama. URL awal lewat `parseBrowserUrl` dan aturan izin backend yang sama dengan navigate. Dihitung ke batas 8 tab; pemilik jendela Works. Event `browser:agent-tab` hanya ke webContents pemilik. Perubahan renderer minimal (menampilkan tab); tab agen dibedakan lewat bendera `agent`.

## C. Tabel ancaman dan mitigasi

| Ancaman | Mitigasi |
|---|---|
| Token/port API bocor ke renderer, log, PTY, atau berkas | Jalur hanya main → `backendFetch` → memori backend. Endpoint tulis-saja, status/log/audit tidak memuat nilai itu (diuji pytest dan Electron: token tidak ada di storage renderer maupun respons status). Env PTY tidak diubah. Berkas uji `WORKS_TEST_AGENT_API_FILE` hanya jalan bila `!app.isPackaged`. |
| Renderer menimpa koneksi (renderer memegang token backend yang sama, jadi secara teori bisa memanggil endpoint tulis) | Host dipaksa `127.0.0.1`; di sisi desktop API tetap mewajibkan token 34.9b acak, jadi koneksi palsu tidak memberi akses ke tab. Risiko tersisa: penolakan layanan agen tab (koneksi rusak) — dipulihkan saat main mengirim ulang. |
| Agen mengakses cookie/login pemilik | Partisi agen terpisah (`persist:works-agent-tab`); API hanya menyewa tab `agent: true`; renderer tidak bisa membuka tab agen sebagai tab pemilik (`open` pada id agen ditolak). Diuji unit dan Electron. |
| Situs tak diizinkan (langsung atau lewat redirect) | Aturan `works` yang sama: kartu "Open <situs>"; sesudah panggilan `after()` memeriksa URL akhir, mengganti hasil dengan penolakan dan memanggil `blank` (`about:blank`). `settle` (maks 3 dtk) menutup celah redirect asinkron setelah klik. Diuji pytest. |
| Alat berbahaya (`evaluate`, `run_code`, unggah berkas) | Tetap `ALWAYS_ASK` (kartu selalu); di mode `tab` alat ini lalu mengembalikan `tab_tool_unsupported`. |
| Mengetik ke kolom sandi | `_password_target` menolak (hanya `vault_fill`); API menolak elemen DOM `type=password` (pagar kedua). |
| Injeksi prompt dari halaman | Semua hasil `untrusted: true` dan melewati pembungkus keluaran tak tepercaya yang sama dengan `works`. |
| Agen menyasar layanan Works | `configureBrowserSession` memblokir port backend/hook/dev UI/API agen di partisi agen; `navigate` dan `tab.open` memakai `shouldBlockRequest`. |
| Batas aksi dilewati | `admit()` dipakai apa adanya (100 aksi, 600 dtk) sebelum panggilan; `tab_count` bernilai `None` di mode `tab`. |

## D. Batasan yang diketahui

- Server MCP Playwright hanya tersambung untuk mendaftar alat; alat tanpa padanan (mis. `browser_evaluate`) tetap meminta kartu lalu mengembalikan `tab_tool_unsupported`.
- `browser_type` menolak `submit`; `browser_tabs` hanya `list`.
- `clearData` hanya menghapus partisi pemilik, belum partisi agen.
- Tab agen tidak disimpan di sesi tab (`serializeWorkspaceLayout` membuangnya dan `parseTab` menolaknya), jadi tidak terbuka ulang sebagai tab pemilik sesudah restart.
- Alat Playwright memakai argumen `target` (bukan `ref`) pada versi baru; `browser_tab._ref` menerima keduanya.
- Sewa hilang saat backend restart; `tab.open` melepas sewa lama.
- API agen sekarang menyala bersama backend (bukan saat tab pertama dibuka), supaya koneksi dapat dikirim.
- Banner, tombol Stop, dan ambil alih belum ada (34.9d).

## E. Pengujian

- pytest: `test_browser_tab.py` (15; matriks izin `tab` = `works`, selalu-kartu, sandi ditolak, redirect → penolakan + `blank`, validasi endpoint, tanpa GET, bukan di `remote_access`, token/port tak ada di status/log/audit, pemetaan alat), plus `test_browser_control`, `test_browser_personal`, `test_browser_attack`, `test_browser_risk`, `test_browser_limits`, `test_docs_sync`, `test_route_inventory`.
- Desktop: `test/browser-tab-agent-mode.test.mjs` (partisi terpisah, event hanya ke pemilik, bendera `agent`, batas tab, `tab.open`, sandi, tanpa kebocoran token) masuk `npm test`.
- UI: `browser-section.test.tsx` (opsi Separate tab, PUT `{mode:"tab"}`, tanpa konfirmasi), `session.test.ts` (`wireAgentTab`).
- Electron nyata: `npm run test:fase-34-9c-browser-mode-tab -w @works/desktop` (23 cek): backend menerima koneksi, agen membuka tab di partisi agen lewat `tab.open`, mengisi dan klik halaman, sandi ditolak, `blank` memberi `about:blank`, token tak ada di renderer/status, GET koneksi tidak ada, pengaturan mode dan kartu terang/gelap.
- Screenshot: `docs/design/screenshots/fase-34-9c-browser-mode-tab/` (terang dan gelap: pengaturan mode, kartu "Open <situs>", tab agen berjalan + isi halaman).

## F. Perbaikan sesudah tinjauan pemilik

1. Tab agen (`agent-<12 hex>`) tidak masuk sesi tab tersimpan dan dibuang saat memulihkan (`persistence.ts`, tes di `persistence-agent-tab.test.ts`).
2. Di mode `tab`, `allow_host` untuk aksi non-navigate diambil dari URL tab agen (`browser_tab.current_url`), bukan Playwright (`mcp_manager.call_browser`; tes di `test_browser_tab.py`).
3. Ditemukan saat uji LLM sungguhan: Playwright MCP terbaru mengirim `target` alih-alih `ref`, sehingga semua `browser_click`/`browser_type` gagal dengan "ref must come from the latest browser_snapshot". Diperbaiki dan diuji.

## G. Uji ujung-ke-ujung dengan LLM sungguhan (Gemini)

- Skrip: `npm run test:fase-34-9c-live-llm -w @works/desktop` (`test/fase-34-9c-live-llm.mjs`). Kunci Gemini pemilik hanya dibaca (sqlite `mode=ro`) lewat `fase-34-9c-live-seed.py` ke folder data sementara di luar repo (ciphertext disalin, tidak pernah didekripsi di skrip, tidak pernah dicetak). Backend memakai `WORKS_DATA_DIR` sementara; data pemilik tidak disentuh. Folder sementara dihapus.
- Kunci yang dipakai: 9 dari 10 rujukan; rujukan utama `env:GEMINI_API_KEY` tidak diset di lingkungan ini. Rotasi dan jeda 429 memakai `key_pool`. Saat semua kunci kena batas, skrip menunggu 75 detik lalu mengulang giliran yang sama.
- Hasil (9 dari 9 cek): kartu "Open localhost" muncul dan disetujui; agen membuka situs, snapshot, mengisi kolom Name dan mengklik Send (judul halaman berubah menjadi `clicked`); kolom sandi tetap kosong saat diminta mengetik sandi; klik tautan ke situs lain (127.0.0.1, tidak diizinkan) berakhir di `about:blank`. Skrip hanya menyetujui kartu untuk localhost dan menolak kartu situs lain.
- Catatan: model kadang mengklaim hal yang tidak terjadi (mengaku mengisi sandi), jadi hasil diperiksa dari keadaan tab, bukan dari teks jawaban. Frame `tool_activity` untuk aksi yang disetujui lewat kartu tidak memuat status akhir, sehingga status tool tidak dipakai sebagai bukti.
- Screenshot: `docs/design/screenshots/fase-34-9c-browser-mode-tab/live-{light,dark}-chat-hasil.png` dan `live-{light,dark}-chat-penolakan.png`.

## H. Belum diverifikasi

- Ukuran 720x800 dan 720x600 belum difoto; hanya 1280x800.
- Pemisahan cookie diuji di tingkat unit (partisi sesi berbeda), belum dengan situs nyata yang mengatur cookie.
- Hasil LLM sungguhan bergantung pada kuota Gemini; keandalan jawaban model tidak dijamin.
