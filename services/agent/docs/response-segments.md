# Segmen respons berurutan dan ketahanan artifact (Phase 10)

> **Catatan Fase 1a (Works):** Supabase, auth (`auth.py`), kuota (`usage.py`), penyapu cloud, `tools_rooms.py`, dan retrieval agenda kelas (`rag.py` beserta intent `REMINDER_QUERY`/`TASK_QUERY`/`CALENDAR_QUERY`) sudah dihapus. Bagian dokumen ini yang menyebutnya adalah catatan sejarah; data kini di SQLite lokal ([database.md](database.md)).

## R01 — tahap diagram dan fallback tag terpotong (2026-10-10)

Producer lokal normal/resume v1/v2 sekarang mengirim `drawing_diagram` untuk pekerjaan SDK render_diagram yang dideklarasikan atau header tag diagram yang dikenali **grammar ARTIFACT_TAG_PATTERN existing**. Jalur tag tetap tersedia dengan artifact tools default off. Parser `iter_feed` dan finalizer `iter_accept_*` mempertahankan suspensi iterator: status dikirim sebelum validasi/penyusunan, bukan list event yang baru diputar setelah semua pekerjaan selesai. Wrapper `feed` existing tetap mengembalikan payload lama tanpa marker internal; pipeline streaming memakai API iterator.

Stage ditutup `generating` setelah percobaan selesai atau sebelum error/pause/terminal. Cancel/disconnect membersihkan state finalizer tanpa berusaha mengirim ke koneksi yang tertutup. Stage kunjungan aktual dicatat pada metadata `stages` existing; marker/progress aktif tidak masuk artifacts/segments/checkpoint atau restore UI. Banyak tag/perbaikan dapat memiliki tahap masing-masing. Stage bukan janji model/diagram valid; plan/prosa biasa dan non-diagram tidak memicunya.

**Fix konkret dari acceptance R01:** v1 sebelumnya menyembunyikan tag terpotong pada token live tetapi masih memasukkan tail mentah ke `done.message` dan persist content. Filter existing kini mengekspos jumlah karakter tail yang terpotong saja, tanpa menyalin body. Finalizer v1 memparse prefix utuh dan menambahkan fallback aman `_Visual tidak lengkap dan tidak ditampilkan._`; v2 juga memakai fallback untuk header yang belum mencapai `>`. Normal/resume v1/v2 tidak lagi membocorkan tail `<artifact...` melalui live/final message/persist. Complete valid tag/tool dan non-diagram tetap mengikuti payload/content/parsing existing; perubahan malformed/truncated disengaja dan diuji.

```mermaid
sequenceDiagram
    participant M as SDK atau tag stream
    participant P as Loop/parser iterator existing
    participant F as Finalizer bersama
    participant C as Frontend
    M->>P: declared render_diagram atau header tag diagram nyata
    P->>F: marker start sebelum pekerjaan
    F-->>C: status drawing_diagram
    Note over P,F: Iterator tersuspensi sebelum validator/penyusunan
    P->>F: artifact atau fallback setelah validasi/proses
    F-->>C: artifact / segment events
    P->>F: marker end
    F-->>C: generating
    F-->>C: saving kemudian terminal
    Note over F,C: Error/pause menutup tahap; cancel membersihkan tanpa wire write
```

Report R01 serta fixture ASGI baru memisahkan offline/provider fake dari browser SVG/fallback/provider live. Snapshot QA berikut menerangkan keadaan sebelum R01, bukan status producer sekarang.

## Snapshot hasil QA hook drawing_diagram sebelum R01 (2026-10-10)

Phase 281C-DIAGRAM-QA hanya menguji runtime existing. SDK function-call `render_diagram` asli di loop agentik melewati validator yang sama dengan tag, kemudian finalizer v1 mengirim `artifacts`, sedangkan v2 mengirim `segment_complete` dengan `segment.type=diagram` dan `segment.payload` diagram. Terminal dan payload insert pesan membawa artifact yang sama. Test ASGI normal/resume v1/v2 berhasil dengan adapter provider/Auth/DB tiruan.

