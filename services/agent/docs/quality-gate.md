# 🛡️ Quality Gate Adaptif (Phase 6)

Pemeriksaan tambahan hanya bila biaya kesalahan material. Kode: `Backend/ai/quality_gate.py`, `calculation_verifier.py`,
`safe_math.py` (evaluator Decimal berallowlist AST), dipasang di `chat_pipeline/stream_response.py` lewat `gated_agentic_stream()`.

## Tiga level gate (`RouteResult.gate_level`, dari TaskProfile + profil respons Phase 5)

| Level | Kapan | Perilaku |
|---|---|---|
| `direct` | pertanyaan sederhana, kalkulasi sederhana (mis. "hitung 15% dari 240 ribu"), kelas lain | streaming langsung, tidak ada generasi ganda |
| `verify` | kalkulasi berantai/banyak data, angka besar (>= 10 digit / miliar), presisi tinggi, permintaan "pastikan/verifikasi", jawaban web (`current_web`) | jawaban di-buffer, diperiksa, satu repair bila gagal |
| `high-risk-buffered` | `risk == high` atau kelas `high_risk` | seperti `verify`; bila masih gagal jawaban DIBLOKIR (tidak tampil yakin) |

Flag: `AI_QUALITY_GATE=off` mematikan semua gate; `AI_QUALITY_GATE_OFF_CLASSES=current_web,calculation` mematikan per kelas.
Mode routing `legacy` selalu `direct`.

## 🗺️ Diagram Alur Gate

Sumber: `Backend/ai/quality_gate.py` `gated_agentic_stream()` (±888-1040), `classify_gate`, `finalize`.

```mermaid
flowchart TD
    S["gated_agentic_stream"] --> L{"gate.level"}
    L -- "direct" --> PASS["teruskan stream apa adanya"]
    PASS --> DEPTH["rich: audit depth_shortfall setelah selesai; skip jika paused"]
    DEPTH --> TEL["metadata __gate__ hanya telemetry; tanpa repair atau perubahan jawaban"]
    L -- "verify / high-risk-buffered" --> BUF["buffer teks; item non-teks diteruskan; __staged__ ditahan"]
    BUF --> C1["run_checks pass pertama"]
    C1 --> H1{"Ada kegagalan hard, repair tersedia, dan tidak ada operasi staged?"}
    H1 -- "ya" --> R1["__repair_start__ -> repair_instruction (maks 1x) -> run_checks ulang"]
    H1 -- "tidak" --> M
    R1 --> M{"Sisa kegagalan blocking"}
    M -- "hanya unsourced_reference" --> STRIP["strip_unsourced_references, cek ulang"]
    M -- "hanya kode yang bisa diungkapkan (DISCLOSABLE_CODES)" --> NOTE["tambah disclosure_notes, cek ulang"]
    M -- "masih ada dan risiko tinggi / buffered" --> SAFE["pass aman: safe_fallback_instruction (1x)"]
    M -- "tidak ada" --> FIN
    STRIP & NOTE --> FIN
    SAFE -- "lolos" --> FIN
    SAFE -- "gagal" --> REV["__evidence_revert__, pakai hasil sebelumnya"] --> FIN
    FIN["finalize -> passed / repaired / partial_verified / blocked"] --> AUDIT["rich: audit depth_shortfall pada teks final; outcome tetap"]
    AUDIT --> OUT["yield __gate__ report, teks final per chunk, lalu __staged__"]
```

Catatan kode (2026-10-08): selain satu repair, ada langkah `strip_unsourced_references`, `disclosure_notes`, dan satu pass aman (`MAX_SAFE_FALLBACKS`) khusus risiko tinggi; ketiganya belum disebut di tabel di atas.

> **Aturan:** ubah alur gate/repair → ubah diagram ini dalam commit yang sama.

## Pemeriksaan pra-final (`run_checks`)
- **calculation (hard):** persamaan `<ekspresi> = <angka>` di teks dievaluasi ulang dengan `safe_math.evaluate_decimal`
  (AST allowlist, Decimal 40 digit, TANPA `eval`/`exec`), toleransi = pembulatan angka yang ditampilkan (+ galat jumlah suku
  terbulatkan, skala "juta", pemotongan "..."). Ketidakcocokan unit (mg vs g, kg + m, satuan hasil) gagal. Grounding ke hasil
  tool `calculate`: nilai hasil harus muncul dan label yang sama tidak boleh diberi angka lain; error/timeout kalkulator = gagal.
  Perhitungan di luar allowlist (variabel/fungsi) berstatus `NOT VERIFIED` (jawaban diberi catatan, tidak boleh jadi klaim pasti).
