# Prompt dan Response Planner Works

Status kebijakan: **Phase 280A, 2026-10-08**; validasi runtime/offline lanjutan dilakukan Claude
(Codex tidak menjalankan Python sesuai instruksi). Source of truth tetap
`Backend/ai/prompt_builder.py`, `response_planner.py`, dan `schemas.py`.

## Berkas aturan (31e.4)

Kalimat aturan statis `prompt_builder.py` ada di `agent_context/rules/classic/*.md`; logika, label bagian, dan jangkar
`.replace()` tetap di Python sampai 31e.15. Format: kepala `---` berisi `name` (sama dengan nama berkas) dan `summary`
(opsional `keywords`, `max_tokens`), lalu isi. Isian `{nama}` harus ada di `loader.PLACEHOLDERS`; `render()` menolak isian
yang kurang atau lebih. Berkas hilang atau rusak = Works berhenti saat mulai. `test_agent_context_prompts.py` memastikan
prompt sama byte demi byte dengan rekaman; rekam ulang hanya bila teks SENGAJA diubah.

## Profil `lean` (31e.6)

`AI_CONTEXT_PROFILE=lean` (bawaan `classic`; belum ada tampilan) mengganti teks prompt dengan `rules/core/`, `styles/`,
`modes/`, dan `language/`. `assembler.assemble_lean` menaruh bagian tetap sebelum batas cache dan bagian berubah
sesudahnya; tanggal selalu paling akhir. Subagen juga menerima `core/` (tanpa `core/find.md`, 31e.7a).
`prompt_version` = `lean-1`. Uji: `test_agent_context_lean.py` (rekaman `evaluation/prompt_recording_lean_31e6.json.gz`).

- Gerbang sama dengan `classic`; tool juga, ditambah `open` (31e.7a). `response_plan` tetap dibuat (`depth_policy="lean"`): cek bentuk khusus `rich`
  dan perbaikannya mati, `completion_checks` dan `explicit_limits` tetap.
- Bahasa jawaban: `account_memory.response_language()`; kosong = ikut bahasa pesan.
- Fitur (31e.7a): bagian tetap memuat `core/find.md` dan satu baris per fitur yang tersedia untuk giliran itu (paling banyak 350
  token), hanya bila tool `open` ditawarkan. Panduannya `rules/guides/<nama>.md` (paling banyak 500 token; `artifact.md` = aturan
  bersama panduan artifact).
- Penyiapan (31e.7b, `agent_context/selector.py`): kata kunci di kepala `rules/guides/` hanya untuk pesan pemilik saat ini
  (bukan lampiran, hasil web, riwayat, atau kanal tak tepercaya). Paling banyak 3 fitur yang tersedia; panduannya ikut di
  bagian berubah dengan `rules/lean/prepared.md`. Nama benda perlu kata suruh ("grafik penjualan bagus ya" tidak
  menyiapkan grafik); kata kunci berakhiran `!` sudah berupa permintaan. Bila ragu, kosong: model tetap bisa `open`.
- Catatan per jawaban (31e.7b, `messages.context_log`): profil, nama berkas aturan, fitur disiapkan dan dibuka, nama tool.
  Tanpa isi pesan atau ingatan. Juga untuk `classic`; side chat dan incognito tidak disimpan.
- Belum ringkas (teks modul lama, masih Indonesia): blok lingkungan, folder kerja, tujuan `/goal`, persona, tentang
  pengguna, daftar skill, panduan `calc`, dan instruksi profil subagen Summarizer.

## Alur aktif

`build_prompt()` menghasilkan `PromptResult` berisi:

- `system_instruction`: policy target, protocol artifact, context, response plan,
  dan runtime guidance;
- `contents`: riwayat multi-turn native + pesan terbaru;
- `response_plan`: kontrak deterministik untuk turn tersebut;
- `prompt_version` dan `prompt_hash`: identitas input benchmark.

Response planner tidak memanggil model. Ia menentukan intent jawaban,
subpertanyaan material, audience, detail profile, currentness, risk, kebutuhan
web/file/calculation, mode output, ambiguity strategy, struktur opsional, dan
completion checks.

## 🗺️ Diagram Alur Pembentukan Prompt

Sumber: `Backend/ai/prompt_builder.py` `build_prompt()` (±1817-1990) dan `response_planner.py`.