**Stage producer `drawing_diagram` tetap NOT_IMPLEMENTED:** status aktual normal `routing → context → generating → saving`, resume `generating → saving`. Tidak ada frame baru dipasang. Rencana diagram tanpa toolcall tidak membuktikan artifact dibuat. Tag Mermaid tetap diterima saat `AI_ARTIFACT_TOOLS=off`; render_diagram yang tidak dideklarasikan ditolak sebelum validator. Kode berprefix Mermaid diterima tanpa bukti grammar/SVG valid; acceptance renderer nyata masih TIDAK DIUJI.

```mermaid
flowchart LR
    SDK[SDK function_call render_diagram tiruan] --> LOOP[Loop agentik asli]
    LOOP --> VALID[validate_call asli]
    VALID -- valid --> ITEM[__artifact__]
    VALID -- invalid --> ERR[function_response invalid_arguments]
    ERR --> RETRY[Perbaikan argumen dari adapter fake]
    RETRY --> LOOP
    ITEM --> FIN[Finalizer asli]
    FIN --> V1[v1 artifacts]
    FIN --> V2[v2 segment_complete diagram payload]
    V1 & V2 --> SAVE[Persist artifact dan terminal]
    NOTE[drawing_diagram tidak dipancarkan] -. diagnosis .-> LOOP
```


Status: IMPLEMENTED LOKAL — backend + frontend teruji (unit, integrasi alur SSE dengan model palsu, paritas lintas bahasa, build).
**Database: NOT_VERIFIED** (migrasi ditulis dan diparse, belum diterapkan). Belum di-push/deploy; belum diuji dengan Gemini/UI nyata.

## Protokol v2
- Negosiasi: klien mengirim header `X-Response-Protocol: 2`; tanpa header/nilai lain -> v1 (frame lama `token`/`artifacts`/`done`/`error`).
- Segmen (`schemas.py`, discriminated union pada `type`): `markdown`, `table`, `diagram`, `chart`, `artifact_ref`, `citation_group`.
  Tiap segmen punya `id` stabil (`s1`, `s2`, ... menurut urutan), `status` (`streaming|complete|fallback`), `warnings`, dan payload
  tervalidasi. Segmen tidak valid atau berstatus `streaming` tidak pernah dipersist (`validate_persistable`).
- Event SSE v2: `segment_start`, `segment_delta` (hanya Markdown), `segment_complete`, `response_done`, `response_error`. Elemen
  terstruktur divalidasi penuh sebelum `segment_complete`; `response_done` baru dikirim setelah semua segmen `complete`/`fallback`
  (membawa `segments`, `artifacts` legacy, `protocol_version`, dan field lama seperti `message`, `web_sources`).
- `artifact_ref` hanya menunjuk `artifacts[artifact_index]` (tanpa konten ganda dalam segmen tersimpan). Event `segment_complete`-nya
  membawa `artifact` secara transien agar klien dapat merender saat streaming.
- `citation_group`: hanya sumber yang benar-benar dikutip `[n]` di prosa, diletakkan di akhir (audit; sumber tampil di panel sumber
  dan chip sitasi).

## 🗺️ Diagram Alur Segmen (protokol v2)

Sumber: `response_segments.py` (`SegmentStreamer`, `build_segments`), `schemas.py`, dan `chat_pipeline/finalize.py` yang dipanggil oleh `stream_response.py` maupun `resume_response.py`; frontend `src/lib/chat-segments.ts`.

