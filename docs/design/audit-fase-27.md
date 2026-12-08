# Audit keamanan Fase 27 (27.9)

**Selesai 2026-12-08. Verdict: lulus dengan catatan rendah (menunggu uji live pemilik).** Tidak ada temuan tinggi dan tidak ada temuan sedang. Ditemukan **5 temuan/catatan rendah (`R1`–`R5`)** yang dapat diterima sebagai risiko sisa atau dirapikan pada irisan pemeliharaan kecil sesuai keputusan pemilik. Tidak ada kode produk yang diubah pada irisan audit 27.9 ini.

**Basis:**
- PR #874 (`git diff 4fbd9f22^1..4fbd9f22`) — 27.1 A1 zoom gambar (`apps/ui/src/components/chat-file-preview-panel.tsx`).
- PR #878 (`git diff a9f7e8db^1..a9f7e8db`) — 27.3 A3 sinkron Appearance antar-jendela (`apps/ui/src/lib/appearance.ts`, `apps/ui/src/main.tsx`, `apps/ui/src/components/side-chat-window.tsx`).
- PR #880 (`git diff 92ce8ace^1..92ce8ace`) — 27.4 A4 backend STT `POST /api/stt` (`services/agent/routers/stt.py`, `services/agent/main.py`, `services/agent/test_stt.py`).
- PR #883 (`git diff 4fe41458^1..4fe41458`) — 27.5 A4 UI mikrofon `MediaRecorder` + `Settings > Chat > Voice & Input` (`apps/ui/src/components/chat-composer.tsx`, `apps/ui/src/components/settings/chat-section.tsx`).
- PR #884 (`git diff 59ecad3c^1..59ecad3c`) — 27.2 A2 izin WhatsApp pola claim → finalize (`services/agent/whatsapp_gateway.py`, `services/agent/test_whatsapp.py`).

Seluruh temuan berasal dari pembacaan diff penuh dan kode terhubung (`telegram_gateway.py`, `channels.py`, `pending_tool_calls.py`, `store/whatsapp.py`, `whatsapp_sidecar/sidecar.py`, `local_access.py`, `remote_access.py`, `provider_router.py`, `providers/gemini.py`, `providers/errors.py`, `apps/ui/src/lib/api.ts`, `apps/ui/src/routes/chat.tsx`, `apps/desktop/src/main.mjs`, `apps/desktop/src/permissions.mjs`), penelusuran graf (`graphify`), dan pemindaian pola rahasia. Tidak ada eksploit atau panggilan API Google / WhatsApp live yang dijalankan pada sesi audit ini.

**Catatan metodologi skill:** skill `securitymaxxing` (`diff`, `llm`, `secrets`, `authz`) tidak tersedia pada runtime agen ini (`Works Auditor`), sehingga seluruh pemeriksaannya dilakukan lewat telaah manual setara: audit diff penuh + kode terhubung (`diff`), batas prompt injection audio & auto-send LLM (`llm`), pemindaian pola rahasia/log/disk/PII (`secrets`), dan matriks batas otorisasi rute & izin Electron (`authz`).

---

## Temuan

Tidak ada temuan tinggi.

Tidak ada temuan sedang.

### Rendah / catatan

