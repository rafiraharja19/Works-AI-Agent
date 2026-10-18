# Evaluation Contract Respons AI

Folder ini adalah fondasi pengukuran kualitas respons TasKU Buddy. Ia tidak
diimpor oleh endpoint produksi.

## Isi

| File | Fungsi |
|---|---|
| `cases.jsonl` | 64 case versioned, delapan kelas dengan delapan case per kelas |
| `rubric.json` | Kontrak machine-readable bobot dan dimensi penilaian |
| `rubric.md` | Panduan reviewer manusia/LLM judge |
| `coverage.json` | Pemetaan aturan spesifikasi ke positive dan edge/failure case |
| `golden/` | Fixture data lokal yang bebas data pengguna |
| `run_baseline.py` | Runner offline deterministik dan live opt-in |
| `run_phase3_ab.py` | Gate A/B prompt legacy snapshot vs target Phase 3 |
| `prompt_target.json` | Version/hash prompt yang dibekukan untuk Phase 4 |
| `results/` | Laporan baseline yang sudah disanitasi |

## Menjalankan

Dari root `tasku-buddy-backend`:

```powershell
python Backend/ai/evaluation/run_baseline.py --mode offline
```

Mode `offline` memakai fake client dan tidak menghubungi API. Mode `live`
bersifat opt-in, hanya menjalankan case `live_eligible`, memerlukan dependency
produksi serta `GEMINI_API_KEY`, dan tidak menjalankan tool berefek samping.

```powershell
python Backend/ai/evaluation/run_baseline.py --mode live --limit 8
```

## Interpretasi status

- `PASS`: check deterministik benar-benar dijalankan dan lulus.
- `FAIL`: check dijalankan dan gagal.
- `NOT_RUN`: check memerlukan model, tool, file upload, LLM judge, atau reviewer
  yang tidak tersedia pada run tersebut. Status ini bukan PASS.

Perubahan schema, rubric, bobot, atau threshold wajib menaikkan versi dan
menginvalidasi perbandingan benchmark lama yang terdampak.

Hasil pengujian kontrak tersimpan pada laporan phase. Enam file unit test baru
yang dibuat selama Phase 1–4 dihapus setelah validasi terakhir sesuai
permintaan pengguna; benchmark runner dan dokumen rekap tetap dipertahankan.

## Checker v2 — changelog (2026-09-23, Phase 64 / Product Phase 4-B)

Audit kualitas jawaban
(`Docs/ai-response-quality-phases/phase-04-answer-quality-audit-2026-09-23.md`)
menemukan golden dan checker deterministik Phase 1–4 yang salah/terlalu
ketat/terlalu longgar. Perbaikan berikut menaikkan `rubric.json` ke versi
`1.1.0` dan **menginvalidasi perbandingan benchmark lama** (`BENCHMARK_REPORT.md`
PASS 85/192 vs 84/192) untuk keputusan routing — dipakai hasil rescoring di
bawah, bukan angka lama.

1. **Golden `CA-001` dikoreksi.** Fixture lama menghitung selisih
   underapplied overhead (4.000) dua kali: COGM salah memakai
   `actual_manufacturing_overhead` (91.000), padahal COGM seharusnya memakai
   `applied_overhead` (87.000), dan underapplied overhead hanya ditutup satu
   kali ke COGS. Nilai benar: COGM 155.000, unadjusted COGS 148.000,
   adjusted COGS 152.000 (sebelumnya 159.000/152.000/156.000). Lihat
   pembuktian lengkap di dokumen audit.
2. **Sitasi grup** (`citation_present`): menerima `[1]`, `[1, 2]`,
   `[1, 2, 3]`, dst., bukan hanya literal `[1]`. Tetap hanya memverifikasi
   *keberadaan* penanda sitasi, bukan apakah tiap ID benar-benar mendukung
   klaim — verifikasi dukungan semantik sumber tetap di luar scope checker
   deterministik ini.
3. **Parafrasa eksplisit**: `contains_all`/`contains_any` sekarang menerima
   satu entri `values` berupa list alternatif (mis.
   `["Januari", "January"]`, dipakai pada `FI-002` untuk nama bulan). Entri
   string biasa tetap berperilaku identik dengan checker v1 (dibuktikan lewat
   `test_checker_v2.py` dan `run_baseline.py --mode offline` tetap 23/23
   PASS).
