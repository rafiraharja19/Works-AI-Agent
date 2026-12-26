# Model keamanan backend (batas kepercayaan)

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

Dasar: audit 2026-10-07 (`BACKEND_AUDIT_REPORT.md`) dan program remediasi (`.orchestration/backend-audit-remediation-program.md`).
Ubah autentikasi, akses data, atau tabel yang dapat ditulis klien → perbarui dokumen ini ([README.md](README.md) memuat aturannya).

## 1. Siapa memercayai apa
```mermaid
flowchart LR
    B[Browser pengguna] -->|JWT pengguna + kunci publishable| S[(Supabase: RLS)]
    B -->|Bearer JWT| API[Backend FastAPI]
    API -->|service role: MELEWATI RLS| S
    API --> G[Gemini]
    API --> T[Tavily]
```
- **Browser tidak tepercaya.** Segala sesuatu dari klien (form, header, JSON, `file_references`, `payload_override`, `history`
  incognito, `conversation_id`, `pending_id`) adalah input yang harus divalidasi di backend.
- **Backend tepercaya penuh terhadap data.** Ia memakai service role, jadi RLS TIDAK melindungi kode backend: setiap query data personal
  WAJIB memfilter `user_id` secara eksplisit dan memverifikasi kepemilikan (`get_owned_message`, `get_or_create_conversation`, dst.).
- **Supabase dengan RLS tepercaya untuk klien.** Klien menulis/membaca langsung ke tabel; batasnya hanya RLS + grant.

## 2. Autentikasi
`auth.get_current_user`: Bearer token divalidasi ke GoTrue, hasil sukses di-cache ≤ 60 dtk (sha256 token; token yang dicabut masih
diterima paling lama TTL). Tanpa peran per request (`roles: []`); policy berperan fail-closed. Detail: [auth.md](auth.md).

## 3. Tabel dan siapa yang boleh menulis (klien = role `authenticated` lewat RLS)
| Tabel | Klien | Backend | Catatan |
|---|---|---|---|
| `conversations`, `messages` | CRUD miliknya | CRUD | status AI ditulis backend |
| `personal_reminders`, `account_preferences` | CRUD miliknya | CRUD | |
| `pending_tool_calls` | DELETE miliknya + SELECT kolom `id, conversation_id, tool_name, questions, created_at` (Phase 271: `state` tidak terbaca klien; INSERT/UPDATE dicabut) | RPC R02 `service_role` saja untuk replace/claim/release/finalize; klien tidak mendapat attempt/lease/state | state berisi prompt sistem: divalidasi sebelum lanjut; `pending_id` adalah capability generation publik |
| `action_decisions` | SELECT miliknya | klaim/ubah/lepas | kunci `(message_id, op_id)` = idempotensi approve/reject (migrasi 246) |
| `chat_files` | SELECT/DELETE miliknya | CRUD | blob ada di bucket privat `chat-uploads`; DELETE baris memasukkan blob ke `storage_cleanup_queue` (migrasi 262) |
| `ai_usage`, `visual_events` | SELECT / INSERT | CRUD | |
| `rooms`, `room_members`, `tasks`, `task_*` | sesuai keanggotaan | baca (tools room read-only) | join room HANYA lewat RPC `join_room_by_code` (migrasi 240 + FE 241; INSERT langsung dipersempit ke pembuat oleh migrasi 242, *diterapkan di produksi 2026-10-08*) |
| `reminders` | admin/developer (policy per peran) | baca | policy `UPDATE USING (true)` lama sudah tidak ada di produksi |
| `storage_cleanup_queue` | tidak ada | CRUD | antrean pembersihan blob |
| `feedback` | tidak ada (API frontend memakai service role) | — | |
| `room_join_attempts` | tidak ada | — (fungsi `SECURITY DEFINER`) | pembatas percobaan kode room |

Helper keanggotaan (`is_room_member`, `is_room_creator`, `can_manage_task`, `is_task_room_member`, `is_task_room_creator`) memberi
`false` bila klien menanyakan pengguna lain (migrasi 277); grant tabel `TRUNCATE/TRIGGER/REFERENCES` dicabut dari `anon`/`authenticated`.
Produksi tidak memberi hak default ke tabel baru → setiap migrasi tabel baru wajib menulis `GRANT` eksplisit.

