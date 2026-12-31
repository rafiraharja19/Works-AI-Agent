# 🔌 Gemini Client Works

## R01 producer drawing_diagram (2026-10-10)

R01 menggantikan status NOT_IMPLEMENTED pada snapshot QA di bawah; report QA historis tetap dipertahankan. `_run_agentic_loop` mengirim marker internal `(__diagram_progress__, True)` sebelum validasi argumen tool **render_diagram yang dideklarasikan**, lalu marker False setelah validasi dan penyerahan artifact (atau percobaan invalid). Iterator sungguh berhenti pada yield sebelum validator berjalan, sehingga pipeline async dapat menerbitkan stage dahulu. Tidak membawa nama/judul/body/argumen tool privat dalam status, tidak menambah provider call, dan tidak mengaktifkan flag artifact tools.

Finalizer bersama menerjemahkan marker menjadi `status: drawing_diagram` lalu `generating`. Percobaan invalid yang diperbaiki memiliki tahap nyata per percobaan; status bukan keberhasilan Mermaid atau SVG. Undeclared/flagoff, plan-only, dan render non-diagram tidak mengirim marker ini. Marker nonteks tetap melewati quality gate existing; artifact buffered masih mengikuti pemilihan pass existing. Capability repair model mempertahankan tahap `expanding`; payload diagram hasil repair memperoleh tahap drawing hanya saat finalizer benar-benar menyusun payload/segmen, bukan selama panggilan repair yang tidak diinstrumentasi.

Uji R01: SDK/validator/finalizer/ASGI asli, provider fake; ordering sebelum validator, normal/resume v1/v2, valid/invalid/repair, error/cancel/pause, serta tag default tooloff. Export baru `r01-diagram-*.sse` dan JSON; payload/body SVG grammar dan provider live tetap gate tersendiri.

## Snapshot QA hook drawing_diagram sebelum R01 (Phase 281C-DIAGRAM-QA, 2026-10-10)

`test_drawing_diagram_hook.py` menjalankan adapter SDK provider tiruan melalui fungsi `generate_agentic_stream` / `resume_agentic_stream` asli, `_run_agentic_loop`, `artifact_tools.validate_call`, finalizer dan endpoint ASGI normal/resume v1/v2. Diagram valid diterima dan dipersist, argumen invalid mendapat function_response `invalid_arguments`, perbaikan model tiruan valid diterima, dan tool di luar deklarasi saat flagoff ditolak `tool_unavailable`. Counter mencatat callback `models.generate_content_stream` nyata pada adapter fake; tidak mengukur panggilan provider live.

**Acceptance stage `drawing_diagram`: NOT_IMPLEMENTED.** Render artifact tidak mengirim `__tool_call__` normal; loop mengirim `__artifact__` setelah validasi, finalizer meneruskannya sebagai artifact/segment, tanpa stage ini. Rencana diagram/tool tersedia saja tidak menghasilkan artifact atau progres palsu. Uji diagnosis absence lulus tidak berarti hook diimplementasikan. Tidak ada perubahan runtime dalam QA ini.

Backend menerima `flowchart TD\n A -->` karena validator memeriksa prefix/struktur payload, bukan grammar Mermaid lengkap atau SVG. Renderer browser, kepatuhan model nyata, latency/biaya serta status aktif selama generasi belum diuji. Uji lokal: delapan test diagnosis dengan kasus valid/invalid/perbaikan/plan-only/non-diagram/flagoff/tag dan prefix-only. Bukti ekspor aktual: `.orchestration/diagram-hook-summary.json` serta `.sse`; report `.orchestration/report-281C-DIAGRAM-QA.md`.


`gemini_client.py` -- satu-satunya modul yang bicara langsung ke Gemini API. **Berisi 4 jalur generate yang berbeda**, dipakai di konteks berbeda-beda; versi lama dokumen ini hanya menjelaskan yang pertama (`generate`).

```python
client = LiveClient()  # build_client() (timeout HTTP) baru dipanggil saat pertama dipakai
FALLBACK_MODELS = ["gemini-3.5-flash", "gemini-3.6-flash", "gemini-3.5-flash-lite"]  # 3 model, bukan 2
MAX_TOOL_ITERATIONS = 8
```

## Timeout HTTP (Phase 244)