| # | Temuan | Lokasi | Jalur penyalahgunaan / dampak | Rekomendasi |
|---|---|---|---|---|
| R1 | Saat kartu izin WhatsApp terbuka (`number in self.pending`), perintah kill-switch `/pause` (22.6-b) dan `/new` terhalang di cabang `if number in self.pending:` dan dijawab `"Unrecognized reply. Reply with 1 or 2."` (membuat `self.pending.pop(number, None)` di `/new` baris 396 tidak terjangkau saat `pending` terisi). | `services/agent/whatsapp_gateway.py:297-310, 395-398` | Ketika kartu izin menunggu balasan angka di WhatsApp (jendela 2 menit), pemilik yang ingin segera menjalankan kill-switch `/pause` atau mereset percakapan dengan `/new` dari WhatsApp tertunda satu langkah (harus membalas `2` dulu atau memanggil dari Desktop/Telegram). Tidak membuka persetujuan tak sah atau eksekusi tanpa izin; kartu tetap kedaluwarsa otomatis setelah 120 detik. | Evaluasi `automation_pause.command` (dan opsional `/new`) sebelum cabang `if number in self.pending:` — sama seperti `/stop` di baris 298 — agar paritas operasional dengan Telegram (yang menerima `/pause` saat kartu inline terbuka) terjaga. |
| R2 | Parser durasi biner WebM/Ogg di `POST /api/stt` bersifat *best-effort* (`None` dianggap lolos) dan memiliki celah validasi pada wadah manipulatif. | `services/agent/routers/stt.py:328-492, 495-567` | Proses lokal yang sudah memiliki `WORKS_API_TOKEN` dapat mengirim (i) WebM berisi header EBML `DocType=webm` tanpa `Segment`/`Cluster` atau elemen berukuran *unknown* sebelum `Cluster` (baris 482) → `probed=None`, lolos bila `duration_seconds` tidak diisi; (ii) WebM dengan > 20.000 `SimpleBlock` (mis. frame Opus 2,5 ms) → pemindaian berhenti pada `_MAX_CONTAINER_ITERATIONS` sebelum akhir rekaman; (iii) Ogg berantai (*chained Ogg*) multi-serial → baris 542 hanya menjumlahkan `page_serial == serial` stream pertama; atau Vorbis dengan `sample_rate` palsu sangat besar. Dampak sangat terbatas karena rute ditolak `403` dari `web-remote`, wajib token sesi lokal, dan tetap terkekang batas keras 5 MB serta rate limit 20/menit. | Bila ingin memperketat di pemeliharaan mendatang: tolak WebM tanpa `Segment`/durasi terukur saat `duration_seconds` kosong, serta hitung seluruh serial pada Ogg berantai. Dapat diterima sebagai risiko sisa karena batas 5 MB + token lokal + 20/menit sudah membatasi penyalahgunaan. |
| R3 | Ketidakselarasan kecil batas UI terhadap backend: (a) tombol Mic tampil di browser `web-remote` padahal `POST /api/stt` ditolak `403`; (b) auto-stop 120 detik UI bisa sedikit melewati 120,0 detik pada biner WebM. | `services/agent/remote_access.py:37-60`; `apps/ui/src/components/chat-composer.tsx:555-561, 614-621, 647-649`; `services/agent/routers/stt.py:561` | (a) Fail-closed di gerbang remote (`403 not_available_remotely`) aman, namun pengguna di `web-remote` baru melihat galat setelah selesai merekam. (b) Timer 500 ms berhenti pada `elapsed >= 120` dan mengirim `duration_seconds=120.00`, tetapi flush akhir `MediaRecorder` Chromium dapat menghasilkan wadah WebM berdurasi ~120,2–120,5 detik yang ditolak backend (`effective > 120.0` → `400 audio_too_long`). | (a) Sembunyikan tombol Mic saat `isRemoteBrowser()` (atau izinkan `POST /api/stt` di `remote_access.ALLOWED` pada Fase 32 bila diinginkan pemilik). (b) Beri sedikit kelonggaran pada stop UI (mis. hentikan pada 119 dtk) atau toleransi 1–2 dtk pada probe biner bila terjadi di uji live. |
| R4 | Kondisi balapan klik ganda pada tombol Mic saat `navigator.mediaDevices.getUserMedia({ audio: true })` masih menunggu. | `apps/ui/src/components/chat-composer.tsx:571-613` | Karena `voiceState` baru berubah ke `"recording"` di baris 613 setelah `getUserMedia` selesai, dua klik cepat sebelum izin selesai membuka dua `MediaStream`/`MediaRecorder` paralel. Panggilan kedua menimpa `mediaStreamRef.current`, `mediaRecorderRef.current`, dan `recordingTimerRef.current` tanpa menghentikan yang pertama, sehingga track mikrofon pertama dapat tetap aktif dan mengirim `POST /api/stt` kedua saat timer 120 detik berakhir. Di Electron izin diberikan cepat oleh `setPermissionRequestHandler` sehingga jendela balapan sempit (lebih mungkin di mode browser saat dialog izin tampil). | Tambahkan guard ref `startingRecordingRef` (atau state `"starting"`) sebelum `await getUserMedia`, dan lepaskan di `finally`/cleanup. |
| R5 | Risiko sisa pada `Auto-send after transcription` (mati bawaan) dan pengiriman audio lewat kunci Gemini free tier. | `apps/ui/src/components/chat-composer.tsx:70-73, 707-713`; `apps/ui/src/routes/chat.tsx:221-233, 620-628`; `apps/ui/src/components/settings/chat-section.tsx:124` | Bila pemilik menyalakan `autoSend`, transkrip dari Gemini langsung dikirim lewat `submitMessage(nextText)` tanpa ditinjau pengguna dulu — termasuk menafsirkan perintah slash seperti `/auto` (yang langsung mengganti mode percakapan ke Auto di desktop) atau mengirim teks ke `answerTarget` (catatan: untuk kartu izin, `answerTarget` selalu mengirim `"deny"` di `chat.tsx:626`, tidak pernah menyetujui, dan kartu rahasia `request_secret` dikecualikan di `chat.tsx:621`). Selain itu, sebagaimana penyaring kanal (26b), audio yang dikirim dengan kunci Gemini free tier tunduk pada kebijakan pelatihan data Google (tier kunci tidak dapat dideteksi API). | Risiko sisa terdokumentasi: `autoSend` sudah mati secara bawaan dan `PaneNote` privasi sudah tampil di `Settings > Chat > Voice & Input`. Opsional di masa depan: nonaktifkan interpretasi perintah slash `/auto` saat berasal dari `autoSend` suara, atau tambahkan catatan singkat soal kunci gratis. |