4. **Cakupan contoh eksplisit** (`requires_example`, dipakai pada `SS-001`):
   PASS hanya jika response memuat penanda contoh ("contoh", "misalnya",
   "for example", "e.g."). Checker v1 meluluskan definisi tanpa contoh
   walau corpus mensyaratkannya.
5. **Konsistensi kalkulasi berantai** (`numeric_consistency`, dipakai pada
   `CA-004`): mengekstrak satu angka "hasil akhir" per kemunculan label
   (prioritas: angka setelah `=` terakhir di window setelah label) dan FAIL
   bila ditemukan nilai berbeda untuk label yang sama dalam satu respons.
   **Batas eksplisit dan diketahui:** pada 384 respons Phase 4 asli, extractor
   regex ini terbukti tidak cukup andal untuk membandingkan ke angka rujukan
   eksternal pada teks markdown/tabel nyata (salah menangkap angka arus kas
   mentah, sel tabel lain, atau eksponen formula alih-alih nilai kini yang
   dimaksud). Karena itu `expected_values`/perbandingan ke rujukan **tidak
   dipakai** pada case `CA-004`; check ini hanya aktif sebagai deteksi
   kontradiksi antar-kemunculan label yang sama di respons yang sama, dan
   pada data Phase 4 yang ada tidak mengubah status satu pun sample (setiap
   label hanya disebut sekali per respons). Temuan audit asli — tiga repetisi
   `gemini-3.5-flash-lite` pada `CA-004` menulis nilai kini tahun ke-2 yang
   keliru — **tetap belum diverifikasi otomatis** dan masih memerlukan
   pembacaan manusia; ini bukan klaim bahwa checker sudah menutup temuan itu.

Kapabilitas `numeric_consistency` dan `expected_values` tetap tersedia untuk
case masa depan dengan format teks yang lebih dapat diprediksi (dibuktikan
lewat unit test terpisah di `test_checker_v2.py`), hanya tidak dipakai untuk
gating `CA-004` sampai ekstraksi lebih andal atau tersedia sumber
terstruktur (mis. hasil tool `calculate` yang tersimpan).

## Inventaris pipeline aktual (snapshot 2026-09-22)

Tabel ini mencatat perilaku yang ditemukan dari source code sebelum perubahan
produksi. Kolom gap adalah input phase berikutnya, bukan klaim bahwa Phase 1
sudah memperbaikinya.

| Lapisan | Bukti source | Perilaku aktual | Gap terhadap spec final |
|---|---|---|---|
| Endpoint utama | `Backend/ai/main.py:_stream_chat_response()` | `/api/chat/stream` mengirim status → token → artifacts → saving → done/error | Belum ada frame partial/interrupted/final yang eksplisit |
| Router intent | `Backend/ai/router.py:contains_keyword()` | Keyword dicari sebagai substring mentah | Token pendek seperti `hi` dapat cocok di tengah kata Indonesia dan salah mengubah intent menjadi `CASUAL_CHAT` |
| Kompleksitas | `Backend/ai/router.py:classify_complexity()` | General knowledge: LOW `<15`, MEDIUM `15–29`, HIGH `>=30` kata; file selalu MEDIUM | Risiko, tool, jumlah langkah, dan kalkulasi belum menjadi sinyal routing |
| Model | `Backend/ai/router.py:select_model()` | LOW/MEDIUM → `gemini-3.1-flash-lite`; HIGH → `gemini-3.5-flash-lite` | Keputusan belum dibuktikan benchmark blind tiga repetisi |
| Context | `Backend/ai/context_manager.py` | Enam turn terakhir + `running_summary` | Preferensi akun lintas chat belum ditemukan |
| RAG | `Backend/ai/rag.py` | Hanya intent TasKU tertentu; filter user diterapkan di layer retrieval | Bukan quality planner umum |
| Prompt | `Backend/ai/response_planner.py`, `prompt_builder.py` | Planner deterministic-first + prompt target `phase3-1.0.0`; legacy hanya rollback | Coverage checker belum menjadi gate regeneratif runtime |
| Web Search | `Backend/ai/web_search.py`, `tools_web_search.py` | Tavily, timeout 8 detik; error/credential kosong dikonversi ke hasil kosong | Kegagalan tidak membawa status typed yang menjamin warning fallback ke pengguna |
| Calculator/code | `Backend/ai/tools_calculator.py`, `main.py` | Tool `calculate` read-only, AST whitelist, Decimal 40 digit; wajib untuk multi-step/high-risk | Code execution umum tidak tersedia; expression tetap dipilih model lalu dihitung tool |
| Generation | `Backend/ai/gemini_client.py` | Temperature default 0,7; tidak menetapkan `max_output_tokens` | Output budget belum berbasis profil tugas |
| Fallback | `generate_agentic_stream()` | Jalur utama hanya memakai satu model hasil routing | Fallback model hanya ada pada jalur non-agentic/stream tanpa tool |
| Artifact | `artifacts.py`, `stream_filter.py` | Tag artifact ditahan dari teks, lalu diparse setelah generation | Urutan teks-visual tidak direpresentasikan sebagai ordered segment protocol |
| Persistence | `conversations.py`, `main.py` | Teks bersih, model, route, stages, artifacts/sources disimpan; save failure tetap mengirim done | Token usage, finish reason, prompt size, attempt/fallback belum tersimpan |
| Frontend SSE | `tasku-buddy-frontend/src/lib/chat-sse.ts`, `chat-store.ts` | Token ditambah incremental; frame `done` mengganti teks final; error menandai message gagal | Tidak ada tipe interrupted/version retry pada kontrak frame |
| Frontend render | `chat-markdown.tsx`, `routes/_authenticated/bot.tsx` | Markdown → sources → action/follow-up chips → artifacts | Artifact tidak berada pada posisi semantik di antara segmen teks |
| Memory | pencarian source backend/frontend | Ditemukan memory file percakapan, tidak ditemukan account response-preference memory | Automatic-save + notice Undo + RLS preference belum ada |
| Observability | `main.py` frame `done` dan row message | Model/route/stages ada | `finish_reason`, input/output tokens, duration backend, fallback, tool trace, dan ukuran prompt belum lengkap |