`build_client()` membuat klien dengan `http_options={"timeout": AI_GEMINI_HTTP_TIMEOUT_MS}`.
Klien modul `gemini_client.py` dibuat melalui factory ini saat pertama dipakai (bukan saat impor, karena membaca kunci membuka database) dan dipakai bersama oleh `chat_pipeline`.
Atribut `gemini_client.client` tetap tersedia untuk pemanggil dan patch pada pengujian.

`AI_GEMINI_HTTP_TIMEOUT_MS` dibaca dari environment saat `gemini_client.py` diimpor, dalam
milidetik. Nilai harus berupa integer positif; default adalah `120000` ms (120 detik).
Environment yang kosong, bukan integer, nol, atau negatif memakai default yang sama.
Pengaturan ini memberi batas timeout HTTP pada SDK Gemini, tanpa mengubah kebijakan retry
atau fallback. Contoh override: `AI_GEMINI_HTTP_TIMEOUT_MS=60000` untuk 60 detik.

## Perubahan struktural penting

Semua fungsi generate sekarang menerima **`contents: list`** (payload multi-turn `[{role, text}]` dari `prompt_builder.py`) + **`system_instruction: str`** terpisah -- BUKAN satu `prompt: str` gabungan seperti versi lama dokumen ini. `_build_contents()` mengubah `contents` jadi `types.Content` SDK, dan kalau ada `file_refs`, part file disisipkan ke AWAL parts turn TERAKHIR (bukan `[file_ref, prompt]` sederhana seperti dulu).

Sejak Product Phase 2, fungsi generate juga menerima `telemetry: Optional[ResponseTelemetry]`.
Parameter ini hanya mengumpulkan metadata provider dan lifecycle; tidak mengubah teks,
routing, temperature, maupun fallback policy. Bila telemetry dinonaktifkan lewat
`AI_RESPONSE_TELEMETRY_ENABLED=false`, jalur generate tetap berjalan seperti biasa.

## 1. `generate()` + `generate_with_fallback()` -- non-streaming, PUNYA fallback

Dipakai jalur lama (`/api/chat-v2`, `run_new_chat_pipeline`) dan pemanggilan sekali-jalan lain (mis. auto-generate judul percakapan).

```
generate(contents, model, system_instruction, file_refs, temperature=0.7)
  -> coba _generate_once(model) sekali
  -> gagal? -> generate_with_fallback(failed_model=model)
       -> iterasi FALLBACK_MODELS (skip yang baru gagal)
       -> semua gagal -> "Maaf, saya sedang mengalami kendala saat memproses permintaan tersebut."
```

`_generate_once()`: satu request non-streaming (`client.models.generate_content`), raise `RuntimeError` kalau response teks kosong (memicu fallback). Parameter
`max_output_tokens` bersifat opsional dan hanya dipakai harness diagnosis; pemanggil
produksi tidak mengisinya sehingga default output produksi tidak berubah.

## 2. `generate_stream()` -- streaming, PUNYA fallback (sebelum token pertama)

Dipakai untuk kasus streaming TANPA tool-calling (**tidak diverifikasi ada pemanggil aktifnya di aplikasi saat ini** -- kedua endpoint chat yang ada memakai `generate()` atau `generate_agentic_stream()`, bukan fungsi ini; kemungkinan disiapkan untuk kebutuhan mendatang atau sisa dari iterasi sebelum tool-calling ditambahkan).

Iterasi `[model] + FALLBACK_MODELS` (model utama dicoba duluan, tidak diulang di daftar fallback). Kalau chunk pertama SUDAH ter-yield lalu model itu error di tengah jalan, exception di-raise langsung (TIDAK pindah model lagi -- menghindari respons campuran dari dua model berbeda). Kalau belum ada chunk sama sekali dan semua kandidat gagal: `RuntimeError("Semua model Gemini gagal merespons (stream).")`.

## 🗺️ Diagram: jalur generate dan pemanggilnya

Sumber: bagian 1-4 dokumen ini dan `Backend/ai/gemini_client.py`.

```mermaid
flowchart LR
    PIPE["chat_pipeline/stream_response.py"] -->|"teks + tool-calling"| AG["generate_agentic_stream()"]
    PIPE -->|"task_kind IMAGE_GEN"| IMG["generate_image()"]
    RES["POST /api/chat/ask-user-response"] --> RG["resume_guard.py"] --> RAS["resume_agentic_stream()"]
    TTS["POST /api/tts"] --> SP["generate_speech()"]
    INT["judul percakapan"] -->|"raise_on_failure=True"| GN["generate()"]
    AG & RAS & IMG & SP & GN --> CL["client (build_client, timeout AI_GEMINI_HTTP_TIMEOUT_MS)"]
    CL --> GEM[("Gemini API")]
    AG & RAS & GN --> TEL["ResponseTelemetry"]
```