```mermaid
sequenceDiagram
    participant M as Model (teks mentah + tag artifact)
    participant N as Normal/resume pipeline
    participant Z as finalize.py
    participant S as SegmentStreamer
    participant B as Backend SSE
    participant F as Frontend (applySegmentEvent)
    participant D as Supabase messages
    M->>N: potongan teks atau item tool
    N->>Z: accept_item
    Z->>S: potongan teks
    S->>B: segment_start / segment_delta (Markdown)
    B-->>F: event segmen (header X-Response-Protocol: 2)
    M->>S: tag artifact selesai
    S->>S: validasi, repair_json_body, fallback Markdown bila gagal
    S->>B: segment_complete (artifact_ref membawa artifact transien)
    B-->>F: segment_complete
    Z->>D: insert_message (content, artifacts, segments, versi 2)
    Z->>B: response_done (segments, artifacts legacy, protocol_version)
    B-->>F: response_done
    Note over F,D: Reload atau retry: baca segments bila versi >= 2 dan valid, selain itu legacyToSegments
```

> **Aturan:** ubah protokol/alur segmen → ubah diagram ini dalam commit yang sama.

## Urutan teks -> visual -> teks
Model menaruh tag `<artifact>` pada posisi semantiknya (panduan lewat planner 3.21.0 `_ARTIFACT_PLACEMENT_RULE`; prompt dasar yang dibekukan
TIDAK diubah karena hash-nya dipakai bukti benchmark). `SegmentStreamer` (`response_segments.py`) memparse aliran mentah secara inkremental
dan menghasilkan event + daftar segmen kanonik + array `artifacts` legacy yang konsisten. Stream, penyimpanan, reload, dan retry memakai
parser yang SAMA (`build_segments` = feed + finish), sehingga urutan identik dan tanpa duplikasi; frontend mereduksi event dengan
`applySegmentEvent` dan hasilnya identik dengan backend (diverifikasi lintas bahasa pada urutan event nyata).

## Validasi dan fallback
Validasi gagal -> satu perbaikan deterministik (`repair_json_body`: pagar kode, kutip pintar, koma penutup) -> bila tetap gagal, segmen
Markdown `fallback` yang membawa data inti (tabel Markdown, daftar chart, isi dokumen/diagram). Tag terpotong -> catatan fallback tanpa
kebocoran JSON/HTML mentah; teks sebelumnya utuh. Renderer yang melempar exception di frontend dibungkus `VisualBoundary` per visual
dan diganti `artifactFallbackText`. Artifact terminal (`action`) tetap menghentikan aliran.

## Kontrak quiz rationale (Phase 280A)

Setiap `QuizOption` menerima `rationale: string | null` opsional, default `null`. `QuizQuestion.explanation` tetap string wajib;
field tersebut menjelaskan jawaban keseluruhan, sedangkan `rationale` menjelaskan opsi individual. Artifact lama tanpa rationale,
campuran sebagian opsi dengan rationale, dan artifact lengkap tetap diterima dengan `schema_version=1.0`. Parser dan segmen
mempertahankan field ini melalui model Pydantic yang sama; tidak ada perubahan alur SSE atau persistensi.

Prompt rich meminta rationale pada SETIAP opsi: alasan opsi benar dan miskonsepsi pada tiap opsi salah. Ini arahan generasi,
bukan syarat validasi yang menolak data lama. Frontend Phase 281A direncanakan menampilkan alasan opsi yang dipilih lalu alasan
jawaban benar setelah pengguna memilih; perilaku frontend tersebut belum diimplementasikan atau diverifikasi dalam Phase 280A.

Contoh opsi: `{"id":"a","text":"Jawaban A","rationale":"Benar karena ..."}`. Uji kompatibilitas parser dan schema berada
di `Backend/ai/test_depth_gate.py`; `artifacts.py` tidak perlu diubah karena sudah memakai `QuizArtifact` dari `schemas.py`.

## Kebijakan visual
Tabel <= 2 baris dan <= 2 kolom didemosikan ke prosa (`table_demoted_to_prose`; juga dihapus dari array legacy agar konsisten). Chart
hanya bila >= 50% nilainya muncul di prosa jawaban, pesan pengguna, riwayat, atau hasil tool (`chart_ungrounded` -> fallback; chart
parametrik dihitung dari formula dan tidak diperiksa). Visual beruntun tanpa prosa diberi peringatan `visual_without_context`.
Jumlah visual ditentukan kebutuhan semantik, bukan target dekorasi.

