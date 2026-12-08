# Rencana Fase 26c: kartu Connect di chat (connector/MCP)


## Konteks

Pemilik ingin pola kartu "Works needs an API key" (26.3/26.5) juga berlaku untuk connector (MCP). Contohnya: agent atau subagen butuh tool connector yang belum terhubung, atau skill yang butuh connector tertentu. Dalam kasus itu agent memunculkan kartu di chat, lalu pemilik cukup menekan tombol untuk menghubungkannya.

Hasil cek: fitur ini **bisa dibuat**, dan sebagian besar bahannya sudah ada.
- Status connector sudah terbaca agent lewat `capabilities_overview` di `services/agent/tools_capabilities.py:87-96`. Isinya `connected`, `needs_sign_in`, dan `error`.
- OAuth sudah ada: `POST /api/mcp/servers/{id}/oauth/start` (`routers/admin.py:243`) beserta callback-nya (`admin.py:287`).
- Kunci env per server sudah ada: `PUT /api/mcp/servers/{id}/env/{variable}` (`admin.py:186`) dan `mcp_secrets.py`. Nilainya berupa ref `secret:nama` yang dibaca saat connect (`mcp_manager.py:85-99`).
- Approve yang sudah termasuk cek OSV, lalu connect: `admin.py:165` dan `mcp_manager.connect` (`:342`).
- Pola kartu jeda sudah dipakai `request_secret`: `tools_secret.py` mengembalikan `__approval__`, lalu `ask_user_question`, kemudian resume (`gemini_client.py:1030-1051`, `:1195-1215`).
- Kartu "Connectors" di inspector dengan tombol Sign in sudah ada: `apps/ui/src/components/inspector/connectors-card.tsx`.

Yang belum ada:
- Tool untuk meminta koneksi.
- Kartu Connect di chat.
- Syarat skill berjenis `mcp`. Skill yang syaratnya kurang saat ini disembunyikan dari model (`skills_store.py:616-618`).
- Status env yang hilang (`missing`) belum terlihat sebagai keadaan tersendiri.

## Keputusan pemilik (2026-12-03)

1. Kartu menangani tiga keadaan:
   - (a) Terpasang, tapi butuh Sign in atau kunci.
   - (b) Terpasang, tapi masih `pending` dan butuh Approve.
   - (c) Ada di katalog, tapi belum terpasang dan butuh Install.

   Keadaan (b) dan (c) **hanya dijalankan lewat klik pemilik di kartu**. Agent tetap tidak bisa approve atau install sendiri. Klik pemilik dihitung sebagai persetujuan, dan cek OSV tetap berjalan.
2. Skill boleh menyatakan connector yang dibutuhkan lewat `requires.mcp`. Skill yang **hanya** kurang connector tetap tampil ke model dengan tanda "butuh connect".
3. Kanal (Telegram, WhatsApp, Gmail) hanya menerima tautan sign-in OAuth. Tautan itu sekali pakai, kedaluwarsa ±10 menit, dan dilengkapi catatan "buka di PC atau web-remote" karena callback mengarah ke backend lokal. Approve, Install, dan pengisian kunci API dari kanal ditolak dengan `connect_needs_desktop`, sama seperti 26.3 di mana rahasia tidak pernah lewat kanal.
4. Fase sendiri, yaitu **26c**, dikerjakan sesudah Fase 26 merge (termasuk 26.6) dan setelah ada aba-aba pemilik.

## Desain

**Tool `request_connection(server, reason)`**
- Server ditunjuk lewat id terpasang atau id katalog.
- Hanya tersedia untuk main agent. Subagen yang butuh connector mengembalikan `needs_connection` ke main agent, polanya sama dengan `needs_approval` di `store/subagents.py:8`.
- Backend menentukan keadaan dari data server, bukan dari argumen model. Keadaannya: `sign_in`, `missing_env` (daftar nama variabel saja), `approve`, `install`, atau `connected`. Bila sudah `connected`, tool langsung mengembalikan hasil tanpa memunculkan kartu.
- Tool mengembalikan `__approval__` dengan `question.kind = "connect"`, lalu masuk daftar jeda (`chat_pipeline/helpers.py:84`) dan `resume_guard.py:13`.
- Saat resume, tool mengembalikan `{"connected": true, "tools": [...]}`, `cancelled`, atau `failed:<kode>`. Hasilnya diputuskan dari status `mcp_manager` saat itu, bukan dari teks jawaban. Pola ini sama dengan penanda `saved_name` di 26.3.