> **Aturan:** ubah fungsi generate atau pemanggilnya → ubah diagram ini dalam commit yang sama.

## 2b. Recovery Phase 5 (jalur agentik dan non-streaming)

- Aturan attempt: satu primary; satu retry model SAMA hanya untuk error transien (5xx/timeout) sebelum keluaran;
  lalu paling banyak SATU model alternatif (`fallback_model` dari registry) untuk error transien atau kuota (429).
  Error permanen tidak diulang. Setelah ada keluaran (teks/function_call) tidak ada retry/fallback: error dilempar dan
  pemanggil menandai interrupted (retry = versi baru).
- **Retry sabar (kode `RecoveryState`, `PATIENT_RETRY_*`):** error transien sebelum keluaran diulang berkala dalam jendela `AI_GEMINI_PATIENT_WINDOW_SECONDS` (default 60 detik, `0` = mati) tiap `AI_GEMINI_PATIENT_INTERVAL_SECONDS` (default 5 detik) sambil memberi `RetryWait` ke pemanggil; setelah `PATIENT_FALLBACK_AFTER` (2) kegagalan berturut-turut pindah ke `fallback_model` bila ada. Diverifikasi dari `gemini_client.py` 2026-10-08; aturan "satu retry" di atas berlaku bila jendela dimatikan.
- Tool berefek samping tidak pernah diulang oleh recovery: recovery hanya mengulang PANGGILAN MODEL; tool baru
  dieksekusi setelah stream sukses. (`_stream_with_recovery`, `RecoveryState`, `classify_error`.)
- `generate()`/`generate_with_fallback()` menerima `fallback_models` (daftar eksplisit; `[]` = tanpa fallback; `None` =
  daftar lama `FALLBACK_MODELS`) dan `max_output_tokens`.

## 3. `generate_agentic_stream()` -- streaming + native tool-calling; fallback hanya bila `fallback_model` diberikan (Phase 5)

**Ini yang benar-benar dipakai `/api/chat/stream`** (jalur chat utama produksi). Beda mencolok dari `generate_stream()`:

```python
def generate_agentic_stream(contents, model, tool_dispatcher, system_instruction=None, tools=None, file_refs=None, temperature=0.7):
    for _ in range(MAX_TOOL_ITERATIONS):  # loop maks 8x kalau model terus manggil tool
        stream = client.models.generate_content_stream(model=model, contents=sdk_contents, config=GenerateContentConfig(system_instruction=..., tools=tools))
        # yield tiap potongan teks
        # kumpulkan function_call dari tiap chunk
        if not function_calls:
            yield ("__staged__", staged_operations)
            return
        # jalankan tool_dispatcher hanya untuk nama yang dideklarasikan di tools
        # nama lain dibalas function_response error tool_unavailable
        # thought_signature function-call HARUS dipertahankan apa adanya di contents lanjutan
    yield "Maaf, permintaan ini butuh beberapa langkah dan belum selesai diproses..."
```

**`model` di sini SATU nilai TETAP, tidak ada iterasi ke `FALLBACK_MODELS` sama sekali.** Ini temuan penting (lihat `Docs/architecture.md` bagian "Model & Fallback" untuk konsekuensinya): begitu model hasil routing kena limit kuota Gemini, seluruh jalur `/api/chat/stream` gagal untuk kompleksitas itu tanpa mencoba model cadangan, walau `FALLBACK_MODELS` tersedia dan dipakai fungsi lain di file yang sama. **Belum diperbaiki.**

Loop `MAX_TOOL_ITERATIONS=4` ada supaya percakapan agentic (model panggil tool → dapat hasil → panggil tool lagi) tidak infinite -- kalau 4 putaran habis dan model masih mau manggil tool, dipaksa berhenti dengan pesan maaf.

**Allowlist dispatch (Phase 249):** `_run_agentic_loop()` hanya men-dispatch function call
jika namanya ada dalam deklarasi `tools` untuk pass tersebut. `tools=None` atau `tools=[]`
berarti semua function call tidak tersedia. Panggilan tool biasa di luar allowlist dibalas
`function_response` dengan error `tool_unavailable` dan pesan agar model memakai tool yang
tersedia atau menjawab teks, tanpa dispatch maupun yield `__tool_call__`/`__tool_result__`.
Tool sah pada giliran campuran tetap di-dispatch; urutan `function_response` mengikuti
urutan function call. Tool jeda yang tidak tersedia tetap mengikuti blok penolakan jeda.
Penolakan tidak mengubah batas `MAX_TOOL_ITERATIONS`.

