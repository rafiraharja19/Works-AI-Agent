# Riset Mendalam B — tahapan nyata, provenance, dan laporan tersimpan

Phase 293 membangun fondasi job durable. Phase 294 mengisi fondasi itu dengan riset nyata yang hemat kuota: plan tervalidasi, pencarian, pembacaan halaman, catatan claim-to-passage, rekonsiliasi, sintesis, gate provenance, dan penyimpanan hasil.

## Lifecycle dan fencing

```mermaid
sequenceDiagram
  participant API as API
  participant DB as research_jobs RPC
  participant W as Worker ber-owner
  API->>DB: INSERT job queued (idempotency per user)
  API->>DB: touch percakapan best-effort agar reload memilih job aktif
  W->>DB: research_job_claim(owner, lease)
  DB-->>W: row + fence baru, atau kosong
  W->>DB: heartbeat(id, fence, lease)
  alt heartbeat false / RPC error
    W-->>W: berhenti fail-closed
  else fence valid
    W->>W: jalankan satu tahap idempoten
    W->>DB: checkpoint(id, fence, status, snapshot)
    alt checkpoint false
      W-->>W: berhenti; pemegang fence baru melanjutkan
    else checkpoint valid
      W->>DB: heartbeat dan tahap berikutnya
    end
  end
  API->>DB: set cancel_requested
  W->>DB: finish(id, fence, cancelled/done/failed)
```

Worker hanya dimulai oleh lifespan API saat `AI_DEEP_RESEARCH=on`; satu proses membuat satu task. Claim DB, bukan semaphore lokal, adalah sumber kebenaran konkurensi global. Setelah restart, lease habis dapat diambil owner lain dengan fence lebih tinggi; owner lama tidak dapat heartbeat, checkpoint, atau finish. Galat RPC tidak pernah dianggap berhasil.

Tahap berurutan: `planning`, `searching`, `reading`, `noting`, `reconciling`, `synthesizing`, `quality`, `persisting`. Setiap panggilan model, pencarian, fetch, catatan, dan insert hasil mencatat material lebih dahulu dengan checkpoint fence yang sama. Setelah restart, tahap membaca material tersebut dan tidak memanggil ulang URL/query/passage yang telah tercatat.

```mermaid
flowchart LR
  P[Plan JSON Pydantic] --> D[Directive domain-only deterministik dari query user]
  D -->|valid atau tanpa directive| S[Search include_domains jika directive valid]
  D -->|malformed| E[Excluded tanpa fetch dan alasan parsial]
  S --> F[Dedup ranking dan filter hostname sebelum fetch]
  F -->|domain diizinkan| R[PageReader dan validasi domain URL akhir]
  F -->|domain ditolak| E[Excluded tanpa fetch dan alasan parsial]
  R -->|redirect di luar domain| E
  R -->|URL akhir diizinkan| X[Excerpt hash dan sumber included]
  X --> N[Notes claim ke passage id]
  N --> C[Reconcile conflict dan currentness]
  C --> Y[Synthesis hanya dari claims]
  Y -->|ServerError atau timeout: retry terbatas 2x memakai anggaran| Y
  Y -->|tetap gagal: laporan placeholder dan synthesizing:*| SF[Label parsial synthesis_failed tanpa repair model]
  SF --> PAR
  Y --> Q[Gate citation future date provenance bagian kosong]
  Q -->|prosa tak bersitasi dan masih ada bukti| Z[Sanitasi deterministik dicatat sanitized dan removed_lines]
  Z --> L[Isi Keterbatasan deterministik bila masih kosong]
  Q -->|sekali repair| R[Repair laporan]
  R --> L
  L --> Q2[Cek ulang gate yang sama]
  Q2 -->|bagian wajib kosong atau gate gagal| PAR[Label parsial dengan alasan]
  Q2 -->|lulus| M[Pesan assistant v2 dan web sources]
  PAR --> M
```

## HTTP dan progres

