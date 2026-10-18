# Panduan Respons TasKU Buddy

Status: **canonical implementation guidance setelah Phase 3, 2026-09-22**.
Kebutuhan produk lengkap berada di
[`../../Docs/AI_TEXT_RESPONSE_FINAL_SPEC.md`](../../Docs/AI_TEXT_RESPONSE_FINAL_SPEC.md).

## Prinsip isi

1. Jawab langsung lalu berikan dukungan yang diperlukan.
2. Cakup seluruh subpertanyaan material; panjang bukan tujuan tersendiri.
3. Relevan berarti tidak melebar, tetapi tidak boleh menjadi dangkal.
4. “Singkat” mengubah jumlah kata, bukan kebenaran, kondisi pembatas, risiko,
   ketidakpastian, atau sitasi yang material.
5. Audience default adalah pemula/awam, dan jawaban default lengkap serta berlapis
   (keputusan produk 2026-10-01, Phase 144; lihat `prompt-engineering.md`). Mode ringkas hanya
   atas permintaan eksplisit atau kebiasaan ringkas terpelajar. Level ahli hanya dari sinyal
   teks atau konteks percakapan yang sah.
6. Definisi, mekanisme, contoh, analogi, rumus, data, tips, langkah, batasan, dan
   pengecualian bersifat kondisional: gunakan hanya yang membantu intent.

## Struktur dan penutup

- Jawaban pendek satu intent memakai prosa biasa tanpa heading/kesimpulan ulang.
- Beberapa bagian substantif boleh memakai heading Markdown `##`/`###`.
- Kesimpulan hanya ketika ada sedikitnya tiga bagian utama atau diminta; maksimal
  tiga kalimat dan hanya memadatkan hasil/keputusan.
- Micro-summary hanya setelah bagian yang benar-benar padat.
- Setelah jawaban selesai, berhenti. Jangan menambahkan “ada yang ingin
  ditanyakan?”, “semoga membantu”, atau tawaran generik.
- Follow-up hanya untuk deliverable/verifikasi konkret yang bernilai.
- Kalau pengguna eksplisit minta simulasi respons yang belum selesai/
  terjeda/terputus, ikuti secara literal: berhenti di titik yang diminta dan
  nyatakan status belum selesai/terputus dengan jelas di teks, jangan
  menyelesaikan seperti biasa lalu menyebutnya selesai (Phase 66, 2026-09-23).
- Permintaan satu kalimat menghasilkan tepat satu kalimat tanpa heading, list,
  callout, atau peringatan kedua; seluruh kondisi penting dimasukkan ke kalimat itu.

## 🗺️ Diagram Keputusan Bentuk dan Isi Jawaban

Sumber: bagian-bagian dokumen ini dan `response_planner.py` (`build_response_plan`, `_ambiguity_strategy`).

```mermaid
flowchart TD
    Q["Pesan user"] --> AMB{"Dua interpretasi material?"}
    AMB -- "total salah arah bila lanjut" --> ASK["maks 1 pertanyaan klarifikasi, lalu berhenti"]
    AMB -- "dapat dijawab ringkas" --> SCN["tampilkan dua skenario berlabel (rate ambigu: hitung keduanya via calculate)"]
    AMB -- "tidak" --> CAL{"Kalkulasi multi-langkah / berisiko tinggi?"}
    SCN --> CAL
    CAL -- "ya" --> TOOL["wajib tool calculate sebelum prosa"]
    CAL -- "tidak" --> CUR{"Butuh kondisi terkini?"}
    TOOL --> CUR
    CUR -- "ya" --> WEB["web search + sitasi"]
    CUR -- "tidak" --> FORM
    WEB --> FORM{"Bentuk"}
    FORM -- "permintaan file / reuse / interaktif" --> DOC["document / artifact"]
    FORM -- "selain itu (termasuk penjelasan panjang)" --> CHAT["chat: prosa, heading bila beberapa bagian"]
    CHAT --> VIS{"Tabel / chart / diagram membuat hubungan lebih jelas, atau diminta eksplisit?"}
    VIS -- "ya" --> V["visual inline dekat konteksnya"]
    VIS -- "tidak" --> P["prosa saja"]
    DOC & V & P --> END["berhenti setelah selesai, tanpa penutup generik"]
```

> **Aturan:** ubah aturan bentuk/isi jawaban atau planner → ubah diagram ini dalam commit yang sama.

## Ambiguitas

Jika dua interpretasi material dapat dijawab dengan analisis singkat yang sama,
tampilkan kedua skenario dengan label. Ajukan maksimal satu pertanyaan klarifikasi
hanya bila melanjutkan tanpa jawaban akan salah arah total. Kata “laporan” tanpa
format adalah kasus yang perlu klarifikasi chat vs file.