### 🗺️ Diagram: loop agentik dan recovery

Sumber: `_run_agentic_loop()`, `_stream_with_recovery`, `RecoveryState`, `classify_error` dan aturan di bagian 2b dan 3.

```mermaid
flowchart TD
    S["generate_agentic_stream(contents, model, tools)"] --> IT{"Putaran <= MAX_TOOL_ITERATIONS (4)?"}
    IT -- "tidak" --> SORRY["yield pesan maaf: butuh beberapa langkah"]
    IT -- "ya" --> CALL["Panggil model (stream) lewat _stream_with_recovery"]
    CALL --> OUT{"Hasil"}
    OUT -- "error sebelum keluaran" --> CLS{"classify_error"}
    CLS -- "permanent" --> ERR["lempar error"]
    CLS -- "quota (429)" --> QF{"fallback_model ada dan belum dipakai?"}
    QF -- "ya" --> ALT["pindah ke fallback_model"] --> CALL
    QF -- "tidak" --> ERR
    CLS -- "transient" --> PW{"Jendela retry sabar aktif (AI_GEMINI_PATIENT_WINDOW_SECONDS > 0)?"}
    PW -- "ya" --> PF{"Gagal berturut-turut >= 2 dan fallback belum dipakai?"}
    PF -- "ya" --> ALT
    PF -- "tidak" --> TL{"Masih ada waktu di jendela?"}
    TL -- "ya" --> WAIT["yield RetryWait (interval AI_GEMINI_PATIENT_INTERVAL_SECONDS), ulangi"] --> CALL
    TL -- "tidak" --> ERR
    PW -- "tidak" --> RL{"Sisa retry model sama > 0?"}
    RL -- "ya" --> RETRY["retry model SAMA"] --> CALL
    RL -- "tidak" --> QF
    OUT -- "error setelah ada keluaran" --> INT["lempar error, pesan ditandai interrupted (tanpa retry)"]
    OUT -- "stream sukses" --> FC{"Ada function_call?"}
    FC -- "tidak" --> STG["yield __staged__, selesai"]
    FC -- "ya" --> AL{"Nama ada di tools?"}
    AL -- "ya" --> DISP["tool_dispatcher menjalankan tool"]
    AL -- "tidak" --> UNAV["function_response error tool_unavailable"]
    DISP & UNAV --> IT
```

> **Aturan:** ubah loop agentik atau kebijakan recovery → ubah diagram ini dalam commit yang sama.

## 3b. Resume `ask_user_question`

**Tool render artifact (Phase 287, `AI_ARTIFACT_TOOLS`, default off).** Panggilan `render_*` divalidasi di `_run_agentic_loop` dengan
model Pydantic yang sama dengan jalur tag (`artifact_tools.validate_call`); hasil valid dikirim sebagai item `("__artifact__", payload)`
dan dibalas function_response `ok`. Argumen tidak valid mendapat SATU kesempatan perbaikan; gagal lagi -> model diminta lanjut tanpa
artifact (telemetry `render_failures`). Bila giliran hanya berisi panggilan render yang valid setelah >= `RENDER_FINAL_MIN_CHARS`
(400) karakter teks, loop selesai tanpa panggilan model tambahan. Quality gate buffered menahan artifact per pass dan mengirimnya
setelah teks final pass yang dipakai.

`POST /api/chat/ask-user-response` (Phase 284/289) membaca baris jeda, memvalidasi state dan kepemilikan, lalu mengklaimnya secara atomik dengan satu UPDATE pending -> running (`attempt_id` + lease); baris dihapus setelah jawaban tersimpan dan dikembalikan ke pending bila gagal, sehingga kartu tidak hilang. Resume kedua saat lease aktif mendapat 409. Tanpa kolom lease: DELETE lama (id hanya bisa dipakai sekali). Sebelum `resume_agentic_stream()` dijalankan, `resume_guard.py` memvalidasi bentuk state, `model`/`fallback_model` dari `model_registry.MODELS`, serta `max_output_tokens` terhadap maksimum `OUTPUT_BUDGET_TOKENS` (atau `None`). Stream memakai salinan state tervalidasi dengan `ask_round` default 0, setelah memastikan `conversation_id` tidak kosong dan percakapan milik pemanggil. State tidak valid ditolak sebelum mencapai Gemini. Jeda ulang membuat baris dengan id baru yang dikirim lewat event `ask_user_question`. Bila klien meminta protokol 2, hasil resume memakai `ResponseFinalizer` bersama jalur normal, termasuk tool `render_*`, segmen persistable, dan `response_done`; tanpa header bentuk resume v1 tidak berubah.