**Kartu Connect (UI)**
- `cardKind()` di `apps/ui/src/lib/card-utils.ts:5` ditambah nilai `connect`. Kartu yang sama dipakai di chat dan Inbox, mengikuti pola `SecretCard`.
- Isi kartu: nama connector, host atau penerbit, alasan dari agent (sebagai teks untrusted), dan satu tombol utama sesuai keadaan.
  - `sign_in`: memanggil `oauth/start`, membuka tautan lewat jalur buka-tautan-eksternal, lalu menunggu status `signed_in`.
  - `missing_env`: menampilkan satu field rahasia per variabel, memakai komponen input 26.5, lalu `PUT env`, lalu reconnect.
  - `approve`: menampilkan ringkasan cek OSV sebelum tombol Approve.
  - `install`: menampilkan sumber katalog, perintah atau URL, dan izin. Urutannya Install, Approve (cek OSV), lalu Connect.
- Keadaan kartu: menunggu, sedang berjalan, berhasil ("Connected: N tools"), gagal dengan tombol Retry, dan dibatalkan.
- Semua teks dan visual ditanyakan ke pemilik dengan mockup lebih dulu.

**Skill `requires.mcp`**
- `skill_requirements.py` mendapat jenis syarat baru `mcp` (nama server).
- `model_visible_skills` meloloskan skill yang syaratnya hanya kurang `mcp`.
- `prompt_block` memberi tanda `[needs connect: X]`.
- Saat `use_skill` dipanggil untuk skill bertanda itu, agent diarahkan memanggil `request_connection`.

**Status `missing_env`**
- `mcp_manager.status()` mengekspos `missing_env: [nama]`, yaitu nama variabel saja, tanpa nilai.
- Status ini dipakai juga oleh `capabilities_overview` dan kartu inspector.

**Kanal**
- Dispatcher kanal untuk keadaan `sign_in` mengirim tautan OAuth.
- Untuk itu, `state` OAuth dibuat sekali pakai dengan TTL 10 menit. Perlu dicek apakah `mcp_oauth.py` sudah menyediakannya.
- Keadaan lain dari kanal menghasilkan `connect_needs_desktop`.
- Tautan tidak pernah dicatat ke log atau audit secara utuh.

**Prinsip keamanan**
- Agent tidak pernah approve atau install sendiri.
- Nilai kunci tidak pernah sampai ke model.
- `reason` dari agent ditampilkan sebagai teks biasa, bukan tautan.
- Server dan URL katalog diambil dari data katalog, bukan dari argumen model.

## Irisan (satu irisan = satu worktree = satu PR)

| # | Isi | Berkas utama | Selesai bila |
|---|---|---|---|
| 26c.0 | ADR + mockup kartu Connect untuk empat keadaan, tampilan terang dan gelap. Semua pilihan visual ditanyakan ke pemilik. Cek apakah tool MCP yang baru terhubung bisa dipakai di giliran yang sama sesudah resume atau baru di giliran berikutnya. Hasilnya dicatat di ADR. | `docs/ARCHITECTURE.md`, `docs/design/rencana-fase-26c.md`, mockup | Pemilik menyetujui ADR dan mockup |
| 26c.1 🔒 | Backend `request_connection` untuk keadaan `sign_in`, `missing_env`, dan `connected`, termasuk resume dan audit. `missing_env` diekspos di `status()` dan `capabilities_overview`. | `tools_connect.py` (baru), `mcp_manager.py`, `capabilities.py`, `chat_pipeline/helpers.py`, `resume_guard.py`, `gemini_client.py` | Uji offline lulus: tiap keadaan, cancel, server tidak dikenal, hasil diputuskan dari status bukan teks, dan subagen ditolak |
| 26c.2 🔒 | Backend untuk keadaan `approve` dan `install` lewat kartu. Endpoint yang sudah ada dipakai ulang, cek OSV tetap berjalan, dan argumen model tidak bisa menyuntik perintah atau URL. | `tools_connect.py`, `routers/admin.py`, `plugin_store.py`/katalog | Uji: hanya id katalog yang valid, OSV gagal berarti kartu gagal, tanpa klik pemilik tidak ada perubahan |
| 26c.3 | UI kartu Connect di chat dan Inbox, untuk keempat keadaan. | `apps/ui/src/components/connect-card/` (baru), `card-utils.ts`, `routes/chat.tsx`, `inbox-page.tsx` | Vitest lulus. Uji Electron terang dan gelap di lebar 720, 1280, dan 1920. Screenshot disetujui pemilik. |
| 26c.4 | Skill `requires.mcp` dan tanda "needs connect". Subagen mengembalikan `needs_connection`. | `skill_requirements.py`, `skills_store.py`, `store/subagents.py` | Uji: skill yang kurang `mcp` terlihat dengan tanda, skill yang kurang bin/os tetap tersembunyi, dan subagen meneruskan permintaan ke main agent |
| 26c.5 🔒 | Kanal: tautan sign-in sekali pakai dengan TTL 10 menit, keadaan lain menghasilkan `connect_needs_desktop`. | gateway Telegram/WhatsApp/Gmail, `mcp_oauth.py` | Uji per kanal: tautan kedaluwarsa atau dipakai ulang ditolak, dan tautan tidak muncul di log |
| 26c.6 | Audit fase dengan `securitymaxxing:diff` dan `llm`. Perbarui dokumen `tools-and-permissions.md`, `security-model.md`, dan `uji-kapabilitas.md`. | dokumen | Temuan tinggi sudah ditutup |