Khusus rate/persentase/bunga yang ambigu soal basis atau periode (mis. "2% selama
6 bulan" tanpa menyatakan total atau per bulan), hitung KEDUA interpretasi lewat
tool `calculate` dan tampilkan keduanya berlabel -- jangan diam-diam memilih satu
(Phase 66, 2026-09-23). Deteksi pola ini sekarang juga ada di level
`response_planner.py` (`_ambiguity_strategy`, root cause asli kenapa Phase 66
Attempt 1/2 belum cukup untuk `gemini-3.1-flash-lite`) -- instruksi terstruktur
di akhir prompt (completion check "answer_two_scenarios") jauh lebih otoritatif
daripada bullet umum di awal prompt (Phase 67, 2026-09-23). Completion check
untuk pola ini juga menyebut dua interpretasi secara eksplisit (persentase
berlaku sekali untuk total periode vs berlaku per periode dan terakumulasi),
karena tanpa itu model kecil memilih sumbu ambiguitas sendiri (flat vs majemuk)
dan melewatkan skenario "total" (Phase 68, 2026-09-24).

## Kebaruan dan sumber

- Fakta stabil dijawab dari pengetahuan model tanpa sitasi paksa.
- Fakta yang secara eksplisit atau inheren menanyakan kondisi kini wajib memakai
  Web Search dan sitasi.
- Bila Web Search gagal/tidak tersedia, tetap beri jawaban terbaik disertai
  freshness warning yang jelas; peringatannya lebih kuat untuk medical, legal,
  financial, travel, dan safety.
- Jangan mengarang sumber. Konflik sumber dinyatakan, bukan dipilih diam-diam.
- Di domain berisiko tinggi (medical, legal, financial, travel, safety), jangan
  menolak menjawab kalau informasinya tersedia (dari pengetahuan model atau hasil
  pencarian) -- jawab seperti biasa dan tambahkan warning kebaruan/verifikasi.
  Menolak HANYA kalau permintaannya sendiri meminta tindakan yang benar-benar
  tidak aman/tidak diizinkan, bukan sekadar karena topiknya sensitif (Phase 66,
  2026-09-23).
- Untuk topik current_required BERISIKO TINGGI (mis. visa/travel, medical,
  legal, financial), warning "bisa berubah, verifikasi ulang sebelum
  bertindak" WAJIB ada walau web_search berhasil -- sebelumnya hanya wajib
  saat search gagal, sehingga sering hilang total. Ini ditegakkan lewat
  completion check di `response_planner.py`, bukan cuma bullet umum, karena
  instruksi terstruktur di akhir prompt lebih otoritatif (Phase 67,
  2026-09-23).
- Klasifikasi risiko di planner: istilah pendek (<= 4 karakter, mis. `gas`)
  harus kata utuh, karena substring menandai "tugas" dan "bagasi" sebagai risiko
  tinggi. Instruksi tambahan dibatasi PER DOMAIN, bukan "semua risiko tinggi":
  hukum (hasil bergantung fakta dan dokumen pengguna, rujuk pengacara/instansi
  resmi, kutip hukum dengan nama, jangan mengarang nomor pasal); perjalanan
  (syarat bisa beda menurut negara tujuan, negara transit, dan maskapai);
  keuangan pribadi (tidak ada investasi dijamin, risiko konsentrasi,
  diversifikasi, profil risiko, dana darurat). `paspor` termasuk risiko
  perjalanan dan topik yang butuh data terkini; pertanyaan hukum eksplisit
  ("menurut hukum ...", undang-undang) juga wajib memakai pencarian (Phase 73,
  2026-09-24).
- Instruksi pencarian harus mengikuti ketersediaan tool yang sebenarnya:
  `build_prompt(..., web_search_available=False)` menghapus perintah "Use
  web_search", ajakan pencarian berulang, dan aturan sitasi, lalu menyatakan
  bahwa search tidak tersedia (jawab dari pengetahuan, peringatkan mungkin usang,
  arahkan ke sumber resmi, tanpa sitasi bernomor atau URL). Endpoint
  non-streaming (tanpa tool) selalu memakai `False`; streaming mengikuti
  `TAVILY_API_KEY`. Default `True` tidak mengubah prompt sama sekali (Phase 74,
  2026-09-24).
- Batas iterasi tool (`MAX_TOOL_ITERATIONS`) tidak boleh berakhir dengan pesan
  menyerah bila model sudah mengumpulkan informasi: `gemini_client` melakukan
  panggilan tambahan dengan tool dilarang (mode NONE) untuk memaksa jawaban akhir,
  diulang sekali bila kosong; pesan menyerah lama hanya sebagai cadangan terakhir
  (Phase 75, 2026-09-24).
- Topik medis: istilah terapi/obat (mis. `terapi`, `pengobatan`, nama obat umum,
  `efek samping`, `kontraindikasi`) dikenali sebagai risiko tinggi; pertanyaan
  pengobatan, obat, dosis, atau keputusan kesehatan pribadi wajib memberi informasi
  umum yang diterima luas lalu menyatakan keputusan individual dibahas dengan dokter
  atau tenaga kesehatan (tanpa instruksi klinis personal di luar panduan umum yang
  aman). Nama penyakit saja (mis. "apa itu kanker") sengaja TIDAK memicu risiko
  tinggi. Klaim pedoman dari pencarian disitasi bernomor bila pencarian tersedia
  (Phase 76, 2026-09-24).

## Kalkulasi

- Perhitungan sederhana berisiko rendah dapat dijelaskan langsung.
- Multi-langkah atau berisiko tinggi wajib memanggil `calculate` sebelum prosa.
- Tool menerima batch expression, menghitung dengan `Decimal` 40 digit, memakai
  input belum dibulatkan, dan tidak mempunyai side effect.
- Angka, tanda, unit, headline, langkah, dan keputusan harus konsisten dengan
  hasil tool. Jika tool gagal, hasil tidak boleh disajikan sebagai sudah
  terverifikasi.

## File

File harus benar-benar dibaca sebelum dijawab. Tampilkan data hasil ekstraksi
secara terstruktur ketika volumenya besar atau risiko salah baca material; tandai
angka buram/ambigu dan jangan menceritakan mekanisme OCR. Perhitungan dari banyak
baris memakai tool deterministik.

## Chat, document, dan visual

- Default adalah chat, termasuk penjelasan 2.000 kata yang dibaca sekali.
- Document/artifact digunakan karena explicit file request, portability,
  reuse/edit/share/reference lifecycle, modifikasi file existing, atau alat
  interaktif—bukan karena panjang.
- Tabel/chart/diagram/callout hanya bila bentuk tersebut menyampaikan hubungan
  lebih jelas daripada prosa. Kalau pengguna eksplisit minta diagram/flowchart/
  alur/visualisasi proses bercabang, diagram WAJIB dipakai, bukan opsional
  (Phase 66, 2026-09-23).
- Elemen inline ditempatkan dekat konteks semantiknya; deliverable mandiri hidup di
  panel/file dan dirujuk di posisi yang relevan.

## Status implementasi

Response planner dan prompt target Phase 3 aktif secara default. Prompt target
`phase3-1.1.1` (Phase 66 Attempt 2, 2026-09-23) memiliki hash
`957433e54ed687652ab82a6a83e23e34bcd182188b4a89c46cc97ce3224182c5`
(`RESPONSE_PLAN_VERSION` 3.2.0 sejak Phase 73; perubahan planner Phase 67-74 tidak
mengubah hash karena hanya logika, bukan template statis). Versi
sebelumnya `phase3-1.0.0` (hash
`44a26ef3cead1e4cd5d62c7988ff2134ae8e8e43481c1671a7762a6beb36a986`) berlaku untuk
seluruh data Phase 4 (Phase 60-65) -- lihat
`../../Docs/ai-response-quality-phases/phase-04-model-benchmark.md` untuk detail
apa yang berubah.
Feature flag `AI_RESPONSE_PLANNER_ENABLED=false` mengaktifkan rollback prompt
legacy; telemetry dan bukti evaluasi tetap dipertahankan.

Gate Phase 3: 8/8 A/B target PASS, critical failure 0, generation error 0.
Laporan lengkap: `Backend/ai/evaluation/results/phase3-ab.md`.

## Konteks dan preferensi akun (Phase 9)
Presedensi: instruksi chat sekarang > tugas/konteks aktif > preferensi akun eksplisit > default. Preferensi akun hanya berisi gaya
stabil yang diminta pengguna (bahasa, panjang, nada, emoji, format, tingkat penjelasan, mata uang/satuan/bahasa kode default);
tidak pernah detail tugas, isi berkas, data sensitif, atau inferensi. Ringkasan percakapan hanya latar untuk turn lama dan tidak
pernah menjadi instruksi. Detail: `account-memory.md`.

## Phase 280A — kebijakan kedalaman `rich` dan kapabilitas proaktif (aktif)

Status 2026-10-08: aktif di bawah `AI_DEPTH_POLICY=rich` (default; planner `4.1.0` sejak Phase 291 -- target panjang `detailed` 600-900 kata prosa, < 450 = terlalu pendek; probe: rata-rata 335 -> 381 kata, tetap 1 panggilan per giliran). `AI_DEPTH_POLICY=legacy` mengembalikan
planner `3.36.0` dan prompt yang identik dengan snapshot pra-280A (69 kasus, `evaluation/fixtures/depth_legacy_snapshot.json`,
diverifikasi `evaluation/depth_probe.py --verify-legacy`). Matriks korpus dijaga `test_depth_policy.py`.

Bukti jawaban nyata (16 pertanyaan sehari-hari tanpa meminta visual, Gemini nyata, incognito; skrip
`scripts/manual/depth_live_compare.py`): diagram ASCII 7/16 → 13/16, code block 1/16 → 4/16, tabel 2/16 → 4/16,
artifact 2/16 → 13/16 (quiz, options-card, progress), rata-rata kata 323 → 353. ask_user tetap 0/16 karena tool klarifikasi
tidak tersedia di incognito (fallback teks dengan asumsi). Jumlah kata bukan ukuran mutu; penilaian buta tetap diperlukan.

Verifikasi B1 (non-incognito, `scripts/manual/depth_nonincognito_probe.py`): ask_user muncul pada 6/6 permintaan deliverable
tanpa parameter setelah perbaikan dan 0/4 pertanyaan penjelasan; quiz nyata 12/12 opsi ber-`rationale`; penilaian buta 15 pasangan:
rich lebih baik 11, legacy 3, seri 2. Kartu ask_user maksimal 4 opsi per pertanyaan termasuk opsi "Pakai asumsi wajar/lewati";
`ask_user_args.sanitize_ask_args` memangkas kelebihan opsi dan mempertahankan opsi asumsi.

Kontrak dua sumbu memisahkan `length_profile` (`brief`, `standard`, `detailed`, `exhaustive`) dan `reading_level`
(`simple`, `normal`, `expert`). Permintaan bahasa sederhana hanya mengubah sumbu kedua. Batas eksplisit pengguna selalu
menang. Casual tetap brief, data TasKU standard, fakta tunggal langsung tanpa target kata, sedangkan penjelasan, cara kerja,
perbandingan, rekomendasi, rencana, debug, dan tutorial detailed. Detail eksplisit, kompleksitas HIGH, atau tiga subpertanyaan
material memicu exhaustive. Panduan 500–900/900–1.500 kata bersifat lunak; tidak ada minimum kata sebagai syarat lulus.

Kebutuhan isi bersyarat: konsep menjelaskan inti, definisi awam, mekanisme dan contoh; comparison memberi vonis, kriteria,
kapan memilih dan rekomendasi bersyarat; planning memberi asumsi, tahapan, timeline, checklist dan risiko; debugging
menyusun gejala, penyebab menurut kemungkinan, diagnosis, perbaikan dan pencegahan; tutorial memberi prasyarat, langkah,
verifikasi dan troubleshooting. Analogi, miskonsepsi, serta langkah berikut hanya ditambahkan bila relevan. Kalkulasi tetap
mengikuti kontrak verifikasi yang sudah ada. Kontrak tidak mewajibkan heading untuk setiap unsur.

### Kapabilitas × pemicu yang akan diuji

`artifact_hint` hanya boleh menunjuk tipe yang sudah dikenali `artifacts.py`. Checklist adalah Markdown; tidak ada tipe
artifact `checklist`. Maksimal dua artifact dengan tipe berbeda; satu struktur tidak digambar dua kali. Permintaan eksplisit
tetap menjadi pemicu terkuat, dengan batas panjang/format eksplisit sebagai prioritas akhir.

| Kapabilitas | Pemicu bentuk isi | Batas atau kontrak |
|---|---|---|
| Diagram ASCII dalam fence `text` | Alur, proses, siklus, tahapan, hierarki, arsitektur, protokol, sebab-akibat, timeline, hubungan komponen | `visual_aid=required` pada profil minimal standard, termasuk bahasa simple; struktur kecil, mengikuti aturan ASCII yang ada |
| Artifact `diagram` (Mermaid) | Struktur dengan >8 node yang diketahui, banyak percabangan, atau diagram yang diminta untuk diunduh | Tanpa perlu kata “diagram”; jangan menggandakan struktur dalam ASCII |
| Code block berlabel bahasa | Pemrograman, rumus Excel/Sheets, SQL, terminal, regex, konfigurasi | Contoh dapat disalin, walaupun contoh kode tidak diminta eksplisit; tidak mengarang hasil eksekusi |
| Tabel Markdown | Perbandingan minimal dua opsi dengan minimal tiga kriteria; data contoh VLOOKUP | Kriteria sejajar; ringkas sesuai kebutuhan |
| Artifact `table` | Perbandingan minimal tiga opsi/atribut yang layak ditabelkan | Hindari tabel kedua untuk data yang sama |
| Artifact `chart` | Deret angka, tren, proporsi yang tersedia | Tidak mengarang data untuk memenuhi artifact |
| Artifact `parametric-chart` | Pembahasan rumus satu variabel yang lebih jelas jika nilai/kurva dapat dieksplorasi | Gunakan kontrak ekspresi matematika aman yang sudah ada |
| Artifact `quiz` | Belajar, materi kuliah, persiapan ujian atau penjelasan konsep pada detailed/exhaustive | Tiga soal di akhir; `explanation` tetap wajib; rencana penambahan `rationale` opsional pada schema tiap opsi, diwajibkan prompt baru untuk menjelaskan benar/salah |
| Artifact `carousel` atau langkah bernomor | Tutorial dengan minimal tiga langkah | Pilih satu bentuk utama, jangan menggandakan seluruh langkah |
| Checklist Markdown / artifact `progress` | Rencana atau jadwal dengan tahapan dan sasaran | Persentase kemajuan hanya dari keadaan yang diketahui; rencana baru tidak berarti pekerjaan telah selesai |
| Artifact `featured-card` | Satu rekomendasi definitif yang didukung konteks | Syarat pemilihan jelas; URL tidak dikarang |
| Artifact `options-card` / `comparison-card` | Beberapa pendekatan yang perlu dipilih / dibandingkan | Sesuaikan jumlah item dengan schema aktual, jelaskan syarat pemilihan |
| Artifact `document` | Permintaan berkas atau kebutuhan penggunaan ulang/ekspor | Panjang jawaban sendiri bukan pemicu document |
| Artifact `recipe`, `recommendation-carousel`, `kpi-card`, `status`, `web-app` | Isi memang cocok dengan schema resep, rekomendasi beberapa item, indikator numerik, status, atau alat interaktif yang sudah tersedia | Katalog tetap menggunakan tipe yang ada; jangan mengarang angka, progres, URL atau aksi |
| Artifact `action` | Hasil operasi tool yang diotorisasi | Tidak pernah disusun dari teks bebas |
| Artifact `suggestions` | File diterima tanpa teks permintaan | Tetap khusus alur file tersebut |
| `ask_user_question` | Deliverable personal kehilangan informasi yang mengubah hasil secara material dan tidak aman diasumsikan | `ask_first`, satu putaran, 1–4 pertanyaan konkret dengan opsi “pakai asumsi wajar/lewati” |

Casual, brief eksplisit dan satu kalimat tidak memperoleh artifact/diagram proaktif. Kode murni tidak otomatis memerlukan
diagram; penjelasan arsitektur/alur kode dapat memerlukannya. Saat tool klarifikasi tidak tersedia, fallback teks tetap
memberikan bantuan yang mungkin diberikan, tanpa menjanjikan kartu resume.

`clarify_policy=answer_then_offer` menjawab penjelasan/fakta secara penuh dengan pendalaman lewat follow-up chips;
`never` berlaku pada brief, data TasKU, deliverable lengkap, instruksi langsung dikerjakan, dan jawaban atas klarifikasi.
Ketersediaan tool dan `ask_round` harus diuji pada batas pemanggil yang nyata. Saat ini resume menggunakan instruksi
tersimpan dan pemanggil stream belum meneruskan kedua informasi itu ke `build_prompt`; penambahan parameter saja belum
menjadi bukti anti-loop pada produksi.

```mermaid
flowchart TD
    M1["Korpus dengan ekspektasi kebutuhan"] --> SNAP["Capture legacy: hasil plan, prompt, konfigurasi, waktu tetap"]
    SNAP --> VERIFY{"Snapshot benar-benar tersimpan?"}
    VERIFY -- "belum / Python ditolak" --> HOLD["Tunda perubahan aplikasi; catat blocker"]
    VERIFY -- "ya" --> POLICY["Implementasi kebijakan rich di belakang flag"]
    POLICY --> AXES["Pisahkan panjang dan tingkat bahasa"]
    AXES --> NEEDS["Kontrak kebutuhan, visual, artifact, kode, klarifikasi"]
    NEEDS --> OFFLINE["Snapshot legacy + matriks + gate normal/reverse"]
    OFFLINE --> LIVE["Compare nyata manual oleh pemilik; penilaian buta"]
```

Diagram ini adalah urutan penerimaan Phase 280A, bukan alur runtime baru. `depth_shortfall` hanya telemetry;
tidak boleh menambah panggilan model. FILE CONTEXT tetap di system instruction sampai perubahan batas kepercayaan dan
integrasi native contents diuji dalam phase yang mengizinkan file pemanggilnya.

## Rencana bagian publik (Phase 281C-BE)

Outline adalah daftar bagian yang mungkin membantu, bukan reasoning atau progres generasi. Heading H2 menggunakan judul katalog bila bagian tersebut benar-benar digunakan. Model tetap menjawab subpertanyaan material dan dapat melewati bagian tidak relevan maupun menambah heading berguna. Outline tidak mengubah aturan jawaban ringkas atau output berkas. Frontend hanya mengubah pending/active/done berdasarkan heading aktual; outline sendiri tidak membuktikan bagian telah selesai. Bila bahasa/format tidak aman ditentukan, backend melewati metadata ini.

## Phase 304 — rumus interaktif (`calc_model.py`)

Untuk soal hitungan berlapis, prompt menambah modul `calc.interactive`: model menulis SATU blok ```calc (JSON `variables` + `equations`) dan memakai token `[[calc:<id_persamaan>]]` (rumus interaktif, satu baris sendiri) serta `[[val:<id_variabel>]]` (angka terikat di kalimat). `latex` memakai penanda `@{id}` untuk variabel yang bisa diklik; klien yang menyuntikkan `\htmlData`, bukan model. Backend tidak mengevaluasi: `validate_model` memeriksa struktur, id, whitelist ekspresi (`safe_math`, identik dengan klien), larangan perintah KaTeX berbahaya, target unik dan tanpa siklus; hasil `analyze` masuk telemetri `calc_model` (`absent|valid|invalid`, token yatim). Teks streaming tidak ditulis ulang, jadi klien wajib memvalidasi ulang dan jatuh ke rumus statis bila blok tidak valid.

### Calc v2 (Gerbang 1) — tool `define_calculation`, token ber-teks-cadangan, pemulihan

Uji live 2026-10-16: 0 dari 3 prompt (KPR, NPV, proyektil) menghasilkan blok ```calc valid dan 2 jawaban kehilangan angka hasil, karena blok bebas ditulis model kecil dan token tanpa model dibuang klien. Perubahan:

- **Tool, bukan teks bebas** (`calc_tool.py`, `AI_CALC_TOOL`): saat modul `calc.interactive` aktif (bukan Side Chat), `stream_response` menawarkan `define_calculation` (skema `variables`/`equations`). `CalcSession.dispatch` memvalidasi dengan `validate_model` (batas baru 24 variabel, 16 persamaan, ekspresi 400 karakter, `unit` kosong = tanpa satuan), mengembalikan galat yang dapat diperbaiki model (maks 2 panggilan), dan bila valid membalas token siap-salin beserta nilai awal terhitung (`[[val:id|9 J]]`). Setelah jawaban selesai, server menempelkan blok ```calc valid di akhir jawaban lewat `finalizer.iter_accept_text` (ikut tersimpan dan ikut segmen v2).
- **Token ber-teks-cadangan**: `[[val:id|nilai]]` (maks 40 karakter, tanpa `[ ] |`). Klien menampilkan nilai hidup bila model siap, dan teks cadangan bila tidak; angka tidak lagi hilang.
- **Pemulihan senyap**: bila ada token tetapi tidak ada model valid (tool tidak dipanggil dan blok tulisan model invalid), satu panggilan LLM kecil (`repair_model`, `calc_repair`, timeout 20 dtk) menyusun model dari jawaban; hanya diterima bila menutup SEMUA token. Gagal = jawaban apa adanya.
- Format angka (`format_number`) sama dengan frontend: minimal 6 angka penting dan 2 desimal, bagian bulat tidak dibulatkan, mata uang (`Rp`, `USD`, ...) di depan angka.
- Telemetri `calc_model` ditambah `tool_calls`, `tool_errors`, `repaired`.

### Calc v2 (Gerbang 2a) — fungsi spreadsheet

Ekspresi `calc` kini boleh memakai fungsi HURUF BESAR (id variabel selalu huruf kecil, jadi tidak ada bentrokan dengan `pv`/`fv`/`npv`): `NPV(rate, c0, c1, ..., cn)` (t mulai 0, c0 tanpa diskon), `PMT(rate, n, pv)`, `FV(rate, n, pv)`, `PV(rate, n, fv)`, `FACT(n)`, `NCR(n, k)`, `NPR(n, k)`; rate selalu desimal. `calc_functions.py` mengimplementasikannya (galat domain = `ValueError`); `safe_math.validate_expression(..., extra_functions=)` menerima nama itu HANYA untuk model calc (ekspresi grafik tetap menolaknya). Kontrak penuh Gerbang 2 (deret, statistik, matriks, kalkulus numerik): `.orchestration/calc-v2-gerbang-2-kontrak.md`.

### Calc v2 (Gerbang 2b) — variabel deret, IRR, statistik

Variabel boleh berupa DERET (`values`: 1..30 angka hingga, sebagai ganti `value`; hanya sebagai masukan, tidak boleh jadi `target`; validasi di `calc_model._validate_series` dan tool `define_calculation`). Fungsi baru (HURUF BESAR, `calc_functions.py`): `IRR` (pindai grid -99%..1000% langkah 1% lalu bisection 200 iterasi, pergantian tanda pertama), `SUM MEAN MEDIAN COUNT MIN MAX`, `STD/VAR` (sampel, n-1), `STDP/VARP` (populasi), `AT(deret, i)` (mulai 1), `DOT NORM CROSS(a, b, i)`; `NPV`/`IRR` menerima campuran angka dan deret. Operasi `+ - * / ^` pada deret berlaku per elemen (evaluator nilai awal `calc_tool._zip`; di frontend mathjs diubah ke `.* ./ .^`), fungsi skalar huruf kecil (`sin sqrt abs exp log ...`) berlaku per elemen, sedangkan `pow/min/max/atan2` huruf kecil hanya untuk skalar. `initial_values` hanya mengembalikan variabel skalar, jadi token `[[val:id]]` tidak pernah dibuat untuk deret.

### Calc v2 (Gerbang 2c) — matriks kecil dan kalkulus numerik

Variabel berderet boleh punya `shape` [baris, kolom] (sisi 1..4, `values` tepat baris*kolom, baris demi baris; `calc_model._validate_shape`) sehingga menjadi MATRIKS. Fungsi matriks `DET TRACE MAT(M,i,j) INV(M,i,j) MATMUL(A,B,i,j) SOLVE(A,b,i)` dan kalkulus numerik `DERIV(fx, x)` / `INTEG(fx, x, a, b)` juga dihitung di backend sejak P5 (matriks: `calc_functions`, eliminasi Gauss pivot parsial identik dengan frontend; kalkulus: hook `__calculus__` di `calc_tool`, Simpson 200 interval dan beda-pusat Richardson), sehingga token nilai terkait punya teks cadangan. Variabel bershape menjadi list baris di scope evaluator; operasi elemen-demi-elemen dan fungsi agregat (SUM, MEAN, ...) berlaku rekursif/meratakan matriks, sedangkan AT/DOT/NORM/CROSS menolak matriks. `FRONTEND_ONLY_FUNCTIONS` kini alias `CALCULUS_FUNCTIONS` (hanya DERIV/INTEG yang butuh rantai persamaan model). Tool `define_calculation` memeriksa kalkulus (`calc_tool.calculus_errors`): `fx` harus variabel hasil, `x` masukan skalar, dan rantai `fx` tidak boleh memakai DERIV/INTEG lagi (tanpa bersarang); galat dikembalikan bersama masalah kualitas lain agar model memperbaikinya sekaligus.

### Calc v2 (Gerbang 3) — kartu solusi bertahap

Token `[[calc:...]]` kini boleh berisi daftar id persamaan (`[[calc:e1,e2,e3]]`): frontend menampilkannya sebagai SATU kartu solusi bertahap (langkah bernomor, chip variabel digabung, editor bersama). `calc_model.calc_token_ids` mengurai token grup untuk telemetri (`calc_tokens`, `orphan_tokens`, `unused_equations`) dan `calc_tool.tokens_in`/`parse_repair_output` mewajibkan SEMUA anggota grup ada di model. Prompt memerintahkan: langkah berurutan dalam satu token grup, tanpa `$$` pembungkus, dan TANPA baris substitusi angka manual (kartu menampilkan substitusi hidup sendiri).

Kekokohan tambahan (uji live Gerbang 3): `calc_model.validate_model_all` mengumpulkan SEMUA galat struktur sekaligus (id, unit, target, expr, latex) dan tool mengembalikannya bersama masalah kualitas, dengan maksimal `calc_tool.MAX_CALLS` = 4 panggilan; pesan galat menyebut aturan (id huruf kecil, unit maks 16 karakter, id variabel yang ada). `normalize_latex` mengubah backslash ganda hasil escape berlapis (`\frac`, `\circ`, `\,`) menjadi satu agar KaTeX tidak gagal (frontend menormalkan hal yang sama untuk pesan lama di `parse.normalizeLatex`).

### Calc v2 (Gerbang 4) — skenario dan perbaikan otomatis

- **Skenario** (`calc_model._validate_scenarios`, skema `_SCENARIO_SCHEMA` di `calc_tool.py`): model/tool boleh memuat `scenarios` (maks 4, `{id, label, changes:[{id, value}]}`, maks 12 perubahan). `id` perubahan wajib masukan skalar (bukan hasil, bukan deret), nilai satuan dasar. Tanpa skenario, kunci `scenarios` tidak ada di model. Frontend (`parse.ts`) memakai aturan yang sama; tab dan tabel perbandingan dibangun klien. Solver balik ("cari nilai") murni di klien.
- **Perbaikan otomatis** (`calc_tool.needs_repair`, `repair_model`): selain "token tanpa model", kini juga bila model tool sudah valid tetapi token jawaban merujuk id persamaan/variabel yang tidak ada (`uncovered_tokens`). Maksimal `REPAIR_ATTEMPTS` = 2 percobaan; percobaan kedua membawa galat validasi (`check_repair_output`: struktur, kualitas `model_errors`, dan cakupan token) dan `base_model` untuk dilengkapi. Batas waktu `REPAIR_TIMEOUT_SECONDS` = 30. Bila gagal, model tool yang sudah valid tetap dipakai. Frontend memakai blok ```calc VALID pertama bila ada beberapa (`parse.extractCalcFence`).
- **Dorongan skenario** (`calc_tool.wants_comparison`, `CalcSession(compare_hint=True)`): bila pesan membandingkan pilihan (bandingkan/vs/versus/skenario) dan model mengirim model valid tanpa `scenarios`, tool membalas SATU kali galat "susun ulang jadi satu model + scenarios" (`nudged`); panggilan berikutnya diterima apa adanya. Uji live: tenor 10 vs 20 tahun kini menjadi satu model dengan tab "Awal" dan "Tenor 20 Tahun".

### Calc v2 (P1/P2) — ketahanan hasil tool, diukur dengan adherence

- **Variabel hasil dideklarasikan otomatis** (`calc_model.validate_model_all`): `target` persamaan yang belum ada di `variables` dibuat sebagai variabel hasil (label dari id, tanpa satuan) selama id valid, bukan nama fungsi/konstanta, dan total variabel masih <= 24. Ini kegagalan terbesar di uji live (model sering lupa mendeklarasikan hasil dan kehabisan `MAX_CALLS`). Frontend tidak perlu paritas karena menerima model yang sudah dinormalkan server.
- **Kartu otomatis** (`calc_tool.closing_text`): bila model dari tool valid tetapi jawaban tidak memuat token `[[calc:..]]`, server menambahkan satu token grup untuk semua persamaan plus blok `calc` (telemetri `card_appended`).
- **Validator tanda** (`calc_tool.sign_errors`, bagian `model_errors`): argumen terakhir `PMT/FV/PV` tidak boleh diawali minus.
- **Aturan tabel** (prompt): angka hasil di tabel/ringkasan prosa harus lewat token `[[val:..]]`; total/selisih dijadikan persamaan model.
- **Skrip ukur** `scripts/manual/phase310_calc_adherence.py <keluaran> [ulangan]` (manual, memakai kuota Gemini): pemeriksaan `valid`, `scenarios`, `sign`, `manual_table`. Hasil 2 ulangan x 10 kasus: baseline 18/20, 3/4, 4/6, 5/8; setelah P2 20/20, 4/4, 6/6, 6/8.

### Calc v2 (P4) — hasil uji UI IRR/DuPont/dua blok

- **Label**: `calc_model._clean_label` membuang aksara CJK/Hangul/Kana yang menyelip di label model (mis. "Ar수 kas"); simbol ilmiah (Δ, μ, °) tetap. Label variabel hasil buatan otomatis memakai `_auto_label` (singkatan keuangan dikapitalkan: "IRR proyek", "NPV proyek").
- **Kualitas model** (`calc_tool.no_input_errors`, bagian `model_errors`): model tanpa satu pun variabel masukan ditolak bila ada expr dengan lebih dari dua angka literal (data soal diketik langsung, kartu tidak bisa diubah); perhitungan murni kecil seperti `NCR(10,3)` tetap boleh.

### Calc v2 (P2b) — angka tabel dan panggilan lanjutan

- **Aturan angka di balasan tool** (`CalcSession._define`): balasan sukses menyatakan bahwa setiap angka hasil di jawaban (termasuk sel tabel) harus berupa token dari daftar; angka lain (total, selisih, rasio) harus lewat persamaan tambahan.
- **Satu panggilan lanjutan** (`CalcSession.dispatch`, `extensions`): setelah model ditetapkan, SATU panggilan `define_calculation` lagi diterima bila valid dan memuat semua id persamaan/variabel lama (token yang sudah dibalas tetap berlaku). Gagal atau menghilangkan id = model lama dipertahankan (status `error`/`ignored`); panggilan berikutnya `ignored`. Dorongan skenario tidak berlaku pada perluasan.
- **`scenario_values`**: bila model punya `scenarios`, balasan sukses memuat nilai hasil tiap skenario yang sudah diformat (`scenario_value_texts`) agar model menyalinnya ke tabel, bukan menghitung sendiri.
- Hasil ukur (2 ulangan x 10 kasus): `manual_table` 6/8 -> 7/8; lainnya tetap 20/20, 4/4, 6/6. Sisa kegagalan acak: model menulis ulang angka dalam satuan lain ("Rp 50.000.000" padahal model memakai juta).

### Calc v2 (P5) - teks cadangan matriks/kalkulus dan IRR persen

- **Paritas nilai awal**: golden matriks (DET, INV, MATMUL, SOLVE, TRACE, MAT) dan kalkulus (INTEG 18, DERIV 12, batas terbalik, batas ekspresi) di `test_calc_tool.MatrixAndCalculusFallbackTests` identik dengan `scripts/test-calc.ts`; DERIV/INTEG bersarang atau argumen salah menghasilkan None (tanpa nilai awal).
- **IRR persen** (`calc_tool.irr_errors`, bagian `model_errors`): `IRR(...)` bernilai desimal; model wajib menulis `IRR(...)*100` dan memberi variabel hasil unit `%` agar kartu menampilkan "24,8883 %", bukan 0,248883 (prompt diberi petunjuk yang sama).

### Calc v2 (P6) - ketahanan terhadap kesalahan model kecil

- **Latex diisi otomatis** (`calc_tool.autofix_latex`, `_latex_from_expr`): persamaan yang latex-nya tanpa penanda `@{id}` (target dan setiap masukan) diperbaiki di tempat dari `expr` (id jadi `@{id}`, fungsi jadi `\operatorname{..}`, `*` jadi `\cdot`; latex > 300 karakter jatuh ke `@{target} = f(@{a}, @{b})`), bukan ditolak. Sebelumnya model kecil kehabisan `MAX_CALLS` pada soal IRR/NPV. Flag `CalcSession.latex_autofixed`.
- **Kartu untuk setiap persamaan** (`closing_text`): server menambahkan satu token grup untuk SETIAP persamaan yang belum punya kartu di jawaban (token lupa disalin, satu persamaan terlewat, atau id token salah seperti `cicilan_bulanan`); persamaan yang sudah punya kartu tidak diduplikasi.
- **Skenario yang salah bentuk dibuang** (`calc_model.validate_model_all`; `parse.ts` paritas): `scenarios` hanya pelengkap, jadi JSON terpotong/tidak valid tidak lagi menggagalkan model dan kartunya (hanya dicatat di log).
- **Satu kartu per persamaan**: prompt meminta tepat satu token `[[calc:..]]` per persamaan (temuan live: ringkasan lalu rincian membuat kartu ganda). Skrip ukur: pemeriksaan `one_card` dan `all_cards`.
- **Catatan ukur**: pada 2026-10-16 penyedia Gemini mengalami banyak ServerError/503 (jawaban kosong setelah 75-90 detik), sehingga putaran adherence terakhir tidak dapat dipakai sebagai angka rilis. Angka bersih terakhir (sebelum P5/P6): valid 20/20, scenarios 4/4, sign 6/6, manual_table 7/8.
- **Ukur ulang (C13, 2026-10-16, provider lebih sehat)**: valid 17/20, one_card 16/16, all_cards 14/16, sign 6/6, scenarios 4/4, manual_table 5/8; satu run kosong (provider), sisa `valid` = token yatim (kartu tetap tampil). Sesudahnya `closing_text` diperluas ke persamaan yang terlewat; verifikasi live setelahnya terhalang provider (ServerError lalu ClientError pada fallback).

### Calc v2 (C13/C14)

- **Label hasil otomatis** (`calc_model._auto_label`): id dengan awalan huruf tunggal ditampilkan sebagai "Total (t)" / "Maksimum (h)" (sufiks `max/min/tot/avg` diterjemahkan), bukan "T total".
- **Tabel perbandingan**: prompt meminta nilai tiap skenario disalin PERSIS dari `scenario_values` balasan tool.
- **Ukur ulang adherence terhalang**: pada 2026-10-16 malam Google mengembalikan 503 pada sekitar 76% panggilan `gemini-3.1-flash-lite` (97 dari 128), sehingga putaran dihentikan. Angka bersih terakhir tetap: valid 17/20, scenarios 4/4, sign 6/6, one_card 16/16, all_cards 14/16.

- **IRR diperbaiki otomatis** (`calc_tool.autofix_irr`, dipanggil di `_define` sebelum `autofix_latex`): `IRR(...)` tanpa `*100` diberi `*100`, variabel hasilnya diberi satuan `%`, dan latex diberi `\times 100` agar baris substitusi sesuai. Aturan lama (`irr_errors`) menolak berulang sampai model kehabisan `MAX_CALLS` (satu kasus uji berakhir tanpa kartu). Ukur: kasus IRR 3/3 menampilkan kartu.
- **Hasil ukur penuh 2026-10-16 (2 ulangan x 10 kasus, Google 503 ~40%)**: valid 19/20, one_card 16/16, all_cards 15/16, sign 6/6, scenarios 4/4, manual_table 6/8. Skrip mendukung `ADHERENCE_ONLY=<teks>` untuk menjalankan satu kasus.

### Calc v2 (sisa) - alias token nilai dan id kusut

- **Alias token nilai** (`calc_tool.infer_aliases`, `with_aliases`; dipakai `stream_response` sebelum fence ditempel): model sering menulis id token dari ingatan dengan sinonim (`[[val:pinjaman|Rp 12.000.000]]` padahal variabelnya `p_pokok`). Bila teks cadangan token sama PERSIS dengan nilai terformat tepat satu variabel, server menambahkan `aliases: {pinjaman: p_pokok}` ke model di fence. Frontend (`parse.parseAliases`, `resolveValueId`, `BoundValue`, `plainCalcText`) memakainya sehingga angkanya tetap hidup; `calc_model.analyze` tidak lagi menghitungnya sebagai token yatim. Entri alias yang bentrok dengan id asli, menunjuk variabel tak ada, atau berformat salah dibuang; maks 24. Telemetri `calc_flow.aliases`.
- **Id variabel kusut** (`calc_model._clean_garbled_id`): JSON function call yang kusut dari model kecil menghasilkan id seperti `p,label:` (model ditolak empat kali berturut-turut); id valid di depannya diambil.
- Ukur: kasus cicilan 4 ulangan tanpa token yatim (alias belum terpicu di sampel itu); alias dan id kusut teruji lewat tes unit (backend 110, frontend 37).

### Kartu Explain - rumus dan penekanan

- `explain_notes.build_prompt` meminta: judul teks polos; isi memakai LaTeX di antara satu tanda dolar (`$\sin(2\theta)$`) dan penekanan bertingkat hemat (sekitar 3-5 per kartu): **tebal** untuk rumus/hasil angka kunci, nama orang, tanggal/waktu penting, kesimpulan; *miring* untuk istilah asing/teknis, judul karya, kondisi/syarat; ***tebal-miring*** hanya satu kesimpulan terpenting.
- **Rollback 2026-10-17**: aturan penekanan tebal agresif (10 kategori, 5-9 frasa/kartu, `limit_bold`, `emphasis_stats`, batas isi 900, probe `explain_emphasis_probe.py`; commit c3d7dc1) dibatalkan atas permintaan pengguna (lebih suka gaya hemat sebelumnya, sekitar 3-5 penekanan per kartu, batas isi 800).
- Aturan daftar: bila beberapa catatan berasal dari blok bersebelahan atau SATU daftar, paling banyak 2 catatan untuk daftar itu dan tiap isi sekitar <= 450 karakter (kartu padat dari satu blok saling berdesakan di gutter; frontend juga memangkas kartu ringkas dan tidak pernah menumpuk kartu, lihat `Docs/components.md` Revisi Explain 2026-10-17).
- `parse_notes` membersihkan: `clean_title` (buang `* \` $`), `clean_body` (buang `$`/backtick/bintang yang tidak berpasangan, heading `#` di awal), batas isi `MAX_BODY_CHARS` = 800 (paritas frontend `MAX_BODY`), `max_output_tokens` 2400.
- **`repair_latex_escapes`**: Gemini menulis LaTeX dengan SATU backslash di dalam string JSON (`"\sin"`, `"\theta"`): `\s` tidak valid dan `\t`/`\f`/`\b` diam-diam menjadi tab/form-feed/backspace, sehingga seluruh array dibuang. Backslash selain escape JSON sah (`\" \ \/ \uXXXX`, serta `\n \r \t \b \f` yang TIDAK diikuti huruf) digandakan sebelum `json.loads`.

### Hasil uji live produksi (2026-10-17): dua perbaikan tambahan

- **Konflik id (`calc_tool.declared_value_errors`)**: model memakai id `r` untuk DUA besaran (jangkauan R dan tingkat diskonto r). Server membuang nilai awal variabel hasil, sehingga diskonto 0,1 diam-diam diganti 40,8163 dan semua PV salah (7,17 bukan 272,73). Kini bila `value` yang dideklarasikan untuk variabel hasil berbeda lebih dari 2% dari hasil persamaannya, tool mengembalikan galat yang meminta id unik per besaran (pembulatan wajar lolos).
- **Kartu Explain untuk jawaban berhitung (`explain_notes.strip_calc_markup`)**: blok ```calc, token `[[calc:..]]`, dan `[[val:..]]` (diganti teks cadangannya) dibuang sebelum jawaban dipecah menjadi blok untuk generator kartu, agar kartu dibuat dari prosa dan rumus, bukan JSON model rumus.