## Telemetry generasi (Product Phase 2)

`response_telemetry.py` menerima metadata dari seluruh jalur di atas:

- model diminta dan model aktual (`response.model_version` bila tersedia);
- jumlah attempt, fallback, durasi, usage input/output/total, dan finish reason;
- nama tool dan jumlah pemanggilan, tanpa argumen atau hasil tool;
- jumlah karakter output sebagai proxy saat token provider tidak tersedia;
- status akhir dan penyebab normalisasi: `natural_stop`, `output_limit`, `safety`,
  `tool_call`, `application_stop`, `network_disconnect`, `cancel`,
  `parser_failure`, `exception`, atau `unknown`.

Metadata provider yang tidak tersedia disimpan sebagai `unknown`, bukan ditebak.
Telemetry tidak menyimpan raw prompt, raw jawaban, isi file, user/conversation ID,
credential, atau chain-of-thought. Setiap attempt streaming diperbarui dari chunk
yang benar-benar diterima; error setelah token pertama tetap dicatat sebagai partial
failure dan tidak dicampur dengan fallback model lain.

## 4. `generate_image()` & `generate_speech()`

- `generate_image(prompt)` (Phase 278): mencoba `image_models()` berurutan — env `GEMINI_IMAGE_MODELS` (daftar dipisah koma; default `gemini-2.5-flash-image`, `gemini-3.1-flash-lite-image`, `gemini-3.1-flash-image-preview`; nama tak sah dibuang) — dan mengembalikan `bytes` PNG dari model pertama yang berhasil. Tiap kegagalan dicatat `IMAGE MODEL FAILED: model=… error=Tipe:kode` (tanpa prompt/pesan galat). Semua gagal → `ImageGenerationError` (ringkasan model + tipe galat); `chat_pipeline/stream_response.py` mengubahnya menjadi frame `error` ramah "Pembuatan gambar sedang tidak tersedia…". Nama model pengganti belum diverifikasi terhadap kunci produksi: timpa lewat env bila Google mengubahnya.
- `generate_speech(text, voice_name="Kore")` (Phase 282): Gemini TTS, return WAV bytes (di-wrap dari PCM mentah lewat `_wrap_pcm_as_wav()`). Mencoba `tts_models()` — env `GEMINI_TTS_MODELS`, default `gemini-2.5-flash-preview-tts` lalu `gemini-3.8-flash-tts` (model preview lama dijadwalkan mati 2026-11-17); semua gagal → galat terakhir dilempar ulang. Dipakai `POST /api/tts`.

## Konfigurasi

| Parameter | Nilai |
|---|---|
| Temperature default | 0.7 (judul auto-generate pakai 0.3, lihat `Docs/architecture.md`) |
| `max_output_tokens` produksi | Tidak diatur; hanya opt-in pada harness diagnosis |
| `FALLBACK_MODELS` | `gemini-3.5-flash`, `gemini-3.6-flash`, `gemini-3.5-flash-lite` |
| `MAX_TOOL_ITERATIONS` | 4 |
| Telemetry | Aktif default; matikan dengan `AI_RESPONSE_TELEMETRY_ENABLED=false` |

---

*Ditulis ulang total per audit dokumentasi 2026-09-14. Versi lama hanya mendokumentasikan `generate()`/`generate_with_fallback()` (masih akurat untuk jalur itu) dan tidak menyebut `generate_stream()`/`generate_agentic_stream()` sama sekali -- padahal yang terakhir itu jalur produksi utama sekarang.*

## Pemanggil internal: `raise_on_failure` (Phase 260)
`generate()` secara default mengembalikan teks maaf bila semua percobaan gagal (cocok untuk jalur chat). Pemanggil internal best-effort
(judul percakapan `chat_pipeline.helpers._maybe_generate_title`) memakai
`fallback_models=[], raise_on_failure=True`: gagal → `GeminiUnavailableError`, sehingga judul TIDAK di-set (tidak pernah berisi kalimat
maaf) dan tidak ada panggilan ke model lama di `FALLBACK_MODELS` di luar registry. Ringkasan percakapan memakai
`generate_content` langsung (bukan `generate`) dan tidak terpengaruh.