Urutan: 26c.0, lalu (26c.1 ∥ 26c.4), lalu 26c.2, lalu (26c.3 ∥ 26c.5), lalu 26c.6. 26c.3 menunggu kontrak payload dari 26c.1 dan 26c.2.

## Kontrak payload 26c.1–26c.2 (final untuk UI 26c.3)

Backend: `services/agent/tools_connect.py`, `services/agent/routers/admin.py`, `services/agent/routers/catalog.py`, `services/agent/curated_catalog.py`, `services/agent/catalog_import.py`. Keempat keadaan (`sign_in`, `missing_env`, `approve`, `install`) sudah memunculkan kartu.

**Kartu** (item `questions[0]` pada jeda `ask_user_question`; hanya kanal `desktop`, hanya agen utama):

| Field | Isi |
|---|---|
| `kind` | `"connect"` |
| `tool` | `"request_connection"` |
| `header` | `"Connect"` |
| `question` | `"Sign in to {Name}"` (`sign_in`), `"{Name} needs a key"` (`missing_env`), `"Approve {Name}"` (`approve`), atau `"Install {Name}"` (`install`) |
| `options` | `{id:"connect", label:"Sign in" \| "Save and connect" \| "Approve and connect" \| "Install", tone:"primary"}`, `{id:"cancel", label:"Cancel", tone:"neutral"}` |
| `target` | `"mcp:<id>"` |
| `summary` | nama connector |
| `reason` | alasan dari agent: teks untrusted, tampilkan sebagai teks biasa |
| `connect` | Lima field inti (semua keadaan; identik dengan 26c.1 untuk `sign_in`/`missing_env`): `{server, name, host, state: "sign_in" \| "missing_env" \| "approve" \| "install", missing_env: [nama variabel]}`. Field tambahan opsional (26c.2): `approve` menambahkan `{transport: "stdio" \| "http", command, auth: "none" \| "oauth", env: [nama variabel], source: "installed", reapproval: bool}`; `install` menambahkan `{transport, command, auth, env: [nama variabel], api_hosts: [host], source: "catalog"}`. Semua field tambahan ikut selamat lewat muat ulang `pending-question` (`pending_tool_calls._copy_card_metadata`) dan dibuang bila dipalsukan model (`ask_user_args._SYSTEM_ITEM_KEYS`). |

**Aksi UI** (kartu tidak punya rute sendiri; memakai ulang rute admin & katalog yang ada):

