# Currentness, Web Search, Sumber, dan Sitasi (Phase 7)

## Phase 294 — Deep Research provenance

Deep Research memakai `web_search.tavily_search` untuk discovery lalu **selalu** membaca URL terpilih melalui `research/page_reader.py`; snippet hasil pencarian saja tidak menjadi bukti claim. Hanya sumber `included` yang dibaca masuk indeks sitasi dan `web_sources`. `source_policy.annotate_results` memberi tier untuk ranking; `source_reconciliation.reconcile_research_sources` memakai currentness dan angka yang terlihat untuk mencatat konflik, bukan memilih pemenang.

Gate riset memperketat `citation_policy`: setiap `[n]` atau grup valid seperti `[2, 3, 6]` harus ada dalam sumber yang benar-benar dibaca, setiap nomor harus ada pada `source_numbers` claim checkpoint, dan tanggal masa depan ditolak. Marker grup malformed tidak dihitung sebagai sitasi sehingga tidak dapat melewati provenance. Angka pada URL (termasuk slug artikel) tidak dianggap klaim numerik, tetapi URL itu tetap diperiksa terhadap sumber yang benar-benar diambil. Ini tetap pemeriksaan deterministik terbatas, bukan pembuktian entailment semantik penuh.

Status: IMPLEMENTED LOKAL (belum di-push/deploy; belum ada uji live Tavily/Gemini).

R11: `research/stages.py` menambahkan pembatas deterministik hanya untuk directive domain-only eksplisit dalam `query` pengguna, misalnya `Gunakan hanya sumber resmi postgresql.org.` atau `Use only official sources from postgresql.org.`. Hostname murni maksimal tiga; query yang hanya menyebut domain tidak dibatasi. Directive dikenali tetapi malformed gagal-tertutup tanpa search/fetch. Daftar dikirim melalui `include_domains` existing, lalu hasil dan kandidat checkpoint tetap difilter lokal sebelum reservasi fetch dengan kecocokan hostname exact/subdomain berbatas titik. Metadata `domain` dari provider tidak menentukan izin. Sumber ditolak menyimpan `included=false` dan `source_domain_disallowed`, tidak dibaca dan tidak masuk claim/citation index. Setelah pembacaan, URL akhir di luar domain menghasilkan `source_domain_redirect_disallowed` tanpa excerpt/passage; validasi akhir ini tidak membatalkan IO redirect yang sudah dilakukan reader. Model/provider/budget tetap existing.

Jika ada sumber ditolak atau tidak ada kandidat yang diizinkan, laporan quality diberi status parsial tanpa panggilan provider tambahan khusus restriction; `quality.passed=false` bila ada alasan pembatas domain. Sumber dan bukti checkpoint lama juga disanitasi pada setiap tahap, tanpa refetch; laporan lama yang memakai bukti di luar domain diganti laporan parsial. Bentuk parser, checkpoint, dan batas redirect dijelaskan di [research.md](research.md). Regresi offline membuktikan perilaku tersebut; acceptance actual provider pascaperbaikan **BELUM DIUJI**. Query tanpa directive mempertahankan discovery sebelumnya.

```mermaid
flowchart LR
  U[Query riset pengguna] --> D{Directive domain-only dikenali}
  D -->|tidak| S[Search existing]
  D -->|valid| T[Search include_domains]
  D -->|malformed| E[Excluded atau alasan parsial tanpa search/fetch]
  S --> F[Filter kandidat jika ada pembatas]
  T --> F
  F -->|diizinkan| R[PageReader]
  F -->|ditolak| E
  R --> V{Domain URL akhir diizinkan}
  V -->|ya atau tanpa directive| P[Excerpt ke passage claim sitasi]
  V -->|tidak| E
```

## 🗺️ Diagram Alur Web Search dan Sitasi

Sumber: `currentness.py`, `tools_web_search.py`, `source_policy.py`, `citation_policy.py`, `quality_gate.py`.

```mermaid
flowchart TD
    Q["Pesan user"] --> CUR{"classify_currentness"}
    CUR -- "stable_or_unspecified" --> ANS["jawab tanpa web (kecuali model memanggil tool)"]
    CUR -- "current_required" --> WEB{"Web tersedia (TAVILY_API_KEY)?"}
    WEB -- "tidak" --> WARN["peringatan usang; risiko tinggi: dilarang menyebut nilai terkini sebagai fakta"]
    WEB -- "ya" --> SRCH["web_search (maks 2 panggilan model) + source_tier, date_hint, retrieved_at"]
    SRCH --> POL["source_assessment: meets_policy, stale, possible_conflict"]
    POL --> ANSW["Jawaban dengan sitasi [n]"]
    ANSW --> GATE["quality_gate: search_not_attempted, citation_invalid, citation_unsupported, disclosure single_source / stale / conflict"]
    GATE -- "hard gagal" --> REP["repair 1x (sumber pass pertama dibuang)"]
    GATE -- "risiko tinggi tetap gagal" --> BLK["diblokir"]
    GATE -- "lolos" --> SAVE["web_sources tersimpan (n, tier, date_hint, retrieved_at)"]
```

> **Aturan:** ubah alur currentness/pencarian/sitasi → ubah diagram ini dalam commit yang sama.

## 1. Currentness (`currentness.py`)
`classify_currentness(message)` -> `current_required` | `stable_or_unspecified`. Dipakai `response_planner._currentness`,
`response_profile` (kelas `current_web`), dan gate.
- Sinyal waktu eksplisit ("bulan ini", "terbaru", "sekarang") selalu menang.
- Topik yang inheren berubah: pemegang jabatan ("CEO Tokopedia", "Gubernur DKI"), harga/tarif/biaya yang ditanya nominalnya,
  kebijakan/aturan/visa, statistik, versi/LTS, jadwal/tenggat, berita, rekomendasi waktu/biaya ("kapan waktu terbaik beli tiket").
