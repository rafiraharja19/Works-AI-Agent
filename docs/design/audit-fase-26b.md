# Audit keamanan Fase 26b (26b.9)

**Selesai 2026-12-08. Verdict: lulus dengan catatan.** Tidak ada temuan tinggi. Ditemukan **2 temuan sedang** (`S1`, `S2`) — keduanya **ditutup pada 26b.9b (2026-12-08)** — dan **4 temuan/catatan rendah** (`R1`–`R4`) yang menunggu keputusan pemilik untuk irisan perbaikan atau penerimaan sebagai risiko sisa. Tidak ada kode produk yang diubah pada irisan audit 26b.9 ini.

**Basis:** `git diff 9512ce15^1..9512ce15` (PR #868, 26b.1 adapter Gemini Decision & `google-genai` 3.7.0), `git diff 4adf7915^1..4adf7915` (PR #875, 26b.2 smart approval `choice`), dan `git diff cae7ed2a^1..cae7ed2a` (PR #876, 26b.3 penyaring kanal Gmail/Telegram/WhatsApp + perbaikan 1 baris `mcp_manager.py`). Semua temuan berasal dari pembacaan kode, penelusuran graf (`graphify`), pemeriksaan pola rahasia, dan verifikasi tipe SDK resmi `google-genai` 3.7.0; tidak ada eksploit atau panggilan API Google nyata yang dijalankan.

**Catatan metodologi skill:** skill `securitymaxxing:diff`, `securitymaxxing:llm`, dan `securitymaxxing:secrets` tidak tersedia pada runtime agen ini (`Works Auditor`), sehingga seluruh pemeriksaannya dilaksanakan lewat telaah manual setara mencakup audit diff penuh + kode terhubung (`diff`), injeksi prompt & fail-safe batas LLM (`llm`), pemindaian rahasia/log/PII (`secrets`), dan matriks batas otorisasi rute (`authz`).

---

## Temuan

Tidak ada temuan tinggi.

### Sedang

| # | Temuan | Lokasi | Jalur penyalahgunaan | Status / Rekomendasi |
|---|---|---|---|---|
| S1 | Taint penyaring kanal (`tainted_by`) tidak dipersistensikan di `pending_tool_calls.state` dan hilang saat giliran jeda dilanjutkan (`start_resume`). | `services/agent/pending_tool_calls.py:179-181`; `services/agent/channels.py:123-134`; `services/agent/run_manager.py:193-195`; `services/agent/tools_local.py:714-749` | Pesan berinjeksi dari pengirim terpasang (atau konten terusan) di Telegram/WhatsApp/Email ditandai `channel_screen:<kanal>:<status>` pada giliran awal, lalu mengarahkan model memanggil `ask_user_question` jinak atau satu kartu izin (bahkan bila pengguna memilih **Deny**). `save_pending_tool_call` hanya menyalin `task_id` (bukan `tainted_by`), sehingga `ChannelLayer.start_resume` memulai `Run` baru dengan `tainted_by=None`. Pada lanjutan giliran yang sama (isi berinjeksi masih di konteks), aturan izinkan (`allow`), izin sesi, `smart_approval`, dan `/mode auto` (Telegram) kembali aktif tanpa kartu. Khusus lintas kanal **Email → Desktop** (alur resmi `email_gateway.py:48`), `start_resume(DESKTOP, ...)` sekaligus mengganti `channel` ke `"desktop"` dan menghapus taint, mengangkat larangan kanal Email pada lanjutan giliran itu. (Juga memengaruhi taint web 10.1; blocklist keras, aturan tolak, `_RISKY`, `mcp_call`, `secrets` tetap berlaku.) | **Ditutup di 26b.9b (2026-12-08):** `save_pending_tool_call` menyimpan `run_context.tainted_by()` ke `pending_tool_calls.state["tainted_by"]` dan `ChannelLayer.start_resume` memulihkannya ke `RunManager.start(..., tainted_by=...)`, termasuk perpindahan kanal Email → Desktop dan re-pause berantai. Teruji di `test_channel_screening.py`. |
| S2 | Metadata `screening` pada kartu izin Inbox (`GET /api/inbox`) dapat tertutup oleh pesan bersih berikutnya di percakapan yang sama, dan entri bersih ikut menggeser ring buffer 50 entri global lintas kanal. | `services/agent/channel_screening.py:313-340`; `services/agent/routers/inbox.py:95-97, 155-173`; `services/agent/email_gateway.py:388-389, 409-411`; `services/agent/telegram_gateway.py:481-482, 547` | Setelah pesan berinjeksi memicu kartu izin `pending`, `self.active.pop(...)` dilepas. Satu pesan bersih susulan di percakapan yang sama disaring sebagai `clean` dan disisipkan di indeks 0 `channel_screening_labels`; `latest_for_conversation()` lalu mengembalikan `status="clean"` (`label=None`, `tainted=False`) sehingga peringatan injeksi pada item `question` di Inbox tertutup sebelum pemilik mengklik Allow. Selain itu, karena semua hasil `clean` ikut disimpan ke ring buffer 50 entri (`_LABELS_MAX_ITEMS`), 50 pesan bersih lintas kanal akan mengusir item `kind: "screening"` bertanda dari Inbox. (Saat ini tampilan visual UI Inbox masih ditahan di 26b.3; berdampak langsung saat irisan UI mengonsumsi `item.screening`.) | **Ditutup di 26b.9b (2026-12-08):** `channel_screening.is_flagged()` diterapkan pada `record_label`, `recent_labels`, `latest_for_conversation`, dan `routers/inbox.py` sehingga hanya entri bertanda (`injection`, `suspicious`, atau `tainted=True`) yang disimpan di ring buffer 50 entri dan dipilih untuk kartu izin; entri `clean` (dan `unrated` non-tainted) tidak pernah menimpa metadata `screening` kartu izin maupun menggeser ring buffer. Teruji di `test_channel_screening.py`. |

### Rendah / catatan

- **R1 (rendah): Pesan dengan skor Decision rendah (`clean`) tetapi cocok regex `injection_scan` (`tainted=True`) muncul di Inbox dengan label `"clean"`.** Lokasi: `services/agent/channel_screening.py:278-289`, `services/agent/routers/inbox.py:160-170`. Taint tetap ditegakkan (fail-safe), tetapi karena `status="clean"` dan `label=None`, `_screening_items()` memakai cadangan `entry.get("label") or status` sehingga menghasilkan judul `"<Kanal> message flagged: clean"` dan detail `"Label: clean"`. Disarankan memberi label eksplisit (mis. `"dicurigai injeksi"`) bila `tainted=True` karena regex.
- **R2 (rendah): Pemetaan HTTP 400 safety di `_decision_error` belum teruji live terhadap respons aktual Google `v1beta/decisions`.** Lokasi: `services/agent/providers/gemini.py:111-128`, `services/agent/providers/errors.py:46`. `_decision_error` hanya memeriksa `body.get("error", body)` ketika `body` berupa `dict` dan field `code`/`status` cocok `DECISION_BLOCK_CODES`. Uji offline (`test_decide.py`, `test_smart_approval.py`, `test_channel_screening.py`) memakai JSON tiruan; uji live pemilik 26b.1 (`generate`, embed, satu `decide`) belum dicatat. Bila API live mengembalikan blokir 400 dengan bentuk lain (mis. `body` string atau `details[].reason`), `smart_approval` tetap fail-safe (`high`), tetapi `channel_screening` turun dari `"dicurigai"` (`tainted=True`) menjadi `"tidak dinilai"` (`tainted=False` jika regex tidak cocok). Catatan kosmetik: `DecisionBlocked` (status 400) juga tercatat ke `key_pool.record_error(..., 400)` (`provider_router.py:422-429, 643-644`) tanpa menonaktifkan atau merotasi kunci.
- **R3 (rendah): Pemotongan panjang teks menyembunyikan ekor input dari Gemini Decision.** Lokasi: `services/agent/smart_approval.py:25, 174` (`MAX_PROMPT_CHARS = 4000`, perilaku warisan 15.1-g), `services/agent/channel_screening.py:39, 154, 198-200` (`DEFAULT_MAX_CHARS = 2000`, keputusan pemilik 2026-12-08), `services/agent/email_gateway.py:191, 338-340`.
  - Di `smart_approval.py`: perintah `run_shell` > 4.000 karakter dipotong sebelum dinilai Decision/light, sedangkan `approval_policy.py:271` sudah menolak perintah > 2.000 karakter untuk aturan izinkan. `_RISKY`, `hard_block`, dan `injection_scan` tetap berjalan atas perintah penuh.
  - Di `channel_screening.py`: injeksi non-regex sesudah karakter ke-2.000 (termasuk kutipan panjang di akhir email) tidak terlihat Decision, hanya dipindai regex `injection_scan` penuh dan dibungkus `UNTRUSTED EMAIL CONTEXT`. Nama lampiran email sengaja tidak dikirim ke Decision (ADR §14.2), namun ikut masuk konteks model (`email_gateway.py:191`) tanpa pemindaian `injection_scan`.
- **R4 (rendah / risiko sisa terdokumentasi): Batasan redaksi heuristik dan pengiriman pengirim/PII ke Google Decision (termasuk free tier).** Lokasi: `services/agent/secret_redaction.py:43-49, 61-63, 130-144`, `services/agent/channel_screening.py:152-155`, `services/agent/smart_approval.py:174`.
  - `redact_secrets` berbasis pola dan tidak memakai `redact_values` terhadap nilai rahasia tersimpan di `secret_store`/`vault` yang tidak berpola (mis. kata sandi polos atau token bot Telegram `<angka>:<token>` tanpa awalan `token=`). Sudah diterima sebagai risiko sisa di ADR §14.2.
  - Bila variabel rollback `AI_SECRET_REDACTION_ENABLED=false` disetel di lingkungan, `redact_secrets` tidak menyamarkan apa pun sebelum pengiriman ke Google.
  - Penyaring kanal mengirim identitas pengirim (alamat email, ID Telegram, nomor E.164 WhatsApp), subjek, dan teks terpotong ke Google sesuai ADR §14.2; pada kunci Gemini free tier (tier tidak terdeteksi API), Google dapat memakai data itu untuk melatih model. Peringatan tetap + konfirmasi sekali di UI Settings (ADR §14.2) wajib hadir saat irisan UI dibuka.
- **Catatan efisiensi kecil (non-keamanan):** di `services/agent/email_gateway.py:336-343, 377-379`, penyaringan berjalan sebelum pengecekan `sender in self.active or sender in self._starting` (berbeda dengan Telegram/WhatsApp yang mengecek setelahnya), sehingga email serentak dari pengirim yang sama bisa memanggil Decision meski dibalas "Still working on your previous email" (dibatasi `HOURLY_LIMIT = 20`).

---

## Yang sudah diperiksa dan tampak aman

### 1. PR #868 (26b.1 — adapter Gemini Decision & `google-genai` 3.7.0)
- `services/agent/providers/gemini.py:188-201`: memanggil `client.decisions.create(model=..., input=input, questions=questions)` melalui klien `api_version="v1beta"` dan `retry_options={"attempts": 1}` (`gemini_client.py:106`, `provider_router.py:558`), mencegah SDK 3.x mengulang 429/5xx sendiri sehingga rotasi `key_pool` tetap berlaku.
- `services/agent/providers/errors.py:46-55` dan `providers/gemini.py:118-122, 196-198`: blokir keamanan (HTTP 400 dengan kode di `DECISION_BLOCK_CODES` atau HTTP 200 `prompt_feedback.block_reason`) dipetakan ke `DecisionBlocked` (`kind="permanent"`), tidak diulang dan tidak memicu failover kunci.
- `services/agent/provider_router.py:122-136, 493-510, 701-713`: peran `decide` bawaan `gemini-decision-1` hanya aktif bila provider Gemini aktif dan punya kunci; kuota harian, rotasi kunci 429, dan pencatatan biaya di `usage_calls` (`output_tokens=0`, harga $0,10/1M di `model_catalog.py:882`) berjalan konsisten.
- `services/agent/requirements.lock:722-724`: `google-genai==3.7.0` terkunci dengan dua hash SHA-256; kunci API dikirim lewat header `x-goog-api-key` (bukan query string URL).

### 2. PR #875 (26b.2 — smart approval Gemini Decision `choice`)
- **Mati bawaan:** `smart_approval=False`, `smart_approval_judge="fast"`, `smart_approval_strictness="normal"` (`approval_policy.py:36-44, 493-498`). Keberadaan kunci Gemini/role `decide` tidak menyalakan fitur maupun mengganti Judge bawaan.
- **Pemisahan untrusted (`input` vs `instructions`):** `_DECISION_QUESTIONS` (`smart_approval.py:48-61`) bersifat statis sepenuhnya; deskripsi tindakan hanya masuk parameter `input` (`smart_approval.py:95`). Untuk `write_file`/`edit`/`apply_patch`, `_raw_description` (`smart_approval.py:98-102`) hanya mengirim path target dan ringkasan (bukan isi berkas/diff).
- **Redaksi & anti-injeksi:** `redact_secrets(raw_body)[:MAX_PROMPT_CHARS]` (`smart_approval.py:174`) berjalan sebelum pemotongan untuk jalur `decision` maupun `light`. `_allows_decision` (`smart_approval.py:153`) menolak fail-closed jika `injection_scan.injection_lines(raw_body)` menemukan pola injeksi pada teks penuh.
- **Fail-safe & preset:** `_parse_decision` (`smart_approval.py:117-134`) menerima `"low"` hanya jika `type in (None, "choice")`, `choice == "low"`, `confidence` bilangan terbatas di `[0, 1]` (menolak `bool`/`NaN`/di luar rentang), dan `confidence >= ambang` preset (`0.95`/`0.85`/`0.75`). Semua galat (400 safety, 429, 5xx, jaringan, model non-Gemini `NotImplementedError`) menjadi `"high"` tanpa fallback ke `light`. Preset angka bebas ditolak 422 di `routers/approvals.py:43-44` dan `ValueError` di `approval_policy.py:516-525`.
- **Urutan `approval_policy` tidak berubah:** diff `approval_policy.py` tidak menyentuh `restrictions()` maupun `evaluate()`. Di `tools_local.py:697-754`, urutan kanal → blocklist keras → aturan tolak → aturan izinkan/sesi → smart approval → Auto → amplop → kartu tetap utuh; `mcp_call`, `secrets`, `move_files` luar folder, kata kerja `_RISKY`, `subagent`, `tainted`, dan `exec` WhatsApp tetap tidak pernah lolos smart approval.
- **Log bersih:** `smart_approval.py:146, 158, 187` hanya mencatat `type(exc).__name__`.

### 3. PR #876 (26b.3 — penyaring kanal Gmail/Telegram/WhatsApp + `mcp_manager.py`)
- **Mati bawaan per kanal:** `email_screening`, `telegram_screening`, `whatsapp_screening` semuanya `False` (`store/remote.py:31`, `store/whatsapp.py:13`). Saat mati, perilaku lama tidak berubah dan Decision API tidak dipanggil.
- **Pemisahan untrusted & tanpa lampiran:** `QUESTIONS` (`channel_screening.py:60-87`) statis sepenuhnya; hanya `Channel`, `Sender`, `Subject` (email), dan `Message` yang dikirim lewat `input`. Lampiran, nama lampiran, dan media tidak dikirim (`email_gateway.py:338`, `telegram_gateway.py:360, 463-465`, `whatsapp_gateway.py:412`). Redaksi `secret_redaction.redact_secrets` dijalankan **sebelum** pemotongan 2.000 karakter (`channel_screening.py:152-154`).
- **Autentikasi & rate limit sebelum penyaring:** pengirim tak dikenal / gagal DKIM+DMARC tidak pernah memicu penyaring (`email_gateway.py:316-327`, `telegram_gateway.py:299-304`, `whatsapp_gateway.py:281-289`), mencegah pengurasan kuota oleh pihak asing.
- **Tidak pernah membuang pesan otomatis:** ketiga gateway selalu meneruskan pesan ke `layer.receive_message` pada seluruh status (`clean`, `injection`, `suspicious`, `unrated`).
- **Fail-safe & tidak menghapus taint lama:** HTTP 400 safety / `DecisionBlocked` → `"dicurigai"` (`tainted=True`); galat lain / respons rusak → `"tidak dinilai"` + `injection_scan` tetap jalan; hasil `clean` mengembalikan `taint_source=None` (kecuali regex cocok) dan `run_context.mark_tainted` (`run_context.py:85-88`) tidak pernah menimpa atau menghapus taint yang sudah ada.
- **Tanpa kunci/PII di log, audit, maupun `app_settings`:** `channel_screening.py:106-116, 223, 315-328, 343-346` tidak pernah menulis isi pesan, subjek, pengirim, atau rahasia ke `channel_screening_labels`, `audit_log`, maupun logger. Biaya hanya masuk `usage_calls` (`origin=channel_screen_<kanal>`, `output_tokens=0`) dan tidak tampil di `/api/email`, `/api/telegram`, atau `/api/whatsapp`.
- **Perbaikan 1 baris di luar cakupan awal (`services/agent/mcp_manager.py:333-335`):** penambahan `if connection.error is None:` mencegah pengecualian teardown stdio Windows (`ExceptionGroup`) menimpa alasan penolakan yang sudah ditetapkan (terutama `tools_changed` pada pin MCP 15.9-d, serta `command_changed`, `env_denied`, `timeout`). `connection.tools` tetap kosong (`mcp_manager.py:326`), `connection.client` tetap dibersihkan di `finally` (`mcp_manager.py:337`), dan galat runtime pada koneksi sehat tetap tercatat. Dinilai **aman** tanpa regresi keamanan.

---

## Telaah manual setara `securitymaxxing:secrets`

Seluruh baris tambahan pada rentang PR #868 (`9512ce15^1..9512ce15`), PR #875 (`4adf7915^1..4adf7915`), dan PR #876 (`cae7ed2a^1..cae7ed2a`) dipindai terhadap pola kunci API Google (`AIza…`, `AQ.…`), OpenAI/Anthropic (`sk-…`), GitHub (`gh*_/github_pat_`), AWS (`AKIA…`), private key PEM, JWT, dan token Bearer, serta daftar berkas yang ditambahkan:
- **PR #868:** 0 kecocokan pola rahasia; hanya kunci dummy `decide-key-a`/`decide-key-b` di `test_decide.py`.
- **PR #875:** 4 kecocokan, seluruhnya fixture uji redaksi palsu di `services/agent/test_smart_approval.py:291-294`.
- **PR #876:** 8 kecocokan, seluruhnya fixture uji redaksi palsu di `services/agent/test_channel_screening.py:81-84, 122, 135, 223, 240, 389`.
- Tidak ada berkas `.env`, `.pem`, `.p12`, `.pfx`, `.key`, `id_rsa`, atau kredensial yang ditambahkan.
- Seluruh panggilan `logger.warning` baru hanya mencetak nama kelas pengecualian (`type(exc).__name__`), ID server/kanal, atau kode galat tetap — tanpa isi pesan, header, kunci API, atau PII. Tidak ada rahasia yang perlu dirotasi.

---

## Telaah manual setara `securitymaxxing:authz`

Aplikasi satu pengguna; batas otorisasi adalah token sesi lokal dan daftar putih `remote_access.ALLOWED` (`services/agent/remote_access.py:37-60`).

| Rute diubah / terdampak | Lokal | Remote (`web-remote`) | Validasi masukan | Pemeriksaan |
|---|---|---|---|---|
| `GET /api/approval-policy` | token sesi | ditolak (403, di luar `ALLOWED`) | — | hanya baca pengaturan (termasuk `smart_approval_judge`, `smart_approval_strictness`) |
| `PUT /api/approval-policy/settings` | token sesi | ditolak (403) | `extra="forbid"`, `Literal` preset | menolak angka bebas (422) dan nilai tak sah; diaudit tanpa rahasia |
| `GET/PUT /api/email` | token sesi | ditolak (403) | `extra="forbid"`, `email_screening: Optional[bool]` | hanya mengembalikan boolean `screening` dan `screening_last_error`; tanpa biaya/rahasia |
| `GET/PUT /api/telegram` | token sesi | ditolak (403) | `extra="forbid"`, `telegram_screening: Optional[bool]` | idem; token bot tidak pernah dikembalikan |
| `GET/PUT /api/whatsapp` | token sesi | ditolak (403) | `extra="forbid"`, `whatsapp_screening: Optional[bool]` | idem; daftar nomor tidak masuk detail audit |
| `GET /api/inbox` | token sesi | ditolak (403) | — | item `screening` punya `actionable: false`, tanpa isi pesan/subjek/pengirim/rahasia (lihat S2 & R1) |

Tidak ditemukan eskalasi rute dari `web-remote`, IDOR lintas kanal pada endpoint admin, maupun mass assignment.

---

## Batas audit

- Seluruh temuan berasal dari pembacaan kode, graf `graphify`, dan pemeriksaan pola statis; tidak ada eksploit atau panggilan API live Google yang dijalankan.
- Skill `securitymaxxing:diff`, `llm`, dan `secrets` tidak terpasang di runtime agen ini; telaah manual setara dilakukan dan hasilnya dicatat di atas.
- Uji live pemilik untuk 26b.1 (`generate`, embed, satu `decide`) belum dicatat, sehingga perilaku aktual HTTP 400 safety di server live Google (R2) belum terverifikasi langsung.
- Tampilan visual UI Settings (callout peringatan free tier + dialog konfirmasi sekali, ADR §14.2) dan label Inbox (`apps/ui`) belum dibangun pada irisan 26b.1–26b.3; jaminan antarmuka tersebut perlu diverifikasi ketika irisan UI dibuka.