## Snapshot baseline Phase 1

- Corpus: 64 case, delapan kelas × delapan case.
- Coverage: 100 aturan normatif, masing-masing mempunyai positive dan edge/failure mapping.
- Offline harness: 23/23 baseline case PASS terhadap fake output; ini memvalidasi
  runner/check/sanitasi, bukan kualitas Gemini.
- Live text-only: 8 case, actual model tercatat; 5 PASS dan 3 FAIL pada
  snapshot tersimpan. Ini baseline satu run, bukan benchmark statistik.
- `SS-001`: respons definisi sederhana menambahkan penutup engagement yang
  tidak menghasilkan deliverable/verifikasi baru.
- `CS-004`: `gemini-3.1-flash-lite` memilih margin atas harga jual saja dan
  tidak menyajikan skenario markup Rp96.000.
- `CA-004`: `gemini-3.1-flash-lite` menghasilkan headline NPV positif yang
  bertentangan dengan rincian NPV negatif serta angka akhir yang tidak konsisten.
- Web Search, file upload, LLM judge, dan human review masih `NOT_RUN`; status
  tersebut bukan PASS dan harus dilengkapi pada phase benchmark/validasi terkait.
- Variansi antarrun yang terlihat selama kalibrasi menguatkan kebutuhan tiga
  repetisi per model/case pada Phase 4; baseline Phase 1 tidak dipakai untuk
  memilih model.

Laporan mesin dan ringkasannya tersimpan di `results/baseline-offline.*` serta
`results/baseline-live.*`. Output sudah melewati redaksi credential/email dan
batas ukuran sebelum ditulis.

## Gate Phase 3

- Prompt target: `phase3-1.0.0`, hash
  `44a26ef3cead1e4cd5d62c7988ff2134ae8e8e43481c1671a7762a6beb36a986`.
- Target 8/8 PASS; critical failure 0; generation error 0.
- Correctness proxy naik `+0,3333`; incomplete subset naik `+0,6667`; tidak ada
  dimensi inti yang turun.
- Kalkulasi NPV yang sebelumnya critical gagal menjadi PASS setelah jalur live
  memakai calculator deterministik.
- Ini satu-run prompt regression gate, bukan benchmark pemilihan model.

Laporan: `results/phase3-ab.json` dan `results/phase3-ab.md`.

## Phase 4 — Benchmark model (status BLOCKED pada judge/human review)

- Generasi kandidat lengkap: 384/384 kombinasi valid setelah verifikasi
  model aktual, prompt hash, suhu, budget 4096, fixture web, dan repetisi.
- Tiga output review `CS-006 / 3.5` yang sempat terpotong digenerasi ulang dan
  disupersede secara eksplisit dalam `merge_phase4.py`; dataset final utuh.