---

## Yang sudah diperiksa dan tampak aman

### 1. PR #884 (27.2 — izin WhatsApp pola claim → finalize, `services/agent/whatsapp_gateway.py`)
- **Autentikasi pengirim sebelum menyentuh state kartu:** `handle_message` (`whatsapp_gateway.py:281-293`) menolak grup (`is_group`), pesan dari akun sendiri (`from_me`), server di luar `DM_SERVERS` (`s.whatsapp.net`, `lid`), nomor yang gagal normalisasi E.164 (`sender_number` memeriksa `sender_alt` lalu `sender` khusus `s.whatsapp.net`), serta nomor di luar daftar putih `wa_store.number_allowed(number)` (ditutup `_note_unknown` + `return`), diikuti rate limit `HOURLY_LIMIT = 30`. Pengirim tak terautentikasi tidak pernah dapat menjangkau `self.chats`, `self.pending`, maupun `_answer_pending`.
- **Pola claim → finalize setara (dan lebih ketat dari) Telegram:** di `_answer_pending` (`whatsapp_gateway.py:523-582`):
  - Melewati item yang sedang `active` atau `_starting` (`baris 525-526`) tanpa menyentuh `self.pending`.
  - Memvalidasi kedaluwarsa (`APPROVAL_TTL_SECONDS = 120`, `baris 530-534`) dan pola angka `REPLY_PATTERN` + rentang `1..len(options)` (`baris 537-541`) **sebelum** klaim/pop.
  - Tidak ada `await` di antara pemeriksaan `number in self.active or number in self._starting` (baris 525) dan klaim atomik `self._starting.add(number)` (baris 546), sehingga dua balasan serentak dari nomor yang sama hanya dapat mengklaim sekali.
  - Memverifikasi ulang kartu aktif di server lewat `layer.pending_approval(conversation_id)` dan mencocokkan `str(current.get("id")) == pending["pending_id"]` (`baris 549-553`).
  - Memanggil `layer.answer_approval(...)`, menangani `HTTPException` 400/404/409 (non-`resume_in_progress`) dengan membersihkan kartu, sementara 409 `resume_in_progress` dan 503/galat sementara mempertahankan kartu tanpa kehilangan.
  - Finalisasi (`self._clear_pending(number, pending)` lalu `self.active[number] = run`, `baris 571-572`) terjadi **hanya setelah** `answer_approval` berhasil dan **sebelum** `finally: self._starting.discard(number)` melepas klaim, menutup celah balapan pop-vs-finalize.