- **Web/currentness (Phase 7; kelas `current_web`, atau topik risiko tinggi yang `current_required`)** — detail di `web-search-citations.md`:
  `search_not_attempted`, `freshness_warning`, `citation_present`, `citation_invalid`, `single_source_disclosure`, `stale_disclosure` (hard);
  `citation_unsupported` (hard bila risiko tinggi, selain itu soft), `citation_misattributed`, `conflict_disclosure` (soft).
- **Berkas (Phase 8; detail `file-extraction.md`):** `clarify_only`, `too_many_scenarios`, `extraction_table_missing`, `uncertain_used`, `silent_correction` (hard); `source_missing`, `untraced_input` (soft). Flag `AI_FILE_EXTRACTION`.
- **uncertainty (hard, high-risk):** wajib ada anjuran verifikasi/peringatan risiko.
- **high_risk_condition_missing (hard), coverage, contradiction, citation_range (soft):** dicatat untuk observability; tidak memicu regenerasi.

## Repair dan hasil
Maksimal SATU regenerasi (`MAX_REPAIRS = 1`) setelah pemeriksaan hard gagal, hanya dengan tool baca-saja
(`web_search`, `calculate`); dilewati bila pass pertama menghasilkan operasi bertahap (staged) agar efek samping tidak
digandakan; tidak dilakukan setelah resume `ask_user_question` (konteks parsial). Hasil: `passed`, `repaired`,
`partial_verified` (low/medium: jawaban + catatan keterbatasan), `blocked` (high-risk: jawaban diganti pesan aman tanpa angka
yang belum terverifikasi). Instruksi repair hanya memuat kode pemeriksaan, bukan isi draf, dan tidak boleh disebut ke pengguna.

## Telemetry
`quality_gate` di payload: `level`, `outcome`, `repaired`, `verification`, `first_failed`, `final_failed`, `buffered_ms` — tanpa isi jawaban. Blok `web` (Phase 7) memuat jumlah panggilan/hasil, nomor yang dikutip, dan per sumber `n`/`domain`/`tier`/`date_hint`/`cited` + ringkasan kebijakan; tanpa isi artikel.
Latensi buffer hanya observability.

## Rollback
Set `AI_QUALITY_GATE=off` (atau per kelas). Tes dan korpus golden tetap dipertahankan.

## Phase 280A — kedalaman hanya telemetry

`AI_DEPTH_POLICY=rich` menambahkan `depth_audit()` tanpa panggilan model. Direct tetap meneruskan token dan event tool langsung,
lalu mengirim metadata internal `__gate__` setelah selesai (`outcome=skipped`, bukan klaim telah diverifikasi). Jalur verify dan
high-risk-buffered mengukur teks final setelah transformasi keselamatan yang sudah ada. Turn yang dijeda tidak diukur sebagai
jawaban selesai; rencana `clarify_policy=ask_first` mencatat `checked=false`.

`quality_gate.depth_shortfall` berisi `checked`, `shortfall`, `missing` (ID kebutuhan yang diizinkan), dan `missing_count` di
payload telemetry. Pemeriksaan presence hanya mencakup kebutuhan penting yang tercantum dalam `requirement_contract`:
inti kosong, contoh, kriteria/kondisi memilih, tahapan/timeline, diagnosis/perbaikan, langkah/verifikasi. Kebutuhan opsional dan
ID yang tidak dikenali dilewati. `visual_aid=required` tanpa struktur dalam blok ASCII/text/Mermaid atau tag artifact diagram
juga dicatat. Heading dan jumlah kata tidak menjadi syarat. Planner menentukan kontrak setelah batas eksplisit pengguna diterapkan.

Ini heuristik observability, bukan bukti cakupan semantik atau validitas diagram. Kehadiran artifact dicatat; validitasnya tetap
ditangani parser artifact. Tidak ada `CheckResult` hard/soft baru: `depth_shortfall` tidak masuk `first_failed`/`final_failed`, tidak
mengubah outcome, tidak memicu repair, pass aman, atau blokir. Tidak ada isi jawaban dalam telemetry. Rollback khusus kedalaman:
`AI_DEPTH_POLICY=legacy`; metadata gate legacy tetap sama. `AI_QUALITY_GATE=off` hanya menonaktifkan pemeriksaan gate lama, bukan
observasi kedalaman rich.