`POST /api/research` memerlukan percakapan milik pengguna dan `idempotency_key`, kemudian memakai kuota atomik `research_jobs`. Status dan SSE selalu kembali hanya untuk pemilik; SSE mengirim snapshot progres bila marker berubah serta keepalive ringan. Permintaan batal tidak membunuh task secara paksa: worker fenced membacanya sebelum tahap berikutnya lalu membuat status terminal `cancelled`.

## Anggaran dan provider

Snapshot `budget` berisi limit dan pemakaian. Tidak ada operasi yang boleh melampaui batas; snapshot ditulis bersama checkpoint. Setiap provider call memakai `provider_call_purpose("research_*")`, menambah `provider_calls` sebelum operasi, dan tidak diteruskan ketika habis. Defaultnya <=9: 1 plan + <=6 notes + 1 synthesis + <=1 repair. Lihat [capacity.md](capacity.md) dan [environment.md](environment.md).

## Pembaca halaman publik

R11 menegakkan directive sumber eksplisit dari `query` pengguna, tanpa panggilan model tambahan. Bentuk terbatas yang dikenali pada awal kalimat/klausa: `Gunakan hanya sumber resmi postgresql.org.`, `Pakai hanya sumber dari postgresql.org.`, `Hanya gunakan sumber (resmi) dari postgresql.org.` / `Hanya pakai sumber ...` / `Hanya sumber resmi dari ...` (urutan kata alternatif, ditambah 2026-10-13 setelah rerun live menunjukkan frasa ini diabaikan diam-diam), `Batasi sumber pada postgresql.org.`, `Use only official sources from postgresql.org.`, `Only use sources from postgresql.org.`, atau `Restrict sources to postgresql.org.`. Daftar maksimal tiga hostname murni dapat dipisahkan koma, `dan`/`atau` atau `and`/`or`. Mention domain biasa atau preferensi `utamakan sumber` tidak membuat pembatas; parafrasa di luar pola tersebut belum didukung dan TIDAK membatasi sumber (web terbuka); direktif eksplisit dengan target malformed, mis. `Hanya gunakan sumber yang kredibel.`, tetap gagal-tertutup seperti `Gunakan hanya sumber yang kredibel.`. Kata `hanya` di tengah kalimat (`Bukan hanya sumber dari ...`) bukan direktif. Directive dikenali dengan domain malformed memblokir search/fetch dan mencatat `invalid_source_domain_directive`, tanpa memperluas ke web umum.

Directive valid mengirim `include_domains` ke Tavily; hasil tetap diperiksa lokal karena respons provider dapat melanggar filter. Hostname URL wajib sama persis dengan domain atau subdomain dengan batas titik. Userinfo, suffix spoof (`postgresql.org.evil.test`), prefix spoof, URL malformed, dan port nonstandar ditolak. Sumber di luar daftar dicatat `included=false`, alasan `source_domain_disallowed`, sebelum reservasi fetch sehingga tidak mengonsumsi fetch atau membuka IO halaman. Kandidat checkpoint lama juga diperiksa ulang sebelum dibaca. Reservasi search/fetch dan deduplikasi saat restart tetap berlaku.

Setelah `PageReader.read`, URL akhir harus tetap di domain yang diizinkan; redirect di luar daftar dicatat `source_domain_redirect_disallowed` tanpa excerpt/hash/passage yang dapat dipakai sebagai bukti. Pemeriksaan ini berlangsung setelah reader mengikuti redirect dan tidak mencegah IO hop redirect; perlindungan SSRF reader tetap berjalan tiap hop. URL akhir yang diterima disimpan sebagai `final_url`. Sumber excluded atau ketiadaan kandidat yang diizinkan memberi alasan parsial; tahap quality menambahkan status parsial pada laporan tanpa panggilan repair tambahan khusus pembatas domain. `quality.passed=false` bila ada alasan pembatas domain, walaupun pemeriksaan sitasi/provenance lainnya lolos. Pada setiap tahap, sumber checkpoint lama di luar domain (termasuk `final_url`) disanitasi tanpa refetch; passage/claim terkait dibuang dan laporan lama yang memakai bukti tersebut diganti laporan parsial agar tidak dipersist ulang. Query tanpa directive mempertahankan argumen pencarian dan kebijakan sumber sebelumnya.