- Pertanyaan konsep/definisi tetap stabil ("apa itu CEO", "apa itu inflasi", "peran CEO dalam perusahaan",
  "jelaskan konsep kebijakan fiskal") sehingga tidak mencari web tanpa alasan.
Heuristik regex, bukan model semantik: pola baru ditambahkan di `currentness.py` bersama tesnya (`test_currentness.py`).

## 2. Pencarian otomatis dan kebijakan sumber (`source_policy.py`, `tools_web_search.py`)
`web_search` read-only dan tidak pernah meminta izin. `WebSearchSession` (per permintaan, maks 2 panggilan model + bantuan server)
kini menambah ke tiap hasil `source_tier` (official/credible/other), `date_hint` (tanggal terbaru yang TERLIHAT di judul/cuplikan,
bukan klaim tanggal terbit), `retrieved_at`, dan ke respons `source_assessment` (kumulatif antar-panggilan):

| Tingkat (`required`) | Kapan | Syarat `meets_policy` |
|---|---|---|
| `single_primary` | fakta langsung risiko rendah | 1 sumber resmi/kredibel |
| `primary_plus_credible` | memengaruhi keputusan waktu/biaya | resmi + 1 kredibel dari domain lain (atau 2 domain kredibel) |
| `primary_plus_independent` | risiko tinggi | resmi + 1 domain independen |

Tier resmi: domain pemerintah/organisasi resmi (`.go.id`, `.gov`, `.europa.eu`, who.int, ...) atau domain yang diminta model lewat
`domains`. Kredibel: media/riset/edu dalam allowlist. `stale`: tanggal terlihat terbaru > 400 hari. `possible_conflict`: dua domain
menyebut persentase yang tidak beririsan (heuristik; hanya saran ke model dan pemeriksaan soft). `instructions` di
`source_assessment` memberi tahu model bila kebijakan belum terpenuhi (nyatakan single-source, turunkan kepastian).

## 3. Prompt (`response_planner.py`, versi 3.15.0)
`current_required` + web tersedia: tambahan `_source_policy_instruction(level)` (utamakan primer, tanggal kejadian vs publikasi,
konflik tidak digabung diam-diam, sitasi dekat klaim). Web tidak tersedia + risiko tinggi: dilarang menyebut nilai/aturan/dosis/
harga/jadwal/status terkini sebagai fakta; arahkan verifikasi ke sumber resmi/profesional.

## 4. Validator sitasi (`citation_policy.py`) dan gate
Deterministik: nomor `[n]` atau grup valid `[2, 3, 6]` harus ada di hasil tool yang benar-benar dikembalikan, tanpa placeholder (`[n]`, `[sumber]`,
`example.com`), tanpa URL yang tidak ada di hasil. Marker grup malformed tidak dihitung sebagai sitasi. Angka pada URL tidak diikutkan ke pemeriksaan entailment angka agar slug seperti `...-2936` tidak menjadi klaim faktual palsu; validasi URL tetap berjalan terpisah. Phase 284 (AUD-010): URL di jawaban dianggap dikenal hanya bila origin-nya
(skema, host ter-normalisasi termasuk IDN, port) sama dengan sumber yang diambil dan path salah satunya prefiks SEGMEN dari yang lain;
userinfo (`user@host`) dan host mirip-mirip ditandai `fabricated_urls` (dulu memakai prefiks string). Entailment ringan berbasis angka: angka/tanggal pada kalimat bersitasi harus
tampak di judul/cuplikan/`page_extract` sumber yang dikutip (`citation_unsupported`) atau setidaknya di sumber lain
(`citation_misattributed`). Batasan: klaim tanpa angka hanya diperiksa keberadaan sumbernya, bukan makna.

Pemeriksaan gate (lihat `quality-gate.md`): `search_not_attempted` -> repair memanggil `web_search`; tanpa hasil -> wajib
peringatan usang; `single_source_disclosure`, `stale_disclosure`, `conflict_disclosure` sesuai `source_assessment`.
Risiko tinggi yang gagal -> jawaban diblokir (bukan disajikan sebagai kepastian). Saat repair, sumber pass pertama dibuang
(`__repair_start__`) agar nomor `[n]` jawaban final cocok dengan panel sumber.

## 5. Audit dan metadata tersimpan
`web_sources` yang disimpan bersama pesan kini memuat `n`, `source_tier`, `date_hint`, `retrieved_at` (tanpa artikel penuh; cuplikan
tetap 400 karakter). Telemetry `quality_gate.web` merekam nomor yang dikutip + tier/tanggal per sumber. Klaim <-> sumber <-> tanggal
dapat diaudit dari kedua tempat itu.

## 6. Frontend (repo terpisah)
Chip sitasi kini memakai `source.n` (fallback urutan) dan `aria-label`; panel sumber menampilkan nomor, tier, dan "tanggal terlihat".
Chip dan panel berupa tautan biasa (dapat difokus/keyboard). Belum ada uji otomatis frontend (repo tidak punya framework tes).

## Rollback
`AI_QUALITY_GATE_OFF_CLASSES=current_web,high_risk` mematikan pemeriksaan gate web (prompt tetap). Perilaku kembali ke "mode
pengetahuan model dengan warning eksplisit" bila web tidak tersedia; tidak ada mode diam-diam seolah data terbaru.