- `sign_in`: `POST /api/mcp/servers/{id}/oauth/start` (400 `mcp_not_oauth`, 409 `mcp_not_approved`, 409 `mcp_oauth_waiting`), lalu pantau `GET /api/mcp/servers`: `oauth.{signed_in, waiting, authorization_url}` dan `runtime.{connected, tools, error, missing_env}` (`runtime` bisa `null`; `tools` di sini jumlah).
- `missing_env`: `PUT /api/mcp/servers/{id}/env/{variable}` body `{value}` per variabel; jawaban `{env, reconnected}`. Server yang disetujui disambung ulang otomatis.
- `approve`: muat ringkasan OSV lewat `POST /api/mcp/servers/{id}/advisory` (`status`: `clean` \| `advisories` \| `malware` \| `unchecked` \| `skipped`, `package`, `advisories`). Bila `malware`, tombol Approve disembunyikan. Saat pemilik klik "Approve and connect": `POST /api/mcp/servers/{id}/approve` (cek OSV ulang; 409 `package_malware` bila malware; mengembalikan `{id, status: "approved", connected}`).
- `install` (dua klik):
  1. Pemilik klik "Install": `POST /api/catalog/recommended/{id}/install` (202; mengembalikan `queued[0].id` sebagai `catalog_id`; belum mendaftarkan atau menyambung server di `mcp_servers`; item katalog yang pernah `rejected` atau dihapus dari `mcp_servers` diantrekan ulang).
  2. Cek advisori OSV: `POST /api/mcp/servers/{id}/advisory` (membaca definisi `mcp.json` item katalog `queued` yang hash-nya cocok dengan `tree_hash`), lalu kartu beralih ke tampilan `approve` ("Approve {Name}"). Bila `malware`, tombol Approve disembunyikan.
  3. Pemilik klik "Approve and connect": `POST /api/catalog/{catalog_id}/approve` (memverifikasi hash `mcp.json`, cek OSV ulang; 409 `package_malware` bila malware tanpa meninggalkan baris di `mcp_servers`; mendaftarkan server `trust=ask` dengan pin, menyetujui, dan menyambung; mengembalikan `{..., review_status: "approved", connected}`).
- Sesudah berhasil, gagal akhir, atau Cancel: jawab kartu lewat `POST /api/chat/ask-user-response`. Isi jawaban tidak dibaca backend; hasil ditentukan status server (dan cache OSV) saat itu.

**Hasil tool ke model saat resume:** `{"connected": true, "tools": [nama]}`, `{"result": "cancelled"}`, atau `{"result": "failed:sign_in_denied" | "failed:sign_in_timeout" | "failed:connect_failed" | "failed:package_malware"}`. Keputusan pada aktivitas tool: `allow_once` bila tersambung, selain itu `deny`.

**Hasil langsung tanpa kartu:** `{"connected": true, "tools": [...]}` bila sudah tersambung; atau `{"error": kode, "message"}` dengan kode `not_available`, `invalid_arguments` (termasuk argumen tambahan di luar `server`/`reason`, dicatat audit `blocked`), `unknown_server` (id tidak terpasang dan bukan item `kind == "mcp"` di katalog terkurasi), `connector_disabled`, `connect_needs_desktop`, `connect_failed`.

**Belum ada di UI (26c.3):** `kind: "connect"` dan field `connect` (termasuk field opsional `approve`/`install`) di `apps/ui/src/lib/chat-sse.ts` (ditulis tangan); `run_status.pending_kind` masih memetakan `connect` ke `question`. Kalimat galat untuk pemilik: `docs/ARCHITECTURE.md` §13.

## Langkah sekarang (setelah rencana ini disetujui)

1. Sesi Haiku untuk dokumen: salin rencana ini ke `docs/design/rencana-fase-26c.md`, tambahkan baris "26c Belum (disetujui pemilik 2026-12-03)" di `docs/PLAN.md` sesudah 26b, lalu buat PR khusus dokumen.
2. Fase 26 (#861, 26.6) tetap diselesaikan lebih dulu.

## Verifikasi

- Backend: `run_offline_tests.py` dengan hasil 0 gagal. Pengujian memakai `mcp_manager` palsu dan server OAuth palsu, tanpa kunci nyata.
- UI: Electron nyata dengan tampilan terang dan gelap. Screenshot dibuat lewat skrip harness `apps/desktop/test/*-interaksi.mjs`.
- Uji live oleh pemilik:
  - satu connector OAuth (Sign in dari kartu);
  - satu connector stdio dengan kunci;
  - satu connector katalog (Install, Approve, Connect);
  - satu tautan sign-in dari Telegram yang dibuka di PC.
- Kode tidak menyentuh `%APPDATA%\Works\works.db`.