- **Tidak ada deny diam-diam:** balasan tak dikenal dibalas `"Unrecognized reply. Reply with 1 or 2."` sambil menjaga kartu tetap terbuka; kartu kedaluwarsa dibersihkan dengan `_clear_pending`, dicatat audit `blocked`, dan dibalas `"That approval expired. Send your request again if you still need it."` tanpa memanggil `answer_approval`. Pesan baru setelahnya menggeser `active_leaf_id` sehingga baris `pending_tool_calls` lama otomatis tidak lagi cocok jalur aktif (`pending_tool_calls.py:39`).
- **Dua kartu bersamaan tidak saling menimpa:** `self.pending` dikunci per `number` (dua nomor berbeda terpisah sepenuhnya), `_clear_pending` memakai identitas objek (`self.pending.get(number) is pending`, `baris 520`), kartu berantai dalam satu giliran dibersihkan sebelum `_follow` menulis kartu berikutnya, dan perubahan kartu dari Desktop ditolak oleh pemeriksaan `pending_id` (`baris 550`). Pilihan `approve_session` tetap disaring keluar di `_ask` (`baris 485`) dan alur `_send_connect_question` (26c.5) tetap utuh.

### 2. PR #880 (27.4 — backend STT `POST /api/stt`, `services/agent/routers/stt.py`)
- **Validasi batas kepercayaan:** hanya menerima `multipart/form-data` atau body biner langsung `audio/webm`/`audio/ogg` (`415` untuk tipe lain); batas ukuran keras 5 MB ditegakkan pada `Content-Length`, streaming `_read_bounded_body`, `on_part_data`, dan `_validate_audio` (`413 audio_too_large`); batas durasi 120 detik ditegakkan atas `duration_seconds` (menolak `NaN`/negatif/`Inf`) dan probe wadah biner WebM/Ogg di memori (`400 audio_too_long`); field multipart dibatasi whitelist `{"audio", "language", "duration_seconds"}`, maks 4 bagian, field non-audio maks 256 byte, dan `language` divalidasi regex BCP-47 (`_LANGUAGE_RE`).
- **Audio tidak ke disk, log, DB, maupun audit:** `_parse_multipart_in_memory` menggunakan `python_multipart.multipart.MultipartParser` langsung di memori (menghindari `SpooledTemporaryFile` FastAPI untuk audio > 1 MB). Tidak ada penulisan audio/transkrip ke disk, SQLite, maupun `audit_log`; `usage_calls` hanya mencatat angka token/biaya standar lewat `QuotaGuardedAdapter`. Satu-satunya `logger.warning` (`baris 609-615`) hanya mencetak `STT_MODEL`, `code`, `type(exc).__name__`, dan `upstream_diagnostic(exc)` (token status/reason huruf besar dari regex `_SAFE_TOKEN_RE` di `providers/errors.py:13, 92-103`) — bebas kunci API, header, audio, dan transkrip.
- **Auth Bearer & rate limit:** terdaftar di aplikasi utama di bawah `LocalAccessMiddleware` (Host loopback + Origin + `Authorization: Bearer <WORKS_API_TOKEN>`, gagal tertutup 503 tanpa token); tidak masuk `remote_access.ALLOWED` sehingga ditolak `403` dari `web-remote`; `KeyedLimiter` membatasi 20 permintaan/menit per sumber sebelum membaca body (`429 rate_limited` + `Retry-After: 60`).
- **Pemetaan galat non-500 & key pool:** `_check_gemini_provider_ready()` memeriksa provider Gemini aktif dan memiliki minimal satu kunci valid lewat `key_pool.refs_for(provider_row)` (`503 stt_provider_disabled` / `stt_no_api_key` / `stt_provider_unavailable`); pemanggilan memakai `provider_router.adapter_for_model(STT_MODEL, lambda: gemini_client.client)` yang memanfaatkan `KeyPoolAdapter` (rotasi/failover 429 & 401/402) + `QuotaGuardedAdapter` (batas harian + metrik); semua pengecualian penyedia dipetakan `_map_provider_error` ke kode jelas `429`/`502`/`503`/`504` dengan pesan statis tanpa membocorkan kunci atau isi galat upstream.
- **Batas LLM (`securitymaxxing:llm`):** `TurnRequest` dipanggil dengan `tools=None`, `temperature=0.0`, `max_output_tokens=2048`, dan `_STT_SYSTEM_INSTRUCTION` eksplisit melarang mengikuti instruksi atau menjawab pertanyaan yang diucapkan dalam audio.