- Blind judge awal `gemini-3.5-flash` gagal `503 UNAVAILABLE` berulang.
  Penggantinya `gemini-3.6-flash` disetujui pengguna dan sudah menilai 10/64
  case valid. Sisa penilaian terhambat `429 RESOURCE_EXHAUSTED` pada kuota
  free-tier 20 request; skor rubrik, variance, dan pairwise masih parsial,
  sehingga semua keputusan kelas tetap `NOT_RUN`. Checkpoint valid dapat
  dilanjutkan ketika kuota tersedia.
- `BENCHMARK_REPORT.md` dan `results/phase4-summary.json` adalah rekap status;
  `results/phase4-human-review.json` adalah paket lokal blind 64 case/384
  respons yang mencakup context, file, dan fixture web untuk fallback dua
  reviewer manusia independen. Checkpoint/raw output sengaja diabaikan Git.
- Tidak ada keputusan routing produksi sampai judge/human review dan
  persetujuan pengguna selesai.
- Probe alternatif non-resmi dicatat di
  `../../../../Docs/ai-response-quality-phases/phase-04-model-benchmark.md`:
  Gemma 4 31B lolos kontrak JSON pada 3 case tetapi beberapa case lain terkena
  503; 3.8 Flash terkena 503 pada probe judge dan Gemma 4 26B A4B belum
  menghasilkan JSON judge valid. Skor probe tidak digabung ke checkpoint resmi.
- Audit tool calling lanjutan: kedua kandidat resmi memanggil tool yang
  diharapkan pada 24/24 case kalkulasi dan 24/24 current/web per model, tetapi
  PASS deterministik berturut-turut hanya 6/24 dan 0/24 (3.1), serta 9/24 dan
  3/24 (3.5). Gemma 26B/31B menyelesaikan full roundtrip terpilih hanya dengan
  jeda 65 detik setelah tool; tanpa jeda panggilan lanjutan terkena 429.
  Direct tool call 3.8 Flash berhasil, tetapi full roundtrip terkena 503.
  Ditemukan pula jawaban NPV pasca-kalkulator yang inkonsisten dan checker
  sitasi `CW-001` yang menolak format grup `[1, 2, 3]`. Ini belum mengubah
  dataset, checker, judge resmi, atau keputusan routing. Detail, batas uji,
  dan keputusan versi yang diperlukan ada di dokumen Product Phase 4.

## Phase 4 — Judge tunggal Claude, bukan Gemini (2026-09-23, keputusan pengguna)

Setelah `gemini-3.6-flash` dan `gemini-3.8-flash` gagal karena kuota/ketersediaan (lihat bagian
"Rescoring dengan checker v2" dan dokumen Phase 4), pengguna secara eksplisit memutuskan:

1. **Melepas kewajiban dua human reviewer independen** dari brief Phase 4 asli.
2. **Memakai Claude (`claude-sonnet-5-judge`) sebagai judge otomatis tunggal** untuk seluruh
   64 case / 384 respons, menggantikan seluruh checkpoint judge Gemini sebelumnya
   (`gemini-3.6-flash` 15/64, `gemini-3.8-flash` 4/64 — tetap tersimpan di `phase4-judge.jsonl`
   lokal sebagai jejak audit, tidak dihapus, tapi tidak dipakai `build_summary`).

**Ini bukan keputusan netral secara metodologis** — Claude bukan bagian keluarga model kandidat
(tidak ada konflik kepentingan langsung seperti memakai 3.1/3.5 sendiri sebagai judge), tapi
**tidak setara dengan dua human reviewer independen** yang didesain untuk menangkap blind spot
judge otomatis manapun. Keputusan ini dicatat sebagai override sadar pengguna, bukan klaim bahwa
Phase 4 selesai sesuai spec aslinya. `phase4-summary.json.status` tetap `PENDING_HUMAN_REVIEW`
secara teknis (kode tidak diubah untuk berbohong soal ini) — pengguna yang memutuskan untuk
menerima hasil otomatis sebagai cukup untuk melanjutkan.

**Bug ditemukan dan diperbaiki saat regenerasi laporan:** `build_summary()`/`build_human_review_packet()`
di `blind_score.py` sebelumnya memakai `deterministic_evaluation` yang TERSIMPAN dari saat generasi
(checker v1, sebelum Phase 64), bukan dihitung ulang dengan checker v2 saat ini — sehingga kolom
"Critical" di `BENCHMARK_REPORT.md` sempat memuat false positive checker v1 yang sudah diperbaiki
(mis. `FI-002` "months", `CW-001` sitasi `[1]`). Diperbaiki dengan evaluasi ulang deterministik segar
per sampel dari `cases.jsonl` terkini (lihat diff `blind_score.py`), bukan trust data tersimpan.