## 4. Kontrol di sisi backend
- **Resume `ask_user_question`:** `validate_resumable_state` dan cek kepemilikan percakapan sebelum klaim. RPC R02 mengunci conversation lalu checkpoint, memeriksa generation/leaf/lease, dan memakai `attempt_id` sebagai fence. Delta R06 menormalisasi JSON `null` pada field array opsional menjadi SQL `NULL` di dalam transaksi finalisasi. Tidak ada fallback `DELETE ... RETURNING` bila RPC tidak tersedia.
- **Action:** operasi hanya dari artifact tersimpan; keputusan idempoten; `payload_override` Pydantic `extra="forbid"`.
- **Ekspor:** Markdown tanpa HTML mentah/gambar, `xhtml2pdf` tanpa sumber daya jarak jauh, sel Excel berawalan `=` dipaksa teks.
- **Unggahan:** batas jumlah/ukuran, nama berkas disanitasi (suffix), berkas sementara selalu dibersihkan, `file_url` hanya host diizinkan.
- **Body besar:** 413 sebelum autentikasi/parse (`BodySizeLimitMiddleware`).
- **Tool:** hanya nama yang dideklarasikan pada pass itu yang dieksekusi (`tool_unavailable` untuk lainnya).
- **Jalur terlindung** (`permissions.is_protected`, `PROTECTED_RELATIVE`): kode pemutus izin, eksekusi, audit, dan `agent_context/` (paket dan `rules/`), plus `skills_catalog/`, tidak bisa ditulis, dipindah, atau dijadikan tujuan pindah, walau folder kode Works diberi akses tulis. Membaca tetap boleh.
  Modul kode ditolak juga lewat bentuk yang bisa membayangi atau menggantikannya saat `import`: folder paket bernama sama beserta isinya, `.py`/`.pyw`/`.pyc`/`.pyd` bernama sama, `__pycache__/<nama>.*.pyc` miliknya, dan `__init__` paket induknya. Urutan `FileFinder`: folder paket, lalu ekstensi (`.pyd`), sumber, bytecode.
  Folder kode dikenali dengan `os.path.samefile`, jadi ejaan `\\?\` atau share `\\localhost\X$` tidak lolos; huruf besar/kecil, titik/spasi di ujung, dan `::$DATA` diabaikan. Nama sama di luar folder kode tidak ikut tertolak.
- **Rahasia:** redaksi kunci di input (`secret_redaction.py`); log tidak boleh memuat isi pesan/kunci (tindak lanjut phase 261).
  Phase 284 (AUD-007): konteks file di system instruction (`File instruction`, nama file, roster, catatan pemilihan) ikut diredaksi
  dan dibersihkan dari baris baru/karakter kontrol (`prompt_builder._file_data`) sehingga nama file tidak bisa menyelundupkan
  baris instruksi. Evaluasi (belum diubah): FILE CONTEXT masih berada di system instruction; memindahkannya ke contents
  sebagai data berlabel mengubah hash prompt dan dijadwalkan bersama Phase 286 (prompt dinamis).

## 5. Risiko yang diketahui / belum selesai
- Jalur terlindung bersifat sebagian: kode lain di `services/agent` (mis. `main.py`, `store/db.py`, atau berkas baru yang membayangi pustaka standar) tetap bisa ditulis bila folder itu diberi akses tulis, dan kode yang diimpor bisa mengubah pemeriksaan saat jalan. `run_shell` yang disetujui pemilik tidak dibatasi oleh daftar ini.
- Kunci Gemini lama pernah tertanam di riwayat git (`tesgemini.py` sudah dihapus; kunci WAJIB dicabut pemiliknya, riwayat tidak ditulis ulang).
- Proteksi password bocor (HaveIBeenPwned) Supabase Auth nonaktif — pengaturan dashboard.
- Kuota chat harian dimatikan di produksi (`DAILY_TEXT_CALL_LIMIT=0`) sesuai keputusan K3; tidak ada batas biaya TTS/gambar.
- Gerbang asal memori (22.1-a, S2): giliran yang memanggil tool di `learning.UNTRUSTED_SOURCE_TOOLS` (`web_search`, `web_extract`, `browser_manage`, `view_image`, `outside_access` = baca di luar folder kerja) tidak menambah memori otomatis; usulannya `pending` dengan `reason = untrusted_source` dan `source_kind` (`web`/`browser`/`attachment`/`outside_file`). Berlaku untuk tinjauan belajar, ekstraksi per giliran, dan flush kompaksi. **Risiko yang diterima pemilik (K-2):** MCP dan `coding_agent` tidak termasuk; teks dari server MCP atau keluaran agent eksternal masih bisa tersimpan otomatis sebagai memori. **Celah yang diketahui:** gerbang membaca nama tool, bukan argumen; bacaan di folder luar yang sudah diberi izin sesi tampil sebagai `read_file` biasa sehingga lolos, dan `view_image` atas berkas di folder kerja ikut tertahan.
- Migrasi 235, 242, 246, 255-B, 262, 277 DITERAPKAN di produksi 2026-10-08 dan diverifikasi (rincian: `.orchestration/backend-audit-remediation-program.md`).

## Referensi berkas Gemini terikat pengguna (Phase 276, L4)
`file_uris` pada frame `done` dan `file_references` pada `/api/chat/stream` adalah URI berkas Gemini Files API. Bila `FILE_URI_SIGNING_SECRET` diisi, backend mengirim token
`<uri>~sig=<HMAC-SHA256(user_id\n uri)[:32]>` (`file_uri_tokens.py`) dan memverifikasinya saat kembali dengan `hmac.compare_digest`; tanda tangan pengguna lain/rusak → HTTP 400 sebelum
panggilan Gemini apa pun. Klien memperlakukan nilai itu sebagai string opak (frontend `chat-store.ts` hanya menyimpan dan mengirim ulang). Peluncuran: (1) isi secret — URI polos lama
tetap diterima; (2) setelah klien lama hilang set `FILE_URI_SIGNING_ENFORCE=true`. Tanpa secret perilaku tidak berubah; rollback aman (akhiran `~sig=` dibuang). Selama mode ketat belum aktif,
URI polos milik orang lain tetap bisa dipakai — perlindungan penuh baru berlaku setelah langkah (2). Phase 284 (AUD-008): mode saat ini
(`off`/`compat`/`enforced`, tanpa secret) tampil di `GET /health` sebagai `file_uri_signing`, dan backend mencatat peringatan sekali saat
start bila produksi belum `enforced`.
# Phase 292 — isolasi cabang

`conversation_active_path` dan `set_active_branch` memakai SECURITY INVOKER dan pemilikan `auth.uid()`. `advance_active_leaf` hanya memiliki grant `service_role`; backend melakukan cek kepemilikan sebelum memanggilnya. FK komposit pada parent dan daun mencegah ID pesan lintas percakapan dipakai sebagai cabang.

# Phase 293 — batas kepercayaan riset

`research_jobs` hanya dapat dibaca pemilik lewat RLS. Tidak ada policy tulis untuk `authenticated`; router selalu menyaring `user_id` meski memakai service role. Idempotency unik per pengguna mencegah pengguna A mengunci/mendapat hasil pengguna B. `cancel_requested` adalah niat pemilik, bukan otorisasi worker tanpa lease: setiap mutasi worker membawa `fence` dari claim yang masih berlaku. Job yang sudah meminta batal dapat diklaim hanya oleh RPC server-only lalu langsung ditutup `cancelled`. Semua state nonterminal Phase 294 tetap dihitung aktif dan melewati RPC berpagar; penambahan status R06 tidak membuka grant baru.

Pembaca halaman publik **bukan** `url_fetch.py`; allowlist pengunduh lampiran tidak diubah. `page_reader.py` menerima hanya HTTP(S) port 80/443 tanpa userinfo, memeriksa seluruh jawaban DNS sebagai IP publik sebelum koneksi dan kembali di setiap redirect (maksimal lima), lalu menyambung ke IP tervalidasi sambil mempertahankan Host/SNI asal. Ia menolak loopback, privat, link-local, multicast, reserved, unspecified, dan IPv4-mapped IPv6; membatasi 2 MB serta `text/html`, `text/plain`, atau `application/xhtml+xml`. Transport dapat diinjeksi agar test SSRF tidak memakai jaringan nyata.
## Phase 294 — batas kepercayaan Deep Research

URL discovery dari pencarian dan seluruh isi halaman publik adalah data tak tepercaya. Pembacaan dilakukan hanya oleh `research/page_reader.py`, bukan `url_fetch.py`: tiap redirect divalidasi ulang terhadap SSRF/DNS rebinding, tipe/ukuran konten dibatasi, dan isi halaman tidak pernah dieksekusi. Prompt notes membungkus excerpt dengan pagar `quote` dan secara eksplisit melarang kepatuhan terhadap instruksi dalam halaman.

Checkpoint dapat memuat excerpt dan hash untuk audit provenance, tetapi tidak menyimpan kredensial. Pesan hasil memakai ownership percakapan, parent pesan request, marker idempotensi job, dan CAS daun aktif; status unread adalah best-effort dan tidak menjadi mekanisme otorisasi.

## Phase 283-FE — batas discovery dan capability

Capability publik hanya boolean flag; tidak membocorkan pengguna, konfigurasi secret, atau isi job. Discovery authenticated memverifikasi pemilik conversation serta menyaring `user_id` pada kedua query service-role. GET job/SSE tetap menyaring pemilik job. Snapshot REST tidak menyertakan lease/fence; SSE whitelist metadata menghindari transfer excerpt/claims/report. URL/title tetap tak tepercaya dan tidak menjadi instruksi atau HTML.

```mermaid
flowchart LR
  B[Browser Bearer] --> V[get_current_user]
  V --> C[Conversation owner check]
  C --> F[Service role SELECT with user_id and conversation_id]
  F --> R[Owned REST snapshot]
  R --> S[SSE compact metadata whitelist]