### 3. PR #883 (27.5 — UI mikrofon `MediaRecorder` + `Settings > Chat > Voice & Input`)
- **Audio tidak disimpan di klien setelah kirim:** `chunks` hanya array lokal di closure `dictate()` (`chat-composer.tsx:594`) yang langsung dikosongkan (`chunks.length = 0`) saat selesai membuat `Blob`, saat gagal/kelebihan ukuran, atau saat unmount (`baris 627, 636, 651, 669`). Tidak ada penyimpanan ke `localStorage`, `sessionStorage`, `IndexedDB`, `URL.createObjectURL`, maupun state React. Seluruh track `MediaStream` dimatikan via `cleanupRecording()` (`baris 568, 646`) dan saat unmount (`baris 351`), serta permintaan `/api/stt` yang sedang berjalan dibatalkan dengan `AbortController` (`baris 340`).
- **Token auth tidak bocor:** panggilan `/api/stt` melewati `apiJson` (`apps/ui/src/lib/api.ts:224-244`), yang hanya mengirim header `Authorization: Bearer` ke `apiBase` lokal. `localStorage` kunci baru `works.voiceSettings` hanya menyimpan `{ language, autoSend }` tervalidasi whitelist `VALID_VOICE_LANGUAGES` (`chat-composer.tsx:63, 76-106`).
- **Izin mikrofon & batas klien:** Electron hanya memberi izin `"media"` kepada `isTrustedUrl(url)` (`app://works/` atau dev URL; `apps/desktop/src/permissions.mjs:5-7`, `main.mjs:812-813`). Penolakan izin (`NotAllowedError`/`PermissionDeniedError`/`SecurityError`), perangkat tidak ada, atau mikrofon sibuk ditangani bersih oleh `describeMicError` (`chat-composer.tsx:153-165`). Batas 5 MB dan 120 detik ditegakkan di klien sebelum mengunggah, dan galat backend ditampilkan lewat `notify.error`. `Settings > Chat > Voice & Input` (`chat-section.tsx:106-125`) menampilkan catatan privasi *"Audio is sent to Google Gemini for transcription and is not stored by Works."* tanpa gaya lokal baru.

### 4. PR #874 (27.1 — zoom gambar) & PR #878 (27.3 — sinkron Appearance)
- **27.1 (`chat-file-preview-panel.tsx:598-622`):** perubahan minimal (urutan `Zoom out` → `{zoom}%` → `Zoom in`), memakai `IconButton` `variant="secondary"` dan token desain (`border-emphasis bg-surface text-foreground hover:bg-surface-2`, `tabular-nums`); **0 gaya lokal / warna hex baru**, tanpa dampak keamanan.
- **27.3 (`appearance.ts:127-151`, `main.tsx:18`, `side-chat-window.tsx:23-28`):** `handleAppearanceStorage` mengabaikan non-`localStorage` (`event.storageArea !== window.localStorage`), hanya menanggapi kunci terdaftar (`null`, `works.theme`, `works.uiSize`, `works.appearance`, `works.textSize`), dan seluruh pembacaan melewati whitelist/normalisasi ketat (`isThemeChoice`, `UI_SIZE_VALUES`, `normalizeAppearance` termasuk `CODE_FONT_PATTERN = /^[A-Za-z0-9 ,"'-]*$/` dengan batas 120 karakter sebelum memasang `--font-code-user`). Tidak ada pembacaan mentah `event.newValue` ke DOM/`innerHTML`/CSS sehingga **tidak membuka vektor XSS maupun CSS injection**. Penghitung pelanggan `storageSubscribers` + pelepas idempotent mencegah duplikasi/kebocoran listener. Tidak ada gaya lokal baru.