```mermaid
flowchart TD
    IN["message, route (RouteResult), context, rag_result, file_context, account prefs, stored files"] --> RED["redact_secrets(message, stored files)"]
    RED --> PL{"response_planner_enabled()? (AI_RESPONSE_PLANNER_ENABLED)"}
    PL --> LEAN{"AI_CONTEXT_PROFILE = lean? (31e.6)"}
    LEAN -- "ya" --> ALEAN["assemble_lean: rules/core + gaya + bagian tetap, batas cache, bagian berubah, tanggal"]
    PL -- "ya" --> PLAN["build_response_plan (deterministik, tanpa model)"]
    PL -- "tidak" --> LEGP["LEGACY_BASE_SYSTEM_PROMPT, tanpa response plan"]
    PLAN --> DEPTH{"AI_DEPTH_POLICY = rich?"}
    DEPTH -- "ya (default)" --> ASM{"AI_PROMPT_ASSEMBLY = dynamic? (Phase 286)"}
    ASM -- "ya (default)" --> MOD["prompt_modules.assemble: RENCANA GILIRAN INI + modul inti + modul dipicu plan/permintaan eksplisit"]
    ASM -- "static" --> RICH["RICH_BASE + RICH_DYNAMIC utuh + kontrak kebutuhan + capability completion checks"]
    MOD --> RICH2["RICH_BASE + DYNAMIC terpilih + kontrak kebutuhan + capability completion checks"]
    RICH2 --> OUT
    DEPTH -- "legacy" --> BASE["BASE_SYSTEM_PROMPT + DYNAMIC legacy byte-identik"]
    RICH --> OUT
    BASE & LEGP --> SYS["system_instruction = [awalan stabil] base + USER CONTEXT (nama) + ACCOUNT PREFERENCES + SUMMARY + STORED FILES, lalu [berubah per giliran] DYNAMIC + ROUTING CONTEXT + FILE CONTEXT + response instructions + tanggal/jam (paling akhir)"]
    PLAN --> OUT{"AI_RESPONSE_OUTLINE aktif dan plan rich eligible?"}
    OUT -- "ya: katalog ID/EN aman" --> HINT["Hint H2 kondisional: hanya bagian relevan yang benar-benar ditulis"]
    OUT -- "tidak: byte lama" --> SYS
    HINT --> SYS
    SYS --> RES["PromptResult(system_instruction, contents multi-turn, response_plan, prompt_version, prompt_hash, prompt_modules, response_outline opsional)"]
    HIST["context.recent_history + pesan terbaru"] --> RES
    RES --> GEN["Gemini (generate_agentic_stream)"]
    PLAN -. "requires_calculation" .-> CALC["model wajib memanggil tool calculate"]
```

> **Aturan:** ubah susunan prompt/planner → ubah diagram ini dalam commit yang sama.

## Policy target

`AI_DEPTH_POLICY=rich` memilih `RICH_BASE_SYSTEM_PROMPT` dan `RICH_DYNAMIC_SYSTEM_INSTRUCTION`.
`BASE_SYSTEM_PROMPT` dan `DYNAMIC_SYSTEM_INSTRUCTION` dipertahankan sebagai konstanta rollback
Phase 3, bukan nama untuk policy rich aktif. Rich mengganti bagian kebijakan yang bertentangan;
instruksi baru tidak sekadar ditambahkan setelah larangan lama.

Policy rich menerapkan:

- answer-first dan seluruh subpertanyaan material terjawab;
- bahasa mengikuti `reading_level`: simple mendefinisikan istilah dengan bahasa awam,
  normal tetap mudah diikuti, expert boleh memakai kosakata teknis sesuai permintaan;
- jawaban default lengkap dan berlapis: inti dulu, lalu definisi, analogi, cara kerja, contoh berangka, kesalahan
  umum, langkah berikutnya, asumsi + rekomendasi tegas + break-even/what-if, diagram teks bila membantu;
- dua sumbu `length_profile` dan `reading_level`: "lebih sederhana" mengubah bahasa,
  bukan panjang atau diagram; default konsep/cara kerja/perbandingan/debug/tutorial detailed,
  detail eksplisit/kompleksitas tinggi exhaustive; detailed sekitar 500–900 kata dan exhaustive
  900–1.500 hanya panduan lunak, bukan kuota atau syarat kelulusan;