## Persistensi (dual-write) dan kompatibilitas
`insert_message(segments=..., response_protocol_version=2)`: `content` = Markdown gabungan, `artifacts` = array legacy, `segments` =
urutan kanonik, versi 2; baris lama tetap versi 1. Migrasi aditif `20260925105205_messages_response_segments.sql`:
`segments jsonb NULL` (check array, tanpa GIN), `response_protocol_version smallint NOT NULL DEFAULT 1` (check `>= 1`), constraint
`NOT VALID` lalu `VALIDATE`. Klien membaca `segments` hanya bila versi >= 2 dan semuanya valid; selain itu adapter legacy
(`legacyToSegments`: teks lalu artifact) sehingga pesan lama, versi tak dikenal, atau segmen rusak tetap terbuka. Penghentian dual-write
di luar scope.

## Alur jeda/lanjut (ask_user_question)
Sebelum jeda backend menutup semua segmen. `resumable_state` menyimpan `plan_summary` minimal (visual, contoh kode, hint artifact,
profil panjang, dan `clarify_policy=never`) agar resume dapat memeriksa kesesuaian tanpa membangun ulang planner; state lama tanpa
ringkasan melewati pemeriksaan. `POST /api/chat/ask-user-response` menegosiasikan `X-Response-Protocol` seperti chat normal: tanpa
header tetap v1 persis, sedangkan header `2` mengalir lewat finalizer bersama ke `segment_*` lalu `response_done`, serta menyimpan
`segments` dan `response_protocol_version=2`. Artifact `render_*`, action bertahap, web source, dan chip follow-up juga melewati
jalur yang sama; chip tetap best-effort dan selalu setelah terminal.

```mermaid
flowchart LR
    C["/api/chat/stream"] --> F["ResponseFinalizer"]
    R["/api/chat/ask-user-response\nX-Response-Protocol: 2"] --> F
    R --> P["state.plan_summary\noptional conformance check"]
    F --> V1["v1: token/artifacts/done"]
    F --> V2["v2: segment events/response_done\nsegments persisted"]
    F --> DB["insert_message dual-write"]
    V1 --> CH["follow_ups best-effort"]
    V2 --> CH
```

## Frontend
`src/lib/chat-segments.ts` (tipe, validasi, adapter, reducer), `src/components/chat-segment-list.tsx` (render berurutan + batas error),
`chat-sse.ts` (header, normalisasi `response_done`/`response_error`), `chat-store.ts` (akumulasi segmen, baca `segments` dari baris),
`bot.tsx` (satu jalur render; artifact tidak lagi menumpuk di akhir; `suggestions` dilewati oleh renderer segmen).
Renderer `chat-artifact-*.tsx` lain tidak diubah (tidak ada fixture yang gagal); `chat-artifact-panel.tsx` dan `chat-markdown.tsx` tidak
diubah. Belum diuji manual desktop/mobile di browser (butuh login + backend).

## Verifikasi database — PARTIAL (lokal terverifikasi)
Diverifikasi 2026-09-25 di **Postgres asli lokal (PG 18 beta via `embedded-postgres`, tanpa Docker)** dengan stub komponen Supabase (role, `auth.uid()`, `storage`);
harness dan cara menjalankan: `docs/reference/supabase/tests/local-verify/`. Hasil:
- Semua migrasi repo diterapkan berurutan; migrasi Phase 9/10 dan seluruh rantai chat (`conversations`/`messages`/`chat_files`/...) sukses. Migrasi lama rooms/reminders gagal di lingkungan stub
  (ketergantungan Supabase/legacy, tidak terkait perubahan ini).
- `account_preferences_rls.sql` dan `messages_response_segments.sql`: **PASS** (SELECT/INSERT/UPDATE/DELETE sendiri vs user lain, WITH CHECK, provenance percakapan/pesan lintas user pada INSERT dan UPDATE,
  anon ditolak, CASCADE/SET NULL, trigger `updated_at`, check `segments` non-array/versi < 1, default v1, round-trip urutan v2, pewarisan RLS `messages`).