Regresi offline R11 membuktikan parser ID/EN, exact/subdomain/spoof, mention biasa, malformed tanpa IO, reservasi restart, filter kandidat, redirect akhir, dan label parsial tanpa provider call tambahan. Penerimaan live pembatas sumber belum diverifikasi setelah perubahan; laporan job uji sebelumnya di luar domain tidak menjadi bukti keberhasilan perbaikan.

Reader tidak mengikuti redirect secara otomatis. Untuk tiap hop ia mem-parse URL, validasi scheme/port/userinfo, resolve DNS, menolak seluruh jawaban non-publik, lalu meminta transport menyambung ke IP yang sudah tervalidasi. Redirect diproses ulang dari awal. Produksi memakai socket yang mempertahankan Host dan SNI hostname asal; test memakai fake transport. Ukuran, timeout, dan content type dibatasi sebelum ekstraksi title, teks bersih, serta tanggal publikasi yang tersedia.

## Provenance, gate, dan pesan hasil

Setiap sumber menyimpan URL, nomor sitasi, judul/tanggal bila tersedia, excerpt, hash konten, serta alasan `included`/`excluded`. Teks halaman adalah data tak tepercaya: ia hanya masuk prompt di blok `quote` dengan instruksi eksplisit untuk tidak mengikuti instruksi halaman. Claim tanpa `passage_ids` valid dibuang. Checkpoint `claims[]` menyimpan `source_numbers` dan `passage_ids`, lalu gate menolak sitasi ke sumber yang tidak dibaca, tanggal masa depan, dan sitasi tanpa claim provenance.

Sintesis hanya menerima claim checkpoint dan wajib menghasilkan ringkasan eksekutif, bagian `##` per sub-pertanyaan, tabel bila relevan, diagram ASCII bila ada alur (melalui `ascii_repair.repair_answer`), keterbatasan/konflik, dan sumber bernomor. Gate memberi satu perbaikan terarah; bila tetap gagal atau anggaran/waktu habis, laporan disimpan berlabel `parsial` dengan alasannya.

### Keterbatasan dan konflik sumber (Phase 295)

Sebelum sintesis, checkpoint membentuk `KETERBATASAN` deterministik: subpertanyaan yang gagal beserta alasan ramah, jumlah sumber yang tidak dibaca/dikecualikan, alasan anggaran yang habis, serta konflik angka/currentness hanya bila nomor sumbernya juga ada dalam provenance claim. Bahan ini bukan fakta baru tentang isi sumber dan dibatasi enam klausa. Prompt tetap menerima urutan `KLAIM`, `SUMBER`, dan `KONFLIK`, lalu juga menerima `KETERBATASAN`; ia mewajibkan setiap kalimat bagian Keterbatasan yang menyebut isi atau konflik sumber mempunyai sitasi `[n]` dari `SUMBER`.

Jika sanitasi atau repair membuat tepat bagian `## Keterbatasan dan konflik sumber` kosong, quality mengisinya secara deterministik hanya bila ada sumber provenance yang juga benar-benar dibaca. Sisipan memakai maksimal sepuluh nomor claim yang valid dan satu kalimat bersitasi: klausa cakupan diikuti marker sumber, atau pernyataan bahwa tidak ada konflik terdeteksi pada sumber yang dibaca. Flag `quality.limitations_generated` secara terbuka menunjukkan bahwa sisipan ini terjadi. Jalur placeholder `synthesis_failed` tidak memakai fallback ini.

Tidak ada pengecualian gate untuk bagian tersebut: `_FACTUAL`, sanitizer prosa tanpa sitasi, validasi provenance/sitasi, dan pemeriksaan `empty_section` tetap sama. Fallback hanya mencegah Keterbatasan menjadi rongga dengan kalimat yang harus lolos validator yang sama; Ringkasan Eksekutif atau bagian wajib lain yang kosong tetap menghasilkan `empty_section`.