- ringkas untuk batas eksplisit dan casual; data Works standard dengan data lengkap yang relevan;
  fakta tunggal diberi jawaban langsung dan konteks singkat bila membantu:
  lookup pendek, konversi diawali angka, konfirmasi/pertanyaan ya-tidak, arti kata/sinonim/antonim/kepanjangan,
  dan aritmetika dua bilangan dengan satu operasi tanpa permintaan derivasi (Phase 217,
  `AI_PLANNER_SIMPLE_FACT_V2`, default aktif; `0/false/no/off` mengembalikan perilaku lama). Fakta tunggal tidak memakai
  heading; aritmetika sederhana hanya memuat jawaban langsung dan hasil, tanpa what-if/break-even.
  Pertanyaan konsep untuk pemula seperti "Apa itu API?" dan "Jelaskan inflasi" tetap berlapis (Phase 144);
- “singkat” memadatkan kata, bukan menghapus truth condition, risiko,
  uncertainty, atau sitasi;
- heading `##` default untuk jawaban lengkap (bukan judul bold); kesimpulan hanya bila diminta atau menambah aturan
  keputusan/langkah berikutnya, tidak pernah rekap; tanpa disclaimer generik;
- berhenti setelah jawaban selesai, tanpa generic engagement closing;
- chat sebagai default; document ditentukan explicit request/lifecycle, bukan
  jumlah kata;
- dua skenario untuk dua interpretasi material yang dapat dijawab ringkas;
- Web Search untuk currentness dan freshness warning bila pencarian gagal;
- tidak meminta atau menampilkan chain-of-thought.

Kontrak kebutuhan bersyarat berasal dari planner: hanya bagian yang membantu intent yang
dipenuhi. `visual_aid=required` menghasilkan completion check diagram ASCII atau Mermaid bila
`artifact_hint` memilih diagram. Struktur kecil (≤8 node) memakai ASCII; >8 node, banyak cabang,
atau unduhan diagram memakai Mermaid. Satu struktur tidak digambar dua kali.

`artifact_hint` dan `code_example` dikirim sebagai completion check per turn: kode/rumus/perintah
bisa disalin dengan label bahasa yang tepat; perbandingan dua opsi dan ≥3 kriteria memakai tabel
Markdown, ≥3 opsi memakai artifact table; data tren/proporsi memakai chart; rumus satu variabel
memakai parametric-chart bila membantu; belajar/konsep memakai quiz 3 soal; tutorial memakai
carousel atau langkah bernomor; rencana memakai checklist/progress; rekomendasi tunggal memakai
featured-card; beberapa pendekatan memakai options-card. Maksimal dua artifact berbeda; tidak
untuk casual/brief/satu kalimat. Progress numerik hanya memakai status yang diketahui, bukan
persentase rekaan. Tabel kapabilitas lengkap ada di [response-guidance.md](response-guidance.md).
Quiz baru wajib mempunyai `rationale` pada setiap opsi (benar dan salah) selain `explanation`
per soal; penerimaan artifact lama tetap kompatibel mundur.

`clarify_policy=ask_first` meminta satu putaran berisi 1–4 pertanyaan berpilihan konkret untuk
deliverable personal dengan parameter berdampak material yang tidak aman diasumsikan. Tiap
pertanyaan menawarkan "pakai asumsi wajar/lewati". Permintaan "kerjakan langsung" tetap dikerjakan.
`answer_then_offer` menjawab penuh tanpa menahan jawaban utama; `never` melarang klarifikasi.
`build_prompt` menerima `ask_round`, `ask_user_available`, dan `clarification_answered` untuk
pemanggil yang mempunyai state tersebut. Setelah function response, prompt melarang re-ask.
Riwayat yang berakhir pada structured `functionResponse`/`function_response` bernama
`ask_user_question`, atau role function/tool dengan nama tersebut, juga menandai jawaban
klarifikasi. Teks pengguna biasa, JSON yang ditempel sebagai teks, diam, dan tool turn lama
yang sudah disusul jawaban substantif tidak dianggap sebagai sinyal tersebut.
Tool yang tidak tersedia memakai fallback teks yang tetap membantu. Jalur stream saat ini
belum meneruskan flag incognito/availability tersebut, dan resume menggunakan prompt tersimpan;
parameter ini tidak diklaim sebagai perubahan wiring pipeline di luar whitelist Phase 280A.
Batas satu putaran pada jalur produksi ditegakkan lewat instruksi model; batas keras
`MAX_ASK_ROUNDS=2` di luar whitelist belum diubah, sehingga bukan jaminan enforcement runtime baru.