---

## Telaah manual setara `securitymaxxing:secrets`

Seluruh baris tambahan pada lima rentang PR Fase 27 (`4fbd9f22^1..4fbd9f22`, `a9f7e8db^1..a9f7e8db`, `92ce8ace^1..92ce8ace`, `4fe41458^1..4fe41458`, `59ecad3c^1..59ecad3c`) dipindai terhadap pola kunci API Google (`AIza…`), OpenAI/Anthropic (`sk-…`), GitHub (`gh*_/github_pat_`), AWS (`AKIA…`), private key PEM, JWT, dan token Bearer, serta daftar berkas baru yang ditambahkan:
- **PR #874 (27.1):** 0 kecocokan.
- **PR #878 (27.3):** 0 kecocokan.
- **PR #880 (27.4):** 2 kecocokan, seluruhnya fixture uji palsu di `services/agent/test_stt.py:515` (`"Bearer session-secret-token"`) dan `services/agent/test_stt.py:535` (`"AIzaSySecretKeyNeverLogged1234567890"`).
- **PR #883 (27.5):** 0 kecocokan.
- **PR #884 (27.2):** 0 kecocokan.
- Tidak ada berkas `.env`, `.pem`, `.key`, `.sqlite`, audio, atau kredensial yang ditambahkan.
- Seluruh panggilan log baru (`routers/stt.py:609-615`) hanya mencetak nama model, kode galat, `type(exc).__name__`, dan token diagnostik aman dari `upstream_diagnostic(exc)` — tanpa kunci API, audio, atau transkrip. Tidak ada rahasia yang perlu dirotasi.

---

## Telaah manual setara `securitymaxxing:authz`

Aplikasi satu pengguna; batas otorisasi adalah `LocalAccessMiddleware` (loopback + Origin + `Bearer WORKS_API_TOKEN`), daftar putih `remote_access.ALLOWED` (`services/agent/remote_access.py:37-60`), daftar nomor E.164 `wa_store.number_allowed`, dan daftar izin Electron `ALLOWED_PERMISSIONS`.

| Permukaan baru / diubah | Lokal | Remote (`web-remote`) | Kanal / Electron | Validasi masukan | Pemeriksaan |
|---|---|---|---|---|---|
| `POST /api/stt` | wajib `Bearer WORKS_API_TOKEN` + loopback + Origin | ditolak (`403 not_available_remotely`, di luar `ALLOWED`) | — | MIME whitelist (`audio/webm`, `audio/ogg`), 5 MB, 120 dtk, BCP-47, field whitelist, 20 req/mnt | gagal tertutup 503 tanpa token; audio di memori saja; lihat R2 & R3 |
| Persetujuan WhatsApp (`whatsapp_gateway.py`) | — | — | hanya DM E.164 di `wa_store.number_allowed`, rate limit 30/jam | hanya angka `1..N`, TTL 120 dtk, verifikasi `pending_id` di server, pola `claim → finalize` | pengirim asing/grup/`from_me` dibuang; `approve_session` tidak ditawarkan; tidak ada deny diam-diam; lihat R1 |
| Izin mikrofon Electron (`permissions.mjs`) | — | — | `"media"` hanya untuk `isTrustedUrl(url)` (`app://works/` atau dev URL) | cek `setPermissionRequestHandler` + `setPermissionCheckHandler` | origin eksternal / iframe asing selalu ditolak |
| Sinkron `storage` UI (`appearance.ts`, `chat-composer.tsx`) | sama-origin `app://works` | sama-origin tailnet | antar-jendela `localStorage` | whitelist tema/ukuran/field/bahasa + `CODE_FONT_PATTERN` | tidak ada injeksi CSS/XSS dari `StorageEvent` |