Hasil adalah pesan `assistant` protokol v2 + `web_sources`, child dari pesan permintaan. Marker `deep_research` + `job_id` dicari sebelum insert; `result_message_id` di-finish dengan fence sesudah checkpoint. Pada tree mode, daun maju via CAS dari pesan permintaan. `conversation_status.set_ai_status(..., unread=...)` menyalakan lampu bila klien tidak mengakui percakapan sedang terbuka.

## Catatan audit Claude (Phase 293-294)

- Galat RPC sementara menggagalkan operasi itu saja (klaim/heartbeat/checkpoint = gagal-tertutup); hanya galat "fungsi/tabel tidak
  ada" (`PGRST202`, `42883`) yang menonaktifkan worker sampai proses restart.
- `SocketPageTransport` punya batas waktu TOTAL (2x `timeout_seconds`) selain timeout per operasi socket, agar server yang mengirim
  sangat lambat tidak menahan thread worker.
- Gerbang kualitas laporan: isi blok kode/diagram ASCII dan baris kepala/pemisah tabel tidak dihitung sebagai kalimat faktual
  (audit Claude 294); prosa dan sel tabel berisi fakta tetap wajib bersitasi `[n]`. Tahun tanpa tanggal ("2045") bukan tanggal.

## Phase 283-FE — discovery dan snapshot UI

`GET /health` melaporkan `features.deep_research` dari `AI_DEEP_RESEARCH` default off. Nilai true hanya menyatakan flag; kesiapan tabel/RPC belum dibuktikan. `GET /api/research?conversation_id=...` memverifikasi ownership percakapan dengan helper existing, lalu menjalankan dua SELECT owner+conversation: empat status aktif (`queued` + delapan tahap) dan satu terminal terbaru (`done/failed/cancelled`). Hasil digabung maksimum lima, urut creation menurun; terminal disertakan agar refresh hasil tidak hilang ketika browser ditutup sebelum event done.

Discovery dan GET job berbagi snapshot REST dengan `conversation_id`, `request_message_id`, `query`, status/progress/checkpoint/error/cancel/budget/result ID/timestamps. Checkpoint REST adalah material durable milik pengguna, bukan whitelist UI; lease owner/fence/idempotency tidak diekspos. SSE memakai field snapshot yang sama tetapi mereduksi checkpoint: completed_stages, subquestions id/question, notes state/reason (reserved belum completed), read_sources/search_candidates URL/title/domain/favicon/nomor/status/alasan/tanggal/subquestion_id, dan partial_reasons. Excerpt, claims, passage dan report tidak dikirim pada SSE. Metadata sumber tetap data tak tepercaya; klien wajib memvalidasi URL sebelum render tautan/gambar.

R11: job yang baru diterima memperbarui last_message_at percakapan secara best-effort sebelum respons202, sehingga reload membuka percakapan riset meskipun hasil belum dipersist. Kegagalan metadata dicatat tanpa menolak job yang sudah durable; retry idempotent tetap tidak membuat job atau provider call baru.

`status` menandakan tahap aktif; `progress.stage` dapat menandakan tahap yang baru selesai. Discovery/read/events tidak mengklaim lease, tidak menambah panggilan model atau kuota, dan tidak mengubah jalur aktif. Setelah done klien membaca ulang pesan percakapan saat scope masih sama; result ID bukan izin otomatis untuk memindahkan cabang.

```mermaid
sequenceDiagram
  participant UI as Frontend
  participant API as Router
  participant DB as Supabase
  UI->>API: GET health
  API-->>UI: features.deep_research flag
  UI->>API: GET research?conversation_id (Bearer)
  API->>DB: conversations id + user_id
  API->>DB: research_jobs conversation_id + user_id + status + bounded limit
  API-->>UI: active jobs + latest terminal (max 5)
  UI->>API: GET job/events (Bearer + Last-Event-ID)
  API->>DB: job_id + user_id
  API-->>UI: scoped progress + compact UI checkpoint
```

Job yang selesai di antara SELECT aktif dan terminal dideduplikasi berdasarkan ID; snapshot terminal terakhir menang sehingga UI tidak menerima dua state job yang sama.