## Outline bukan panggilan provider (Phase 281C-BE)

Producer outline berasal dari planner deterministik existing, bukan fungsi generate tambahan. `generate_agentic_stream` menerima prompt yang memuat hint H2 hanya saat flag eligible; retry/repair tetap menggunakan callback existing dan metadata dipancarkan sekali oleh pipeline. `resume_agentic_stream` memakai checkpoint existing tanpa replan. Uji ASGI offline membuktikan satu callback model per normal/resume sederhana dan dua callback existing untuk buffered first pass + repair, tanpa tambahan karena outline. Uji ini tidak memverifikasi jumlah panggilan provider live, kepatuhan model terhadap judul, atau latency/biaya token nyata.

## Frame `tool_activity` (14b.B4a)

Loop agen mengirim `("__tool_call__", nama, argumen, call_id)`, `("__tool_waiting__", nama, call_id)` (sebelum jeda izin) dan `("__tool_result__", nama, respons, call_id, duration_ms)`; konsumen lama hanya membaca indeks 1 dan 2. `ResponseFinalizer.activity` (`tool_activity.ActivityTracker`) mengubahnya menjadi frame SSE `{"type":"tool_activity", id, name, kind, server?, summary, input_summary, target, status: running|waiting_approval|ok|error|cancelled, duration_ms, exit_code?, error_code?, result_preview (≤ 2 KB), shell_output_id?, stats?: {lines_added, lines_removed}, auto?}`; frame yang sama dengan `id` itu memperbarui kartunya. Rahasia disamarkan (`secret_redaction`). Daftar akhir disimpan di `messages.tool_activity` (jalur utama dan resume), sehingga muat ulang identik. Panggilan render-only (diagram) dan `tool_unavailable` tidak menghasilkan frame.

## Frame stream tambahan (14b.B4)

Selain `tool_activity`: `todo_update {items}` (hasil tool `todo`), `goal_update {phase, step, max_steps, reason}` (awal giliran dan saat penilaian), `background_update {id, title, status}` (delegate latar dimulai), `subagent_activity {run_id, profile, status, tokens}` (ringkasan per run setelah `delegate` sinkron; langkah lewat `GET /api/subagents/runs/{id}/events`), dan `reasoning {text}` (potongan ringkasan pikiran; item loop `("__reasoning__", teks)`; tidak masuk jawaban maupun riwayat model). Provider yang tidak mendukung thought tidak menghasilkan frame `reasoning`. Giliran yang berhenti di tengah (Stop, timeout, galat) menyimpan teks parsial + aktivitas dengan `final_status`; galat jalur resume memakai `response_error` di protokol v2.

### Posisi sisip dan durasi (R4a)

- Setiap item `tool_activity` dari `ResponseFinalizer` membawa `text_offset`: jumlah karakter teks jawaban yang sudah dikirim ke klien saat item dimulai (v1: panjang frame `token`; v2: panjang `segment_delta` markdown). Offset karakter dipilih, bukan indeks segmen v2, karena tool bisa mulai di tengah satu segmen markdown; satu aturan berlaku untuk v1 dan v2 dan tetap valid saat riwayat dimuat ulang. Offset dipotong ke panjang teks akhir saat `finalize()`. Setelah jeda ask-user, offset giliran lanjutan digeser sebesar teks sebelum jeda (`text_base`). Item lama dan item subagen tidak punya `text_offset`.
- Frame `reasoning` kini `{type, text, duration_ms, text_offset}`: `duration_ms` = total waktu berpikir sejauh ini (dari potongan pertama sampai item bukan-reasoning berikutnya), `text_offset` = posisi blok berpikir pertama. Satu frame penutup `{type: reasoning, text: "", duration_ms, text_offset, final: true}` dikirim saat berpikir berakhir.
- Frame penutup `done` / `response_done` membawa `duration_ms` giliran (jumlah durasi percobaan provider), sama dengan `messages.duration_ms`.
- Tanpa migrasi: `messages.reasoning` (TEXT) menyimpan teks polos, atau JSON bertanda `works_reasoning` bila ada durasi/posisi (`store/db.py` `pack_reasoning`/`unpack_reasoning`). `decode_row` mengembalikan `reasoning` (string, kontrak lama) ditambah `reasoning_duration_ms` dan `reasoning_text_offset`.