Tidak ditemukan eskalasi rute dari `web-remote`, bypass autentikasi, maupun kebocoran token lintas batas kepercayaan.

---

## CHECKLIST UJI LIVE PEMILIK

Pengujian ini dijalankan pemilik pada build lokal / Electron nyata (dengan WhatsApp terhubung nomor kedua dan kunci Gemini aktif) sebelum menutup gerbang 27.9.

### Bagian A — Izin dari WhatsApp (27.2)

Prasyarat: kanal WhatsApp menyala (`Settings > Remote > WhatsApp`), terhubung QR ke nomor kedua, dan nomor HP penguji terdaftar di `Allowed numbers`. Siapkan satu folder izin `readwrite` agar agent dapat memicu `write_file` atau `run_shell`.

- [ ] **A1. Kartu izin muncul dan balasan `1` menyetujui:**
  1. Dari HP terdaftar, kirim pesan ke Works di WhatsApp yang memicu aksi tulis/shell (mis. `"Buat berkas tes-wa.txt berisi halo di folder izin"`).
  2. **Harapan:** muncul kartu persetujuan bernomor (`1. Allow once`, `2. Deny`, tanpa opsi izin sesi) dengan keterangan *"Reply with the number within 2 minutes."*
  3. Balas tepat `1` dalam waktu < 2 menit.
  4. **Harapan:** berkas `tes-wa.txt` dibuat, giliran berlanjut sampai jawaban akhir tiba di WhatsApp, dan `Settings > Diagnostics` (audit) mencatat `whatsapp_approval` = `approved` diikuti `executed`.
- [ ] **A2. Balasan tak dikenal tidak membatalkan kartu:**
  1. Picu kartu izin baru (mis. `"Buat berkas tes-wa-2.txt berisi uji"`).
  2. Sebelum menjawab `1` atau `2`, balas teks bukan angka (mis. `oke` atau `9`).
  3. **Harapan:** WhatsApp membalas `Unrecognized reply. Reply with 1 or 2.` dan berkas **belum** dibuat; tidak ada deny diam-diam.
  4. Segera (masih dalam 2 menit) balas `1` (atau `2` untuk uji tolak).
  5. **Harapan:** kartu masih terbuka dan jawaban `1`/`2` tersebut diproses normal (berkas dibuat bila `1`, atau ditolak bersih bila `2`).
- [ ] **A3. Kartu kedaluwarsa (> 2 menit) tanpa deny diam-diam:**
  1. Picu kartu izin baru (mis. `"Buat berkas tes-wa-exp.txt berisi kedaluwarsa"`).
  2. Tunggu **lebih dari 2 menit** (mis. 2 menit 15 detik), lalu balas `1`.
  3. **Harapan:** WhatsApp membalas `That approval expired. Send your request again if you still need it.`, berkas **tidak** dibuat, dan audit mencatat `whatsapp_approval` = `blocked` (`balasan persetujuan kedaluwarsa`).
  4. Kirim pesan chat biasa sesudahnya (mis. `"Halo, cek status"`).
  5. **Harapan:** chat berjalan normal (tidak menggantung di kartu lama).
- [ ] **A4. Pengirim tak terdaftar (opsional cepat):**
  1. Kirim pesan `1` dari nomor lain yang **tidak** ada di `Allowed numbers` (atau dari grup) saat ada kartu terbuka untuk nomor utama.
  2. **Harapan:** pesan diabaikan tanpa balasan, kartu milik nomor utama tetap aman dan tidak disetujui.

### Bagian B — Input Suara / STT di Electron (27.4 & 27.5)

Prasyarat: aplikasi desktop Electron berjalan dengan mikrofon terpasang dan kunci API Google Gemini aktif di `Settings > Models & keys`.