`test_depth_gate.py` menguji kesamaan jumlah panggilan klien palsu dan teks legacy/rich pada direct/verify/buffered, pause,
heuristik kontrak, dan penyaringan ID telemetry. Eksekusi verifikasi Phase 280A dilakukan Claude; jangan menyamakan test tertulis
dengan hasil lulus sebelum gate dijalankan.

## Kesesuaian rencana + perbaikan terarah (Phase 288)

Setelah stream jawaban `rich` selesai (tidak dihentikan artifact terminal, bukan jeda ask_user) dan SEBELUM finalisasi segmen dan
persistensi, `plan_conformance.check_conformance` membandingkan jawaban dengan plan: `missing_ascii_diagram`, `missing_code_block:<lang>`,
`missing_artifact:<tipe>` (tabel/progress boleh dipenuhi tabel Markdown/checklist), `missing_table` (perbandingan tanpa tabel).
Celah selalu masuk telemetry `capability_repair`. Bila `AI_CAPABILITY_REPAIR=on`: status `expanding`, lalu `capability_repair.repair`
melakukan paling banyak satu panggilan tool render WAJIB (artifact) dan satu panggilan teks (diagram/code/tabel). Tambahan teks dibuang
bila tidak mengisi celah; galat/timeout/429 -> jawaban utama apa adanya. Hasil dialirkan sebagai segmen baru, masuk `content`,
`segments`, `artifacts`, dan pesan tersimpan; frame terminal tetap sesudahnya, `follow_ups` setelah terminal. Perbaikan ini tidak
melewati gate ulang; prompt melarang fakta/angka/URL baru.

```mermaid
flowchart TD
    S["stream jawaban utama selesai"] --> H{"dihentikan/jeda?"}
    H -- "ya" --> F["finalisasi apa adanya"]
    H -- "tidak" --> C["check_conformance(jawaban, artifact, plan)"]
    C --> T["telemetry capability_repair"]
    C -- "celah + flag on" --> R["status expanding; tool render paksa + satu panggilan teks"]
    R --> A["segmen tambahan (hanya bila mengisi celah)"]
    C -- "tanpa celah / flag off" --> F
    A --> F
    F --> D["response_done/done -> follow_ups"]
```

## Perbaikan diagram ASCII deterministik (Phase 290)

`ascii_repair.py` merapikan isi blok ```text TANPA panggilan model: tab -> spasi (`TAB_SIZE=2` = tab-size diagram di frontend),
glyph di luar daftar disetujui -> padanan berlebar sama, spasi ujung baris dibuang, batas kotak (`┌┐└┘`, `╔╗╚╝`, `+-+`) yang
meleset diratakan, dan rantai horizontal tunggal > 80 kolom dipecah setelah panah. Setiap sunting kotak diterima hanya bila baris
meleset berkurang (atau kotak rapi bertambah), jumlah kotak dan sambungan vertikal tidak turun, dan lebar maksimum blok tidak naik;
verifikasi akhir membandingkan tanda tangan label/urutan/arah panah. Gagal -> blok asli. Korpus 61 diagram nyata
(`evaluation/fixtures/ascii_diagrams.json`): baris kotak meleset 17 -> 1, semua idempoten. Di luar cakupan: kata terpotong di
dalam kotak dan diagram sekuens ber-lifeline (masalah isi, ditangani prompt).

Integrasi: `ResponseFinalizer.accept_text` mengalirkan teks lewat `TextFenceBuffer`; `end_text()` dipanggil setelah loop model,
sebelum jeda ask_user, dan di awal `finalize()`. Karena teks diperbaiki SEBELUM akumulasi, frame token/segmen, `content`,
`segments`, dan pesan tersimpan memuat versi yang sama, juga untuk jalur resume dan teks tambahan perbaikan 288. Telemetry
`ascii_repair`: jumlah blok, blok berubah, jenis perubahan, metrik sebelum/sesudah, dan `released_unrepaired` (batas buffer).

```mermaid
flowchart LR
    M["chunk teks model"] --> B{"di dalam blok ```text?"}
    B -- "tidak" --> E["diteruskan segera"]
    B -- "ya" --> H["ditahan sampai pagar penutup"]
    H -- "lewat 60 baris / 8000 karakter / 8 detik" --> R0["dikeluarkan apa adanya"]
    H -- "pagar penutup" --> F["repair_block + verifikasi properti"]
    F --> E
    R0 --> E
    E --> A["accumulated -> token/segmen -> content tersimpan"]
```