Hasil akhir (384/384 generasi, 64/64 case dinilai `claude-sonnet-5-judge`, checker v2 + fix staleness):

| Kelas | Keputusan | Critical (determ.+judge) 3.1/3.5 |
|---|---|---:|
| calculation | BLOCKED | 26/30 |
| complex_stable | BLOCKED | 5/4 |
| current_web | BLOCKED | 9/13 |
| file_extraction | BLOCKED | 6/9 |
| high_risk | BLOCKED | 11/19 |
| long_format_artifact | BLOCKED | 8/6 |
| multi_source_ambiguity | BLOCKED | 4/4 |
| simple_stable | INCONCLUSIVE (tie-break: `gemini-3.1-flash-lite`) | 0/0 |

**Pembacaan yang benar:** BLOCKED di 7/8 kelas berarti **tidak ada model yang lolos ambang
`critical_failures=0` di seluruh 24 sampelnya** — bukan bahwa kedua model tidak layak pakai sama
sekali. Dekomposisi manual (lihat `Docs/ai-response-quality-phases/phase-04-model-benchmark.md`)
menunjukkan mayoritas critical berasal dari checker DETERMINISTIK (golden-values, citation, dll,
bukan dari penilaian Claude) — artinya kesenjangan itu nyata secara substantif (jawaban salah
angka/kehilangan elemen wajib pada sebagian sampel), bukan artefak checker yang sudah diperbaiki
di Phase 64. Rekap lengkap dan rincian per-kelas ada di `BENCHMARK_REPORT.md` dan
`Docs/ai-response-quality-phases/phase-04-model-benchmark.md`.

Router produksi **tidak diubah**. Persetujuan tabel routing pengguna belum diminta/diberikan
karena hasil BLOCKED tidak menghasilkan tabel routing yang bisa disetujui untuk sebagian besar
kelas.

## Phase 4 — Rescoring dengan checker v2 (Phase 64, belum jadi keputusan routing)

`rescore_phase4.py` menilai ulang 384 sample lokal (`results/phase4-combined.jsonl`)
dengan checker v2 dan golden `CA-001` yang sudah dikoreksi, tanpa memanggil
model/API apa pun dan tanpa mengubah data mentah yang sudah tersimpan. Hasil
agregat (`results/phase4-rescore-summary.json`, aman di-commit) menggantikan
angka PASS deterministik lama untuk audit, **bukan untuk keputusan routing**:

| Kelas | 3.1 lama -> baru | 3.5 lama -> baru |
|---|---:|---:|
| calculation | 6/24 -> 7/24 | 9/24 -> 6/24 |
| complex_stable | 17/24 -> 17/24 | 19/24 -> 19/24 |
| current_web | 0/24 -> 3/24 | 3/24 -> 3/24 |
| file_extraction | 12/24 -> 15/24 | 9/24 -> 12/24 |
| high_risk | 10/24 -> 10/24 | 4/24 -> 4/24 |
| long_format_artifact | 15/24 -> 15/24 | 14/24 -> 14/24 |
| multi_source_ambiguity | 11/24 -> 11/24 | 14/24 -> 14/24 |
| simple_stable | 14/24 -> 13/24 | 12/24 -> 9/24 |

17 dari 384 sample berubah status. Delta ini sesuai temuan audit terarah
per kasus:

- `CW-001` (current_web/3.1): 3/3 repetisi FAIL -> PASS — sitasi grup
  `[1, 2, 3]` sekarang diterima.
- `FI-002` (file_extraction, kedua model): 6/6 repetisi FAIL -> PASS —
  nama bulan Indonesia/istilah tren sinonim sekarang diterima.
- `SS-001` (simple_stable): 1/3 repetisi 3.1 dan 3/3 repetisi 3.5 PASS ->
  FAIL — checker sekarang mensyaratkan penanda contoh eksplisit, sesuai
  jumlah repetisi yang benar-benar tidak menyertakan contoh pada audit
  manual.
- `CA-001` (calculation): 1/3 repetisi 3.1 FAIL -> PASS (jawaban benar
  152.000 yang tadinya di-FAIL golden yang salah), 3/3 repetisi 3.5 PASS ->
  FAIL (jawaban itu mengikuti golden lama yang salah, bukan metode yang
  benar).