## Audit Codex-vs-spec 2026-10-13: PASS sesudah redaksi

Bukti produksi (baca-saja): laporan job `ad6a3d77` memiliki `quality.passed=true` dengan `quality_sanitized=true`, tetapi
`## Ringkasan Eksekutif` dan `## Keterbatasan dan Konflik Sumber` kosong, kalimat "dua mode utama [6]:" berakhir tanpa daftar,
dan heading tertulis `## ## ...`. Sanitizer (`f53ef9a`) membuang baris tanpa sitasi lalu gate dijalankan ulang, sehingga laporan
berongga dapat lulus. Perubahan di bawah hanya memperketat gate; tidak ada panggilan model tambahan dan tidak ada rerun produksi:

- `_quality_errors` menambah `empty_section`: judul bagian tanpa isi (selain pemisah `---`) = gagal. Bagian induk yang langsung
  diikuti sub-bagian, blok kode/diagram, dan tabel dihitung sebagai isi; heading di dalam blok kode diabaikan.
- `quality` kini memuat `sanitized` dan `removed_lines` sehingga PASS tidak lagi menyembunyikan redaksi otomatis.
- `_normalize_headings` mengubah `## ## Judul` menjadi `## Judul` pada keluaran sintesis dan perbaikan.
- Untuk bagian wajib selain Keterbatasan, laporan yang isinya habis dibuang mendapat satu perbaikan model lalu label parsial
  `empty_section`. Phase 295 mengisi Keterbatasan secara deterministik bersitasi bila provenance tersedia; ini tidak berlaku untuk
  Ringkasan Eksekutif. Laporan produksi `9c4bd624` tetap akan dilabeli parsial karena Ringkasannya kosong. Perubahan ini BELUM
  dideploy (menunggu otorisasi).
- Celah yang diketahui dan belum ditutup: baris yang diawali `[` dilewati pemeriksa kalimat tak-bersitasi (dipakai untuk daftar
  sumber `[n] ...`); menyempitkannya perlu desain agar bagian Sumber tidak menghasilkan positif palsu.

## Ketahanan provider dan diagnosis galat (2026-10-13)

Dua rerun produksi (`93a8753a`, `bee3e933`) jatuh ke teks cadangan karena `ServerError` Gemini pada tahap notes dan synthesis; `GeminiResearchProvider` hanya satu panggilan, sehingga satu galat sementara bersifat final.

- `ResearchStages._model` mengulang panggilan provider maksimal 2 kali (jeda 1 dtk dan 3 dtk, `sleep` dapat diinjeksi test) hanya untuk galat sementara: kelas galat bernama `ServerError` (5xx Gemini) atau timeout/koneksi (`ReadTimeout`, `ConnectTimeout`, `WriteTimeout`, `PoolTimeout`, `TimeoutException`, `ConnectError`, `RemoteProtocolError`), dicocokkan lewat MRO. 4xx termasuk 429, `research_empty_response`, dan galat skema TIDAK diulang.
- Setiap percobaan ulang memakai `provider_calls` dan tunduk pada cap per job serta cap waktu. Bila anggaran habis, galat asli yang dinaikkan (bukan `RuntimeError` cap). Planning tidak lagi menjalankan putaran "perbaiki JSON" untuk galat sementara.
- Tahap `quality` TIDAK memanggil model repair bila `partial_reasons` memuat `synthesizing:*`: laporannya placeholder. Hasilnya `quality.errors=["synthesis_failed"]` dan label parsial, bukan `uncited_factual_sentence` yang menyesatkan.
- `material.error_details` (maks 8 entri) menyimpan `{stage, type, code, message}` dengan pesan disanitasi (kunci `AIza...`, `tvly-...`, `sk-...`, `Bearer ...`, `key=...`, `token=...` diganti `[redacted]`, maks 240 karakter). Hanya untuk diagnosis server; `routers/research.py::_ui_checkpoint` tidak meneruskannya ke UI. String `partial_reasons` tidak berubah (`noting:ServerError`).