Aturan keselamatan artifact tetap: ACTION tidak berasal dari teks bebas, SUGGESTIONS hanya
unggahan tanpa teks, URL tidak dikarang, dan grammar/validasi artifact tetap berlaku.

`LEGACY_BASE_SYSTEM_PROMPT` hanya dipertahankan untuk rollback. Aktifkan dengan
`AI_RESPONSE_PLANNER_ENABLED=false`; mode ini menonaktifkan response plan dan
metadata prompt target. Trigger legacy `>250 kata => document` sudah dihapus dari
instruksi dinamis sehingga rollback tidak menghidupkan konflik itu kembali.

## Kalkulasi

Jika planner menandai `requires_calculation`, model wajib memanggil native tool
`calculate` sebelum menulis hasil multi-langkah/berisiko tinggi. Tool memakai AST
whitelist dan `Decimal` 40 digit; ia menolak nama, function call, assignment,
akses file, dan kode arbitrer. Total dihitung dari input belum dibulatkan dan
pembulatan hanya pada hasil tampilan final.

Jalur streaming `/api/chat/stream` menyediakan tool tersebut (satu-satunya jalur chat;
`/api/chat` dan `/api/chat-v2` dihapus 2026-10-07, Phase 238). Bila tool tidak tersedia,
prompt memerintahkan model menandai hasil sebagai belum terverifikasi.

## Identitas prompt dan rollback

Manifest: `Backend/ai/evaluation/prompt_target.json`.

- Legacy version: `phase3-2.7.3`
- Legacy SHA-256: `e3170a1be2a90ef8a279b99033ccd5bc099aa2daa1953b8f535895c643476084`
- Legacy target base: 7.807 karakter; dynamic: 37.734 karakter
- Legacy base: 9.668 karakter
- Rich version: `4.0.0`; planner `4.1.0` (Phase 291: target panjang `detailed` 600-900 / `exhaustive` 1.000-1.500 kata prosa, di bawah 450/800 = terlalu pendek; tidak mengubah hash target prompt).
- Rich SHA-256: `2ac5ad0301621ba5db1cf0fb2a21ffd9e59c1b59df7ead145c6244ea0def827a`.
  Dihitung ulang dari literal sumber dan transformasi deterministik menggunakan JavaScript;
  metode yang sama mereproduksi hash legacy. Konfirmasi melalui Python tetap gate Claude.
- Hash rich dihitung oleh `compute_prompt_target_hash(depth_policy="rich")` dari version,
  rich base, rich dynamic, dan rich response-plan template. Hash legacy memakai konstanta lama
  dengan `depth_policy="legacy"`.

`AI_DEPTH_POLICY=legacy` mempertahankan planner/prompt lama di bawah konfigurasi snapshot M1.
`AI_RESPONSE_PLANNER_ENABLED=false` adalah rollback terpisah yang menonaktifkan planner dan
metadata target. Manifest Phase 3 tetap frozen; test memeriksanya secara eksplisit pada legacy.
Seluruh pemilihan bersifat deterministik dan tidak menambahkan panggilan model.

## Awalan stabil (15.3-a)
`build_prompt` menyusun `system_instruction` dengan urutan tetap supaya cache prefiks provider bisa dipakai antar-giliran: **awalan stabil** (basis prompt, `USER CONTEXT` yang HANYA berisi nama, `ACCOUNT PREFERENCES`, `CONVERSATION SUMMARY`, `STORED FILES`) lalu bagian yang berubah per giliran (instruksi dinamis, `CURRENT ROUTING CONTEXT`, `FILE CONTEXT`, `RESPONSE INSTRUCTIONS`) dan terakhir `CURRENT DATE AND TIME` (berubah tiap menit). `PromptResult.stable_prefix_chars` = panjang awalan stabil (dipakai caching 15.3-b). Awalan hanya berubah bila nama, preferensi, ringkasan, atau daftar berkas tersimpan berubah. Dijaga `test_prompt_prefix.py`.

## Prompt dinamis (Phase 286)