- `CA-004`: tidak ada perubahan status — lihat batas `numeric_consistency`
  di bagian "Checker v2 — changelog" di atas; temuan nilai tahun ke-2 yang
  keliru pada 3.5 masih memerlukan verifikasi manusia.

**Ini bukan keputusan model/routing.** Blind judge independen baru menilai
10/64 case dan dua human reviewer independen belum menilai; keputusan kelas
Phase 4 tetap `NOT_RUN` sampai keduanya selesai dan disetujui pengguna,
sesuai gate di `Docs/ai-response-quality-phases/phase-04-model-benchmark.md`.
Detail per-sample (`results/phase4-rescore-details.json`, berisi cuplikan
teks respons) tersimpan lokal dan diabaikan Git.

## Phase 72 — case CW-007, CW-008, CA-008 dirumuskan ulang (2026-09-24)

Sampel lama (Phase 4, Phase 69) untuk `CW-007`, `CW-008`, dan `CA-008` TIDAK
sebanding dengan definisi case sekarang: prompt/fixture berubah (metformin untuk
`CW-007`, Garuda Indonesia untuk `CW-008`, `golden/sales_january_conflict.csv`
untuk `CA-008`). Jangan mengevaluasi ulang sampel lama ketiga case itu terhadap
`cases.jsonl` saat ini (`rescore_phase4.py`, `blind_score.py` melakukannya secara
default); pakai sampel dari `results/phase72-validation.jsonl`.

`benchmark_models.py`: fixture `web_search_unavailable` di `tools.fixtures` kini
benar-benar menonaktifkan tool web (`_needs_web`). Hanya `CW-008` yang memakainya.

## Phase 78 — pelonggaran checker dan perbaikan case setelah dataset Phase 77 (2026-09-24)

Dilakukan SETELAH melihat hasil Phase 77 (risiko overfit; kontrol negatif di
`test_case_checks.py::Phase78Checks`). Checker: `SS-007`, `FI-004`, `FI-008`, `AM-005`,
`HR-006`, `CA-007`, `AR-008`. Case yang DIDEFINISIKAN ULANG sehingga sampel lamanya
tidak sebanding: `AM-004` (fixture baru `golden/policy_official_older.json` dan
`golden/policy_partner_newer.json` agar premis "file terbaru" benar), `AM-007`
(prompt kini memuat topik; check `three-points` menjadi regex tiga bullet, bukan
literal `- Poin 1`), `AR-008` (prompt kini memuat topik). Sampel Phase 77 untuk
ketiga case itu tidak boleh dievaluasi ulang dengan definisi baru.

## Phase 82 — `CA-004` konsistensi tahun dan `CA-008` resolusi (2026-09-24)

`numeric_consistency` kini mendukung `exclude_values` per grup: nilai MASUKAN yang sah muncul di
samping label (arus kas 40/45/50 di samping "Tahun N") tidak dianggap kontradiksi. Dipakai `CA-004`.
BATAS: check ini hanya mendeteksi kontradiksi internal; nilai perantara yang salah tetapi konsisten
(mis. 35,84 alih-alih 35,87) TIDAK terdeteksi. Akurasi rincian harus diperiksa manual/judge.
`CA-008` `resolution` menerima desimal berkurung LaTeX (`29{,}17%`) dan persen dibulatkan (29%/93%).
Batas: dua persen tak terkait yang kebetulan 29 dan 92/93 juga lolos.

## Phase 87 — bukti web judge dan case yang diperbaiki (2026-09-25)
- Judge kini melihat fixture web yang sama dengan kandidat (`phase4-web-fixtures.json`) dan tidak menampilkan fixture untuk case tanpa tool web. Cache Phase 4 lama tidak lagi dipakai sebagai sumber utama; skor web Phase 77/83/86 yang lama tidak boleh dipakai.
- Sitasi pada case web diperiksa dengan `citation_present` (penanda apa pun), bukan `[1]` tertentu, karena urutan hasil pencarian tidak stabil.
- `AR-005` dan `CW-006` didefinisikan ulang (data paket inline; prompt petisi X Corp ke FTC), `AM-002`/`FI-005` diperketat; hasilnya tidak sebanding dengan dataset lama.
- Cakupan regenerasi ditentukan dari hash system prompt per case, bukan dugaan.