- Uji mutasi: 6 mutasi kebijakan (insert permisif, update tanpa provenance, select terbuka, grant anon, RLS mati, dst.) SEMUA terdeteksi oleh skrip uji.
- Tinjauan: RLS aktif, 4 policy `TO authenticated` memakai `(select auth.uid())`, grant hanya `authenticated`+`service_role` (anon nol), tidak ada FK tanpa indeks, tidak ada GIN,
  constraint `messages` tervalidasi. EXPLAIN (6.000 baris, 2.000 user): lookup per-user memakai `account_preferences_user_key_unique`; jalur `authenticated` dengan RLS memakai `InitPlan` + indeks yang sama
  (~0,05 ms); upsert `ON CONFLICT (user_id, preference_key)` sebagai `service_role` berfungsi.
- **Belum**: `supabase db lint` (NOT_RUN: butuh ekstensi `plpgsql_check`, tidak tersedia di Postgres tertanam), Supabase advisors (security/performance), PostgREST/GoTrue nyata, dan penerapan ke database
  Supabase sungguhan. Status database: **PARTIAL** (lokal terverifikasi; advisors + lint + uji pada proyek/branch Supabase belum).

## Rollback
Hapus header protokol (klien) atau kembalikan negosiasi ke v1 di backend: payload legacy dipakai kembali; data `segments` yang sudah ada
tidak dihapus dan tetap terbaca lewat adapter. Kolom hanya dihapus dengan persetujuan eksplisit + backup.

## Artifact dari tool render (Phase 287)

Bila `AI_ARTIFACT_TOOLS=on`, artifact dari tool `render_*` didaftarkan lewat `SegmentStreamer.append_artifact` di posisi
panggilan (v2) atau digabung ke `artifacts[]` (v1). Bentuk payload identik dengan jalur tag sehingga frontend dan penyimpanan tidak
berubah. Pada gate buffered, artifact ditahan per pass dan dikirim setelah teks final pass yang dipakai.

## Metadata outline lintas protokol (Phase 281C-BE)

Frame `{"type":"response_outline","version":1,"sections":[{"id":"definition","title":"Pengertian","level":2,"kind":"definition"}]}` bersifat transien pada v1 maupun v2. `sections` 1–12, ID ASCII unik 1–64, judul katalog ID/EN 1–200, level tepat 2; kind mengikuti katalog frontend. Tidak ada field prompt/tool/history/file privat. Validasi checkpoint all-or-nothing, mempertahankan hanya field publik dan katalog persis; malformed/old state dilewati tanpa rekonstruksi plan.

Urutan eligible: status outlining → response_outline (sekali per request) → status generating → token atau segment_* → terminal. Retry dan repair tidak mengulang outline. Normal IMAGE_GEN dan klarifikasi berkas tidak mengirim outline. Metadata boleh disimpan hanya dalam checkpoint privat untuk resume/re-pause; `messages.content`, artifacts, segments dan terminal payload tidak menyimpan metadata ini. Flag off/cohort legacy tidak mengirim ulang metadata walaupun checkpoint memilikinya.

```mermaid
sequenceDiagram
    participant P as Prompt builder
    participant N as Normal/resume pipeline
    participant C as Checkpoint privat
    participant F as Frontend
    P->>N: PromptResult + outline katalog eligible
    C->>N: resume: validasi ulang outline saved
    N-->>F: status outlining + response_outline sekali
    N-->>F: generating + token atau segment events
    alt ask_user_question
        N->>C: hanya metadata outline aman + state existing
        N-->>F: ask_user_question
    else selesai
        N-->>F: done atau response_done tanpa persist outline
    end
```

`drawing_diagram` BELUM diproduksi: permintaan/rencana visual bukan bukti hook render nyata. Fixture `response-outline-{normal,resume}-v{1,2}.sse` diekspor dari endpoint ASGI autentikasi/DB/model tiruan di test_response_outline.export_fixtures, byte UTF-8 SSE dipertahankan persis. Tidak membuktikan provider/live/browser produksi.