- [ ] **B1. Rekam dan transkripsi di Electron (bahasa otomatis & petunjuk bahasa):**
  1. Buka `Settings > Chat > Voice & Input`; pastikan `Language` = `Auto-detect`, `Auto-send after transcription` = mati, dan catatan privasi *"Audio is sent to Google Gemini for transcription and is not stored by Works."* tampil.
  2. Di chat, klik tombol **Mic** pada composer.
  3. **Harapan:** pil `Recording · 0:XX / 2:00` tampil dan tombol Mic berubah menjadi ikon **Stop**; ucapkan satu kalimat jelas (3–5 detik), lalu klik **Stop**.
  4. **Harapan:** pil `Transcribing…` tampil sesaat, lalu teks transkrip masuk ke kolom composer (tidak langsung terkirim); indikator mikrofon OS padam.
  5. Ulangi dengan mengubah `Language` ke `Indonesian` dan menyalakan `Auto-send after transcription` → verifikasi transkrip bahasa Indonesia langsung terkirim sebagai pesan chat; matikan lagi `Auto-send` sesudahnya.
  6. Periksa folder data Works dan log backend (`desktop/logs/backend.log`) → tidak ada berkas `.webm`/`.ogg` tersisa dan tidak ada teks audio/kunci API tercetak di log.
- [ ] **B2. Batas durasi 2 menit (120 detik):**
  1. Klik tombol **Mic** dan biarkan merekam hingga penghitung mencapai `2:00`.
  2. **Harapan:** perekaman berhenti otomatis tepat di `2:00`, track mikrofon padam, dan tidak ada rekaman tak terbatas. *(Catat bila backend menolak dengan `Audio recording is too long` akibat kelebihan < 1 detik saat flush WebM — lihat temuan R3.)*
- [ ] **B3. Tanpa kunci Gemini (atau provider Gemini dimatikan):**
  1. Nonaktifkan sementara provider Google Gemini di `Settings > Models & keys` (atau uji pada profil tanpa kunci Gemini).
  2. Klik **Mic**, rekam 2 detik, lalu klik **Stop**.
  3. **Harapan:** muncul notifikasi galat jelas non-500 (`Google Gemini is disabled...` atau `Voice transcription requires a Gemini API key...`), status kembali `idle` (tombol Mic tidak macet), dan tidak ada kunci atau stack trace bocor. Nyalakan kembali Gemini sesudahnya.
- [ ] **B4. Galat penyedia (mis. jaringan diputus / kunci salah sementara):**
  1. Putus jaringan sebentar (atau uji dengan kunci sementara tak valid pada lingkungan uji terpisah), rekam 2 detik, lalu klik **Stop**.
  2. **Harapan:** muncul pesan galat ramah (`Could not reach Google Gemini...` / `The Gemini API key was rejected...`), bukan 500 mentah, tanpa membocorkan kunci di toast maupun `backend.log`, dan composer kembali normal.

### Bagian C — Cek Visual Cepat 27.1 & 27.3 (opsional pendamping)

- [ ] **C1. Zoom gambar (27.1):** buka pratinjau lampiran gambar di tema terang dan gelap → urutan tombol `-`, `100%`, `+` terbaca kontras dan klik `+`/`-` mengubah persen.
- [ ] **C2. Sinkron Appearance (27.3):** buka jendela OS Side Chat, lalu ubah Theme / Interface size / Transcript font di `Settings > Appearance` → jendela Side Chat langsung berubah tanpa muat ulang.

---

## Batas audit

- Seluruh temuan berasal dari pembacaan kode, graf `graphify`, dan pemeriksaan pola statis; tidak ada eksploit, uji beban, atau panggilan API live Google/WhatsApp yang dijalankan pada sesi ini.
- Skill `securitymaxxing` (`diff`, `llm`, `secrets`, `authz`) tidak terpasang di runtime agen ini; telaah manual setara dilakukan dan hasilnya dicatat di atas.
- Pengujian perilaku live di perangkat pemilik (izin WhatsApp nyata dengan `neonize`, perekaman mikrofon Electron 120 detik pada Chromium aktual, serta respons error penyedia Gemini nyata) bergantung pada eksekusi **CHECKLIST UJI LIVE PEMILIK** di atas.