`prompt_modules.py` memecah `RICH_DYNAMIC_SYSTEM_INSTRUCTION` (teks yang sama, tanpa salinan kedua) menjadi modul bernama dan
hanya mengirim yang relevan untuk giliran ini. Pemecahan lossless (gabungan semua modul == teks asli, diuji). Di depan instruksi
dinamis ditambahkan blok **RENCANA GILIRAN INI**: perintah positif bernomor dari plan (diagram ASCII, bahasa code block, artifact
yang dipicu, atau ask_user lalu berhenti). Rollback: `AI_PROMPT_ASSEMBLY=static` (teks utuh). `legacy` tidak terpengaruh.
Telemetry mencatat modul terpilih di `prompt.modules`.

| Modul | Isi | Dipilih bila |
|---|---|---|
| `artifact.preamble`, `artifact.action`, `artifact.closing`, `text.callout` | aturan umum artifact, larangan ACTION dari teks, penutup "tanpa artifact bila tidak cocok", callout GFM | selalu (inti) |
| `visual.explanation` | aturan diagram ASCII/visual teks | `visual_aid=required`, profil detailed/exhaustive, permintaan visual eksplisit, atau hint `diagram` |
| `visual.physical` | ilustrasi fisik | planner memasang check ilustrasi fisik |
| `code.blocks` | aturan code block | `code_example` bukan none, intent code/debugging, sinyal kode di pesan, atau hint `web-app` |
| `artifact.<tipe>` (18 tipe) | spesifikasi + skema JSON tiap artifact | tipe ada di `artifact_hint` atau diminta eksplisit (kata kunci per tipe di `prompt_modules._EXPLICIT_ARTIFACT_PATTERNS`) |
| `artifact.suggestions` | saran setelah unggahan | ada file dan pesan kosong |
| `artifact.ask-user-question` | aturan tool klarifikasi | `clarify_policy=ask_first` |

Ukuran (korpus 69 kasus): instruksi sistem rata-rata 55.636 -> 26.113 karakter (-53%); rata-rata 5,8 dari 25 modul per giliran.
Bukti kepatuhan pada jawaban nyata: lihat probe 16 pertanyaan di `scripts/manual/depth_live_compare.py`.

### Evaluasi FILE CONTEXT (temuan Phase 284 M3)

FILE CONTEXT tetap dirakit dalam system instruction. Memindahkan konten berkas ke native
contents akan mengubah batas kepercayaan, urutan riwayat/attachment dan identitas snapshot;
perubahan itu memerlukan pengujian prompt injection serta integrasi pipeline di luar scope
ini. Phase 280A tidak mengklaim telah memperbaiki batas kepercayaan tersebut.

Phase 4 wajib menolak sample bila hash, version, model aktual, tool availability,
temperature, atau output budget tidak sama dengan kontrak benchmark.

## Validasi Phase 3

- Planner/structure/prompt: 24 test PASS.
- Calculator: 4 test PASS.
- Evaluation contract: 11 test PASS.
- A/B live: target 8/8 PASS, critical failure 0, generation error 0.
- Laporan: `Backend/ai/evaluation/results/phase3-ab.md`.

Coverage checker Phase 3 hanya untuk test/diagnostic dan belum memicu regenerasi
runtime. Quality gate adaptif penuh tetap scope phase berikutnya; calculator
deterministik dipercepat ke Phase 3 atas keputusan pengguna.

## Producer outline (Phase 281C-BE, 2026-10-10)

`response_outline.py` menyusun judul katalog dari `ResponsePlan.optional_sections`, bukan teks privat, histori, atau isi file. `build_prompt` menggunakan metadata yang sama untuk hint H2 bersyarat dan `PromptResult.response_outline`. Hint membolehkan bagian tambahan dan tidak memaksa bagian opsional yang tidak relevan. Plan rich dengan heading/chat, tanpa batas eksplisit/brief/compact/ask_first, routing non-legacy dan bahasa ID/EN yang dapat dikenali saja yang eligible. Bahasa eksplisit lain/tak dikenali atau permintaan bilingual dilewati. Preferensi akun nonkosong juga dilewati secara konservatif agar heading tidak melawan override bahasa/panjang/format. `IMAGE_GEN` tidak menerima hint.

Saat outline ada, `prompt_hash` adalah SHA256 UTF-8 `system_instruction` aktual termasuk hint. Saat flag off/outline dilewati, identitas target statis `compute_prompt_target_hash` dan semua konstanta prompt rollback/frozen tetap identik. `ResponseTelemetry.record_prompt` tetap merekam fingerprint input aktual. Tidak ada planner/model tambahan; penerimaan judul oleh Gemini nyata BELUM DIUJI.