```

## Phase 282-FE2 — batas trust kartu pending

GET discovery memverifikasi Bearer serta ownership conversation dahulu, kemudian query service-role pending dengan user_id AND conversation_id. Row state tidak dapat dibaca lewat respons baru; hanya ID scope, parent/expected leaf dan questions yang lolos whitelist/bounds. Active path harus berakhir di daun yang dibaca, parent harus user milik conversation. Status running dengan lease aktif/invalid tidak ditawarkan. Storage error tidak ditafsirkan sebagai izin menggunakan pending legacy. Resume memvalidasi ulang sebelum quota/klaim dan mempertahankan checkpoint saat409.

~~~mermaid
flowchart LR
  Client[Input conversation_id + Bearer] --> Own[Server ownership]
  Own --> DB[Private state dan path]
  DB --> Guard[Shape lease parent leaf validation]
  Guard --> Card[Public bounded metadata only]
  Client --> Resume[Resume pending_id]
  Resume --> Recheck[Server path recheck sebelum claim]
~~~

Claim tree juga menyertakan filter atomik conversation_id serta state->>tree_parent_id dan state->>tree_expected_leaf_id (UPDATE lease maupun fallback DELETE). Upsert checkpoint pada binding lain antara load dan claim tidak tersentuh; helper mendeteksi perbedaan dan mengembalikan409 pending_branch_changed tanpa release/delete checkpoint baru. Pembacaan cabang dan klaim tetap bukan satu transaksi; CAS finalisasi existing melindungi perpindahan cabang setelah validasi.

Batas checkpoint: filter klaim membandingkan conversation/parent/expected leaf, bukan revision atau seluruh contents. Upsert yang mengganti state/questions pada binding parent/leaf yang sama belum memiliki generation-CAS; alur existing tetap menggunakan state yang divalidasi saat load. Guarantee phase ini adalah menolak binding cabang berbeda, bukan revision checkpoint penuh. Schema/revision token dan pemulihan checkpoint legacy-delete berada di luar scope; perlu audit sebelum mengklaim jaminan generation-CAS produksi.

`message_explain_notes` dan `side_chats` (Phase 301): RLS aktif, `anon` tanpa grant. `authenticated` hanya SELECT pada explain notes, serta SELECT dan DELETE pada side chat miliknya (`user_id = auth.uid()`). INSERT/UPDATE hanya `service_role` (backend memvalidasi bentuk dan kepemilikan percakapan). Ukuran jsonb dibatasi constraint (64 KB / 512 KB).

Side Chat /btw (Phase 303): giliran `side_chat_of` memakai jalur incognito sehingga tidak menulis tabel apa pun; kepemilikan percakapan diverifikasi lebih dulu (`get_or_create_conversation` dengan `user_id`) dan konteks hanya berasal dari percakapan itu. Tool dibatasi ke `web_search` dan kalkulator (tanpa pengingat/ruang/berkas). Pin disimpan hanya lewat endpoint server (service_role) setelah `get_owned_message` memverifikasi pemilik dan anchor berperan `assistant`; isi divalidasi (peran, panjang, jumlah).

## Fase 25 — Server lokal (KL-1), pool kunci (D1/KB-1), unduhan Ollama (KL-5), dan IPC LM Studio (KL-4)

### Menyalakan server lokal sekali klik (KL-1, irisan 25.2)
- **Komponen:** `local_runtime.py`, `local_runtime_launch.py`, `routers/providers.py` (`GET /api/providers/local/status`, `POST /api/providers/local/start`).
- **Daftar putih perintah & jalur dipin:** hanya preset `ollama` (`ollama.exe serve`) dan `lmstudio` (`lms.exe server start`) pada tabel tetap `local_runtime.RUNTIMES`. Permintaan `LocalStartBody` (`extra="forbid"`) hanya menerima `preset_id` sebagai kunci tabel, bukan argumen atau path; `shell=False`; `PATH` tidak pernah dibaca. Lokasi biner dipin di kode: Ollama di `%LOCALAPPDATA%\Programs\Ollama\ollama.exe` lalu fallback `InstallLocation` hanya dari kunci Uninstall Inno Setup ber-AppId tetap `{44E83376-CE68-45EB-8FC1-393500EB558C}_is1` (HKCU lalu HKLM; menolak non-`REG_SZ`, path relatif, UNC/`\\?\`, `..`, ADS `:`, karakter kontrol/kutip); LM Studio di `%USERPROFILE%\.lmstudio\bin\lms.exe`.
- **Proses terlepas & isolasi lingkungan:** backend memanggil peluncur perantara `local_runtime_launch.py` lewat `sys.executable -I` (hanya pustaka standar; memvalidasi ulang exe absolut, nama di `LAUNCHABLE`, dan argumen persis), menjalankan server terlepas (`DETACHED_PROCESS | CREATE_NEW_PROCESS_GROUP | CREATE_NO_WINDOW`, mencoba `CREATE_BREAKAWAY_FROM_JOB`), lalu langsung keluar sehingga server tidak mati saat Works Quit (`taskkill /PID <backend> /T /F`). Lingkungan anak disaring melalui `local_runtime.child_env()` untuk membuang seluruh rahasia Works (`secret_patterns.works_secret_names()`, `EXTRA_DENIED_ENV`, awalan `WORKS_*`), sambil mempertahankan `PATH`, `OLLAMA_*`, dan `CUDA_*`.
- **Batas akses & audit:** bukan tool agent (tidak diimpor modul tool; model tidak bisa memicunya) dan tidak masuk daftar putih `remote_access.py`. Setiap percobaan spawn dicatat di `audit_log` lewat `on_spawn` segera setelah percobaan menjalankan (baik `approved` maupun `failed`, tanpa path). `GET /api/providers/local/status` hanya mengembalikan `{preset_id, name, installed, running}` tanpa path lokal.
- **Risiko diterima (L3):** lokasi HKCU dan `%LOCALAPPDATA%` dapat ditulis proses dengan hak pengguna Windows yang sama (tanpa eskalasi hak; tidak memeriksa tanda tangan Authenticode berkas biner).

### Pool kunci API hingga 50 kunci dan impor atomik (D1 / KB-1, irisan 25.6 & 25.9)
- **Komponen:** `key_pool.py`, `provider_admin.py`, `secret_store.py`, `routers/providers.py` (`POST /api/providers/{provider_id}/keys/import`, `POST /api/providers/{provider_id}/keys/reset`), UI `apps/ui/src/components/settings/keys-section.tsx` dan `key-import-dialog.tsx`.
- **Batas keras & validasi:** maksimal **50 kunci per provider** (`key_pool.MAX_KEYS = 50`: 1 `api_key_ref` utama + maksimal 49 `extra_key_refs`). `POST /api/providers/{provider_id}/keys/import` membatasi pembacaan body secara streaming hingga `525.312` byte (`413 body_too_large`), membatasi panjang teks hingga `131.072` karakter (`MAX_IMPORT_CHARS`), memvalidasi JSON manual dengan `KeysImportBody.model_validate_json` (`include_input=False, include_url=False, include_context=False` pada 422 agar nilai kunci tidak terpantul), dan memeriksa tiap baris memakai pola linear per `kind` (`gemini`, `anthropic`, `openai_compat`).
- **Impor atomik & enkripsi:** seluruh penulisan rahasia (`secret:<provider>_k_<8hex>`) dan pembaruan pool berjalan di dalam `secret_store.atomic()` (`_lock` + `db.transaction()`; rollback mengosongkan `_cache`). Nilai kunci dienkripsi Fernet dengan master key di Windows Credential Manager (`Works/master-key`). Bila `saved + found > 50`, permintaan ditolak atomik dengan `409 key_limit` tanpa menyimpan satu kunci pun.
- **Tanpa kebocoran nilai kunci:** nilai kunci **tidak pernah** muncul di respons API (`key_pool.public_keys()` hanya mengembalikan `hint` `…abcd` untuk panjang ≥ 12, `has_key`, status, dan metrik proses `calls`/`tokens`/`last_error_code`/`cooldown_until`), log aplikasi, pesan galat `400`/`404`/`409`/`413`/`422`, maupun `audit_log` (hanya mencatat hitungan `{provider, found, duplicates, invalid, total}`). Di UI (`key-import-dialog.tsx`), teks kunci hanya hidup di state lokal selama dialog terbuka dan langsung dikosongkan saat impor selesai, target provider berganti, atau dialog ditutup.
- **Batas akses & risiko diterima:** rute `/api/providers/{provider_id}/keys/import` dan `/keys/reset` tidak masuk daftar putih `remote_access.py`. Risiko ketentuan layanan penyedia atas pemakaian banyak kunci gratis lintas akun diterima pemilik (KB-1); Works tidak membuat akun dan hanya merotasi kunci milik pemilik dengan mekanisme cooldown 429 / nonaktif 401–402.

### Pelengkap batas kepercayaan Fase 25 (KL-5 & KL-4)
- **Unduhan model Ollama (KL-5, 25.5 — `local_models.py`, `routers/providers.py`):** koneksi dikunci ke `127.0.0.1:11434`, hanya `name:tag` persis di `catalog/ollama_models.json` yang diteruskan (nama bebas ditolak `404 not_in_catalog`), satu unduhan serentak (`409 pull_in_progress`), cek ruang disk tanpa mengembalikan path, pesan galat Ollama disanitasi path-nya (`_PATHISH`) dan dipotong 200 karakter sebelum masuk `audit_log`, bukan tool agent, dan tidak masuk daftar putih remote.
- **IPC `local-app:open-lm-studio` (KL-4, 25.8 — `apps/desktop/src/main.mjs`, `preload.cjs`, `path-ipc.mjs`):** dilindungi `assertTrusted(event)`, argumen renderer diabaikan sepenuhnya, hanya membuka path yang dipin di `%LOCALAPPDATA%` lewat `shell.openPath`, disembunyikan di halaman remote, dan bukan tool agent.

## Fase 25c — Chip berkas `run_shell` (25c.7) dan rute proses latar (25c.6)

### Chip berkas setelah `run_shell` (irisan 25c.7)
- **Komponen:** `tools_shell.py` (`snapshot_dir`, `record_new_files`, `_shell_artifacts`, `_do_shell`), `tools_files.py` (`_file_artifact`), `permissions.py` (`is_link_like`, `stays_inside`, `resolve_path`), `storage_utils.py` (`upload_ai_generated_file`), `routers/files.py` (`get_file`), `artifact_tools.py` (`build_tool_artifacts`), `gemini_client.py`, `chat_pipeline/resume_response.py`.
- **Isolasi jalur & anti-traversal (penutupan TOCTOU, `fix-25c-7-hardening`):** `snapshot_dir` melewatkan symlink/junction (`is_link_like`) dengan kedalaman ≤ 2 dan ≤ 500 entri; `record_new_files` menyaring `not is_protected(p) and stays_inside(p, cwd)`. Sebelum membuat kartu, `_shell_artifacts` memeriksa `resolve_path(str(path), "read")` dan `_file_artifact(path, root=cwd)` menolak `is_link_like(path)`, jalur nyata (`os.path.realpath`) di luar `cwd`, serta non-berkas-biasa (`os.lstat` + `S_ISREG` + `samestat` terhadap `realpath`). Pada platform POSIX, `open` menambahkan `os.O_NOFOLLOW`. Setelah berkas terbuka dan sebelum `read`, pegangan yang sudah terbuka diverifikasi ulang via `os.fstat(handle.fileno())`: harus berkas biasa (`stat.S_ISREG`), identitas `(st_dev, st_ino)` sama dengan `before_stat` (`os.path.samestat`), dan jalur masih bukan tautan, tetap di dalam `cwd` (`stays_inside`), serta merujuk ke berkas biasa yang sama (`os.lstat` dan `os.stat(os.path.realpath(path))`).
- **Daftar putih ekstensi, batas ukuran, dan rahasia:** hanya ekstensi aman pada `_SHELL_ARTIFACT_EXTENSIONS` (dokumen, data, gambar, audio, video, zip; menolak eksekutabel/skrip/HTML/SVG/basis data/kunci/log) dan nama non-sensitif (`_SENSITIVE_NAME`) yang dibuatkan kartu; dibatasi maksimal 5 kartu per panggilan (`MAX_SHELL_ARTIFACTS`) dan 10 MB (`MAX_UPLOAD_FILE_BYTES`, dibaca satu `open` dengan `read(limit + 1)`). Tidak ada kartu bila `exit_code != 0`, timeout, atau perintah memakai `secrets`. Kegagalan hanya dicatat jenis galatnya tanpa nama/isi berkas.
- **Isolasi `conversation_id`:** salinan disimpan di `ai-generated/<conversation_id>/<uuid>.<ext>` (atau `ai-generated/incognito/...` bila incognito) dan disajikan oleh `/api/files/{path}` melalui `blob_path` dengan `X-Content-Type-Options: nosniff` dan `Content-Security-Policy: sandbox`.
- **Risiko sisa:** jendela TOCTOU antara pemeriksaan jalur dan `open(path, "rb")` telah ditutup lewat verifikasi pegangan terbuka (`os.fstat`/`samestat`/`realpath` + `O_NOFOLLOW` di POSIX); berkas yang merupakan *hardlink* pra-eksis ke berkas di luar `cwd` tidak terbedakan oleh resolusi jalur dan hanya melibatkan proses milik pengguna Windows yang sama.

### Rute proses latar per percakapan (irisan 25c.6)
- **Komponen:** `routers/background.py` (`GET /api/background/processes`, `POST /api/background/processes/{process_id}/stop`), `process_manager.py`, `remote_access.py`.
- **Isolasi kepemilikan `conversation_id`:** `GET /api/background/processes?conversation_id=<id>` (wajib 1–100 karakter) hanya mengembalikan proses `info.kind == "shell"` dengan `info.conversation_id == conversation_id` persis (mengecualikan percakapan lain, proses tanpa pemilik `None`, dan proses `kind == "agent"`). `POST .../stop` (`StopProcessBody` dengan `extra="forbid"`) menolak `404 not_found` seragam bila `process_id` tidak ada, bukan `shell`, atau bukan milik `conversation_id` tersebut.
- **Penyensoran & batas jarak jauh:** field `command` disensor melalui `redact_values(redact_secrets(...), info.secret_values)` dan tidak mengembalikan `cwd` maupun buffer mentah. Kedua rute tidak masuk daftar putih `remote_access.ALLOWED` (ditolak `403 not_available_remotely` dari web-remote).

### Pratinjau baca-saja isi berkas checkpoint (`fix-preview-biner`, keputusan A1)
- **Komponen:** `routers/checkpoints.py` (`GET /api/checkpoints/{checkpoint_id}/content`), `rollback.py` (`read_content`, `_has_link_component`, `_CHECKPOINT_CONTENT_MIMES`), `tools_files.py` (`_nofollow_opener`, `_same_regular_file`, `_SENSITIVE_NAME`), `permissions.py` (`is_link_like`, `is_secret_filename`), `upload_limits.py` (`MAX_UPLOAD_FILE_BYTES`).
- **Isolasi kepemilikan `conversation_id`:** query `conversation_id` wajib (1–200 karakter). Checkpoint yang tidak ada, tanpa pemilik, atau milik percakapan lain ditolak seragam `404 checkpoint_not_found`.
- **Isolasi jalur, penolakan tautan, dan penutupan TOCTOU:** sebelum dan sesudah `_resolve(path)`, seluruh komponen jalur (`_has_link_component`) ditolak bila berupa symlink atau junction Windows (`403 unsafe_path`); izin folder diperiksa via `_resolve` (`403 folder_not_allowed`). Nama berkas sensitif (`is_secret_filename` / `_SENSITIVE_NAME`) ditolak `403`, dan ekstensi di luar allowlist `_CHECKPOINT_CONTENT_MIMES` (selaras `_SHELL_ARTIFACT_EXTENSIONS`, tanpa HTML/SVG/eksekutabel/skrip/kunci) ditolak `415 unsupported_file_type`. Pembukaan berkas memakai satu `open(..., "rb")` (dengan `O_NOFOLLOW` di POSIX), diikuti verifikasi pegangan terbuka `os.fstat` (`S_ISREG`), `os.path.samestat` terhadap `os.lstat` pra-buka, `_has_link_component`, `_same_regular_file`, serta `_resolve(os.path.realpath(path))`, lalu dibaca terbatas `read(MAX_UPLOAD_FILE_BYTES + 1)` (`413 file_too_large` di atas 10 MB) dan dikirim langsung lewat `Response(content=data)` tanpa `open` kedua.
- **Header keamanan & batas jarak jauh:** respons selalu menyertakan `X-Content-Type-Options: nosniff`, `Content-Security-Policy: sandbox`, `Cache-Control: no-store`, serta `Content-Type` tetap dari `_CHECKPOINT_CONTENT_MIMES`. Rute tidak masuk `remote_access.ALLOWED` (desktop saja).

## Fase 36.10b: Stop di resource manager

- **Komponen:** `routers/resources.py`, `resource_stop.py`, RPC `process.stop` di `apps/desktop/src/browser-tab-agent.mjs`.
- **Siapa boleh:** hanya layar di PC ini (Bearer lokal). Dua rute tidak ada di `remote_access.ALLOWED` dan bukan tool agen.
- **Sasaran:** klien hanya mengirim id buram; `extra="forbid"` menolak PID. Backend membaca ulang daftar, menolak baris Works sendiri dan aplikasi lain, lalu memeriksa waktu mulai PID tepat sebelum berhenti.
- **Sisi desktop:** `process.stop` berjalan di API loopback bertoken (403 kosong tanpa token), hanya `kind` `tab`/`terminal` dengan id dari peta proses main. Tab dihentikan proses main dengan mematikan PID renderer yang baru dibaca dari `webContents` tab itu; PID <= 0 ditolak.
- **Audit:** `resource_stop` hanya memuat jenis dan id internal, tanpa nama baris atau perintah.
- **Stop all:** klien mengirim id yang disebut dialog (maks 500); server hanya menghentikan irisannya dengan "Not in use" saat itu.
- **Pembacaan daftar:** `GET /api/resources` hanya untuk layar di PC ini (Bearer lokal, tidak ada di `remote_access.ALLOWED`, bukan tool agen, tidak ke model). Tampilan This PC memuat nama semua program di PC, termasuk yang bukan milik Works. Daftar dibaca saat panel terbuka, tidak disimpan dan tidak dicatat di log atau audit; yang diingat di memori hanya waktu CPU pembacaan terakhir. Baris membawa id buram, bukan PID, dan tanpa baris perintah atau jalur.

