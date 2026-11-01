# Audit UI/UX Works #2: temuan per fase kecil (2026-10-31)

Rencana: `C:\Users\user\.claude\plans\pasted-content-id-bb61-lanjutkan-fase-zippy-engelbart.md`. Basis: `main` 54ea008 (Works 1.9.7). Pratinjau: `.preview-data`, build dev.

**Tingkat:**
- P0 = crash, kehilangan data, atau aksi salah;
- P1 = menghambat;
- P2 = UX buruk;
- P3 = polish.

**Kolom:** ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru.

Perbaikan **tidak** menambal UI sekarang. Kolom terakhir menyatakan aturan, komponen, dan tes GUI baru yang mencegah masalahnya.

## CHECKPOINT
- Fase terakhir selesai: 0.1/0.2, I1–I10 (interaksi kartu + crash), W1–W7, M3/M6/M7, S1–S14, P1/P3/P5–P7, N3/N4/N5/N7, X3/X4/X6/X8 (sebagian)
- Tersisa (butuh Electron nyata atau stream aktif): P2/P4 berisi data, N1/N2, M1/M2/M4/M5/M8/M10, S Remote+Desktop, 720 px per pane, X7, X10. Dicatat di akhir berkas
- Rencana perbaikan DITULIS: `C:\Users\user\.claude\plans\rencana-perbaikan-audit-2026-10-31.md` (menunggu persetujuan pemilik)
- Batasan: pane browser tidak tampil, sehingga screenshot gagal. Bukti memakai computed style dan rect. Fullscreen Electron asli tidak bisa diemulasikan
- Seed: skrip `scratchpad/seed_askuser.py` mengisi 10 percakapan "AskUser · …" di `.preview-data` (satu pending per percakapan)

## Bukti awal (orientasi)
| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| I0.1 | P1 | Pertanyaan kartu (termasuk kode) dirender `text-base font-semibold whitespace-pre-line`: teks besar dan tebal, indentasi kode runtuh | `chat-ask-user-question.tsx:202`; foto pemilik 1 | F3 | 14b.10 | `QuestionCard`: judul `headline` satu baris, isi `callout` 400; blok kode wajib lewat `CodeBlock` (whitespace-pre). Tes: kode berindentasi dirender dalam `<pre>` |
| I0.2 | P1 | Pertanyaan non-plan `shrink-0` tanpa wadah gulir di dalam kartu ber-`max-h`, sehingga teks tembus keluar kartu | `:159,196-202`; foto 1 | F3 | 14b.10 | Satu wadah gulir untuk isi kartu; tombol aksi selalu terlihat (sticky footer). Tes: isi 200 baris tetap berada di dalam batas kartu |
| I0.3 | P2 | Teks persetujuan dari backend berbahasa Indonesia, dengan ringkasan dan detail/kode digabung dalam satu string | `services/agent/tools_local.py:715,735` | C3.3 | 14b.10 + backend | Payload terstruktur `{kind:"approval", summary, detail:{type:"code"\|"diff"\|"command"\|"path", language, text}}`; seluruh teks UI di klien (Inggris) |
| I0.4 | P2 | String "Persetujuan" menjadi kunci logika `APPROVAL_HEADERS` | `services/agent/run_status.py:23` | — | backend | Kunci = `kind` kode, bukan teks tampilan. Tes: mengganti teks header tidak mengubah status |

## Kelompok I: tools interaktif (diukur di pratinjau, dark 1280×800, build dev)
Persentase = tinggi kartu terhadap viewport 800 px. Batas kartu `max-h-[min(100vh-11rem,42rem)]` = 624 px.

| Varian | Tinggi kartu | Area opsi (tinggi/isi) | Opsi terjangkau |
|---|---|---|---|
| Teks bebas | 198 px (25%) | 42/42 | ya |
| Multi-langkah (langkah 1) | 280 px (35%) | 125/125 | ya |
| Persetujuan diff | 402 px (50%) | 224/224 | ya |
| Pilihan ganda | 442 px (55%) | 286/286 | ya |
| Persetujuan path panjang | 468 px (58%) | 224/224 | ya |
| Pilihan tunggal | 469 px (59%) | 313/313 | ya |
| Ranking | 508 px (64%) | 352/352 | ya |
| Plan panjang | 624 px (78%) | 130/212 | sebagian (gulir; "Other" di bawah lipatan) |
| Persetujuan shell panjang | 624 px (78%) | 160/224 | sebagian (gulir) |
| **Persetujuan kode (foto 1)** | 624 px (78%) | **0**/224 | **tidak: Setujui, Setujui sesi ini, Tolak, Other tidak terjangkau** |

| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| I6.1 | P1 | Pertanyaan persetujuan yang berisi kode dirender 16 px/600 `white-space: pre-line`, tanpa `<pre>`. Indentasi hilang dan teks tebal seperti judul | Computed style kartu foto 1: `16px/600`, `pre-line`, `hasPre: false` | F3 | 14b.10 | Isi kartu lewat `QuestionCard`: judul satu baris `headline`; detail kode lewat `CodeBlock` (mono, `pre`, gulir mendatar); pertanyaan biasa `body` 400 |
| I6.2 | **P0** | **Kartu persetujuan berisi kode tidak bisa disetujui.** Pertanyaan `shrink-0` menghabiskan seluruh tinggi kartu, sehingga area opsi `flex-1 overflow-y-auto` berukuran 0 px. Tombol Setujui, Setujui sesi ini, Tolak, dan Other terpotong. Hanya Skip dan Send yang terlihat, dan Skip dijawab backend sebagai tolak. Pengguna praktis hanya bisa menolak (pintasan angka 1–9 tetap ada, tetapi tidak ditunjukkan) | Rect tombol: bawah 732–900 px, kartu berakhir 725 px; `optionsH: 0` | F3, I0.2 | 14b.10 | Satu wadah gulir untuk seluruh isi; footer aksi (Setujui/Tolak) sticky dan **selalu terlihat**. Tes vitest: isi 500 baris, tombol keputusan tetap terjangkau (`getBoundingClientRect` di dalam kartu) |
| I6.3 | P1 | Kartu selalu menempati hingga 78% tinggi jendela. Bahkan pertanyaan 1 kalimat dengan 4 opsi memakai 55–64%. Bagian percakapan jadi tertutup | Tabel di atas | A5, F3 | 14b.10 | Kartu pertanyaan **di dalam alur** (dock di atas composer), tinggi maksimum 40% viewport, gulir internal. Tes: kartu ≤ 40% pada tinggi 600–1080 |
| I6.4 | P2 | Label opsi persetujuan ("Setujui", "Setujui sesi ini", "Tolak") dan deskripsinya berbahasa Indonesia, dan backend memakai **teks label** sebagai kunci keputusan | `tools_local.py:71-73,727-728,745-760` | I0.3, I0.4 | 14b.10 + backend | Opsi membawa `id` kode (`approve`, `approve_session`, `deny`); klien menerjemahkan label (Inggris); backend memeriksa `id`. Tes: label diubah, keputusan tetap benar |
| I6.5 | P2 | Header kartu `Persetujuan`/`Plan` dipotong 12 karakter di sanitizer, dan juga dipakai untuk menentukan jenis kartu (`header === "Plan"`) | `chat-sse.ts:572`; `run_status.py:23` | A16 | 14b.10 | Jenis kartu = field `kind`; header hanya tampilan |
| I5.1 | P2 | Kartu Plan: isi rencana digulir `max-h-[45vh]`, tetapi total kartu tetap 624 px dan opsi (4) hanya 130 px; tombol "Other" di bawah lipatan | Plan panjang: opsi 130/212 | A16 | 14b.10 | Kartu Plan: rencana di panel gulir sendiri, empat keputusan sebagai footer sticky (bukan daftar opsi) |
| I9.1 | P0 (belum tereproduksi) | **Crash #185 belum tereproduksi.** Kartu foto 1 dibuka (tidak pinned dan pinned); viewport diubah 1280→1920→720→1280 dan 1920→900→1700→640→1920: nol galat React, aplikasi tetap hidup | Konsol dan `__errs` kosong; `.ask-surface` ada | — | — | Sampai akar ditemukan, kontrak pencegahan tetap: tes resize/fullscreen untuk setiap varian kartu |
| I9.2 | info | Kandidat yang **dieliminasi** dari kode: efek mount ranking (`:332`) hanya jalan sekali dan `onChange` tidak memicu efek `[initial]` (`QuestionOptions` tidak memanggil `onChange` di efek); `useSyncExternalStore` (`chat-store`, `edit-notice`, `inline-link`) memakai snapshot stabil. Kandidat tersisa: kartu **live** (dari stream, bukan pemulihan checkpoint), `ResizeObserver` di `chat-code-block`/`overlay-scroll`/`chat-message-viewport` (hanya relevan saat ada blok kode), `visualViewport` di composer, dan fullscreen Electron asli yang tidak bisa diemulasikan di pane | `chat-ask-user-question.tsx:332,425`; `chat-store.ts:514` | — | — | — |

Catatan: I1–I4 (pilihan tunggal/ganda/ranking/multi-langkah) diukur ukurannya saja; perilaku interaksi (pintasan 1–9, validasi Kirim, pengumuman a11y, Back/Next) **belum** diuji dan tetap menjadi pekerjaan I1–I4/I10.

## Kelompok X (sebagian): sapuan statis lintas-permukaan @54ea008
Sapuan `grep` atas `apps/ui/src` dan `services/agent`. Belum diverifikasi visual; angka adalah hitungan kemunculan.

| ID | Tk | Temuan | Bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| X1.1 | P2 | 47 pesan `_error(...)` tool berbahasa Indonesia (mis. "Persetujuan tidak valid.", "File biner tidak dapat dibaca sebagai teks.", "content harus berupa teks."). Pesan router API sudah Inggris (0 temuan), jadi kebocoran terjadi lewat hasil tool yang akan tampil di baris aktivitas tool 14b.9 | `tools_local.py:392,443,555`; `tools_browser.py:174`; `tools_coding_agent.py:175` | C3.3 | 14b.9 + backend | Hasil tool membawa `code` kode; teks tampil dibuat klien (Inggris). Tes pemindai: tidak ada string Indonesia di jalur tampil |
| X1.2 | P2 | Teks persetujuan dan label opsi Indonesia dikirim ke UI sebagai konten (lihat I0.3, I6.4). Satu-satunya keluaran tampil berbahasa Indonesia yang terbukti di layar | `tools_local.py:71-73,715,735` | C3.3 | 14b.10 | Lihat I6.4 |
| X2.1 | P2 | `describeError` meneruskan `error.message` mentah untuk semua galat selain offline/unauthorized/unavailable | `components/kit.tsx:80-88` | B6 | 14b.12 | Peta `code` → pesan "apa yang terjadi + apa yang bisa dilakukan"; pesan server hanya di detail. Tes: setiap `code` API punya pesan |
| X2.2 | P3 | Hanya sebagian kecil halaman memakai `t()` (68 berkas memakai, 66 berkas non-`ui/` tidak). Keputusan 2026-10-20 menyatakan teks UI Inggris saja, jadi lapisan `i18n.tsx` (658 kunci `bot.*`) tidak lagi diperlukan | grep `t("` | B11 | 14b.6 | Satu aturan: string Inggris langsung di komponen; hapus `i18n` bertahap dengan tes pemindai yang menjaga string non-Inggris |
| X5.1 | P3 | Nilai warna mentah (hex/rgba) di 5 komponen: `chat-artifact-diagram`, `chat-artifact-webapp`, `chat-code-block`, `chat-office-preview`, `routes/chat.tsx` (21 kemunculan) | grep `#rrggbb\|rgba(` | D10 | 14b.6 | ESLint `no-restricted-syntax` untuk hex/rgb di komponen (pengecualian terdaftar: ikon berkas, tema diagram) |
| X5.2 | P3 | Nilai arbitrer masih ada: `z-[9999]`, `z-[90]`×2, `z-[60]`, `text-[0.8em]`, `text-[0.85em]`, `text-[0.7em]` | grep | D3 | 14b.6 | Skala z-index token (`content < sticky < sidebar-overlay < popover < dialog < toast`) dan skala ukuran relatif bertoken. Tes lint |
| F8.1 | P3 | 46 berkas di luar `components/ui` masih memakai `<button>` mentah | grep `<button` | F8 | 14b.6 | Lint `no-restricted-syntax` jadi error (sudah direncanakan 14.2-f; masih warn) |
| X1.3 | P2 | Satu `window.prompt` bawaan browser untuk ID salinan profil: tidak bertema, memblokir, dan di Electron tampil sebagai dialog OS | `components/settings/subagents-section.tsx:530` | D8 | 14b.14 | Dialog input bertoken (`PromptDialog`) dengan validasi ID. Lint melarang `window.prompt/alert/confirm` |

## Kelompok W: widget dan artifact (diukur di pratinjau, dark 1280 px)
Seed: 4 percakapan "Widget · …" (`scratchpad/seed_widgets.py`) dengan data ekstrem: tabel 14 kolom × 25 baris, nama 250 karakter, URL 190 karakter, nilai kosong dan melebihi batas.

**Yang TIDAK terbukti (koreksi audit 1):**
- Semua blok artifact seragam di layar: radius 10 px, tanpa shadow, latar `surface`, judul 14/600 (tabel, chart, KPI, progress, status, comparison, kuis, resep, opsi, featured, dokumen, kode). Klaim A2/F1 "radius campuran di blok chat" **TIDAK TERBUKTI** untuk artifact; yang terbukti hanya perbedaan di kartu pertanyaan (`rounded-xl` + `shadow-lg`, lihat I6).
- Tidak ada konten yang bocor keluar kolom 768 px di keempat percakapan (tabel, kode, dan teks panjang bergulir di dalam blok atau dibungkus). Halaman tidak punya gulir mendatar.
- Judul kuis `text-2xl` (F2) tidak ada: ukuran terbesar di kuis 14 px.
- Nol galat konsol.

| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| W1.1 | P3 | Berat huruf 700 dipakai di KPI (nilai 20 px/700, ×3), kuis (12 px/700 ×8, 14 px/700 ×2), dan H1 markdown (30 px/700). Skala tipografi hanya 400/600 | Computed style per elemen teks | A4 | 14b.6 | Tes `design-tokens`: tidak ada `font-weight` 500/700 di komponen; heading memakai token `title`/`headline` (600) |
| W1.2 | P2 | Isi tabel 12 px (399 elemen 12px/400) padahal teks jawaban 16 px dan token `body` 14 px. Sel panjang dibungkus hingga ±80 px per baris, sehingga tabel 25 baris memakai 2137 px | W1: blok tabel 2137 px | A1 | 14b.10 | Sel tabel `callout` 13 px minimum; tinggi blok dibatasi (≈60% viewport) dengan gulir internal dan header lengket |
| W1.3 | P3 | Chart pie dengan nilai 0, 0, 1 dan chart 18 kategori memakai tinggi tetap 340 px; keterbacaan 18 label belum diperiksa visual **(perlu verifikasi visual)** | W1 chart | — | 14b.10 | Chart: legenda terlipat bila > 8 seri/kategori; tes data ekstrem |
| W2.1 | P3 | Blok resep 24 bahan + 8 langkah menjadi 1525 px tanpa lipat; opsi 492 px | W2 | — | 14b.10 | Blok panjang: tampilan terlipat dengan "Show all" |
| W4.1 | P3 | Blok kode: bar judul memakai 11.2 px dan 12.8 px (nilai em, bukan token); tiga blok `PRE` bergulir mendatar di dalam blok (benar) | W4 | A1 | 14b.6 | Ukuran mengikuti token `caption`/`footnote` |
| W-info | – | W3 (media), W5 (web-app/plugin iframe), W7 (bingkai bersama) **belum diaudit**. Bingkai bersama sudah seragam (lihat atas) | — | F9 | — | — |

## Kelompok M: pesan dan composer (sebagian)
| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| M3.1 | P2 | Aksi pesan **selalu tampil** (opacity 1) pada setiap jawaban: Copy, Helpful, Not helpful, Read aloud, Regenerate, Continue in new conversation, Side question | 25 tombol terukur di satu jawaban | D2 | 14b.10 | Aksi muncul saat hover/fokus (jawaban terakhir selalu tampil); tanpa like/dislike (keputusan E3) |
| M3.2 | P3 | Tiga ukuran target tombol dalam satu layar: 32 px (aksi pesan pengguna, toggle sidebar), 36 px (aksi jawaban), 40 px (header, composer), dan scroll-to-bottom 44 px | Rect tombol | D2, H3 | 14b.6 | Satu ukuran kontrol ikon (32 px); tes: semua `IconButton` berukuran token |
| M3.3 | P2 | "Show hint" di kuis hanya 16 px tinggi (di bawah 24 px) dan `<button>` mentah | 76×16 | H3, F8 | 14b.6 | Target klik ≥ 24 px lewat `Button size="sm"` |
| M3.4 | P3 | Tombol kirim 40 px (keputusan D: 32 px `rounded-md`) | Rect | D | 14b.10 | Sesuai keputusan visual D |
| M-info | – | M1, M2, M4–M8, M10 **belum diaudit** (scroll-to-bottom, stop/retry, edit pesan, cabang, side chat, ekspor) | — | — | — | — |

## Kelompok S: Settings dengan MCP palsu (S6, S7)
Server palsu `google-workspace` dan `deepwiki` (100 tool masing-masing) disetujui lewat API pratinjau; pemilih menampilkan 113 tool.

| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| S7.1 | **P1** | 82 dari 113 nama tool menembus kolom grid dan menimpa kolom sebelah (maksimum 56 px) | `subagents-section.tsx:222-230`; rect | C3.1 | 14b.13/14b.14 | Nama tool satu baris `truncate` + tooltip; `ToolPickerRow` dengan tes nama 120 karakter |
| S7.2 | P1 | Checkbox meleset 9–20 px dari baris nama (label tiga baris diratakan `items-center`) | `kit.tsx:71-72`; `cbOff` 9/10/17/18/20 | C3.2 | 14b.6 | `Checkbox`: `items-start`, kotak sejajar baris pertama |
| S7.3 | P1 | 113 tool dalam satu daftar 3193 px, tanpa pencarian, tanpa grup per sumber, tanpa tinggi maksimum; 104 lencana "needs approval" dan 100 awalan server berulang | `hasSearch: false` | C3.4, D1 | 14b.13 | `ListToolbar` (cari + filter tingkat + grup terlipat per sumber + "3 of 113 selected"); nama tanpa awalan |
| S7.4 | P2 | Deskripsi tool bawaan berbahasa Indonesia tampil di UI ("Cari web dan gambar (Tavily).", "Hitung ekspresi aritmetika dengan tepat.") | pemilih tool; `subagents.py:91` untuk tool MCP | C3.3 | 14b.14 | Peta deskripsi Inggris di klien; backend hanya mengirim `id` |
| S6.1 | P1 | Kolom Variable dan Value tidak sejajar: input Value 36 px lebih tinggi dari Variable (764 vs 800), labelnya ikut naik | `access-section.tsx:195-212` | C2.1 | 14b.14 | `VariableRow` (grid; hint di baris terpisah); tes rect: input sejajar |
| S6.2 | P1 | Placeholder editor env selalu `SERVICE_TOKEN` untuk semua server walau `google-workspace` mendeklarasikan `GOOGLE_OAUTH_CLIENT_ID`/`_SECRET` | `placeholders` | C2.2 | 14b.14 | Baris per variabel terdeklarasi (nama tetap, status Set/Missing, aksi Set…/Replace…) |
| S6.3 | P2 | Satu kartu server MCP setinggi ±300–740 px; dua server sudah memenuhi layar. Lencana (Read & write, Approved, Connected, Ask every time, No value yet) berbobot sama | tinggi 738 px; 5 jenis lencana | C2.3, A8 | 14b.13/14b.14 | Daftar ringkas + detail di sheet; satu lencana status utama |
| S6.4 | P2 | Input jalur folder berupa teks dengan placeholder `D:\Projects\notes`, tanpa tombol Browse | `placeholders` | C0.1 | 14b.14 | `PathPicker` (dialog OS lewat IPC) |
| X2.3 | P2 | Galat validasi 422 (detail berupa array) tampil sebagai "Request failed (422)" tanpa menyebut kolom yang salah (mis. id server > 32 karakter) | `api.ts:139-160`; respons 422 uji | B6 | 14b.12 | `errorFrom` mengurai `detail[]` menjadi pesan per kolom; tes dengan respons 422 |
| S-info | – | S1–S5, S8–S15 **belum diaudit** per pane | — | — | — | — |

## Kelompok P: halaman
| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| P1.1 | P2 | Inbox: pembungkus gulir sekaligus `max-w-3xl mx-auto` (margin kiri 152 px, lebar 768 px), sehingga scrollbar berada di tengah halaman | `scrollers` | audit 1 fase D7 (Inbox) | 14b.5/14b.11 | Gulir di wadah penuh-lebar; kolom isi dipusatkan di dalamnya |
| P1.2 | P2 | Inbox memuat 10 item "Question in: AskUser · …" tetapi hanya 1 tombol di halaman; keputusan harus diambil dengan membuka percakapan **(perlu verifikasi tiap jenis item)** | `nBtn: 1` | E-info | 14b.11 | Inbox satu-satunya tempat keputusan: aksi langsung (Approve/Deny/Answer) di baris |
| P3.1 | P2 | Tasks memuat 6 tab dalam satu kontrol (Scheduled, Reminders, Workflows, Activity, Notifications, Audit log); Knowledge 4 tab | `tabs` | E2 | 14b.11 | Maksimal 5 segmen; log dipindah ke Developer mode |
| P-info | – | P2 (Memory), P4/P5 (isi Tasks), P6 (Files), P7 (Setup/pairing) **belum diaudit** | — | — | — | — |

## Kelompok S (lanjutan): sapuan 13 pane Settings, dark 1280 px
Sapuan otomatis per pane (`window.__sweep`): jumlah tombol primary, target < 24 px, input tanpa label, `<select>` mentah, teks Indonesia, JSON/ref mentah, gulir mendatar, galat konsol. **Batasan:** data pratinjau minim (tanpa kunci provider, tanpa job, tanpa memori), jadi keadaan berisi banyak data hanya terukur di Subagents, Access, dan Developer. Pane Remote dan Desktop hanya ada di Electron dan **tidak teraudit**. Pengukuran 720 px per pane **belum** dilakukan.

| Pane | Primary | Target < 24 px | Input tanpa label | Indonesia | Gulir mendatar | Catatan |
|---|---|---|---|---|---|---|
| Appearance | 0 | 0 | 0 | tidak | tidak | bersih |
| Models & keys | 1 (Add provider) | 0 | 0 | tidak | tidak | 4 `<select>` mentah, 8 elemen mono (data kosong) |
| Usage | 0 | 0 | 0 | tidak | tidak | bersih |
| Personal | 0 | 0 | 0 | tidak | tidak | bersih |
| Approvals & safety | 0 | 0 | 0 | tidak | tidak | 1 `<select>` mentah |
| Access | 1 | 0 | 0 | tidak | tidak | lihat S6.1–S6.4 |
| Subagents | 1 | 0 | 0 | ya (deskripsi tool) | tidak | lihat S7.1–S7.4 |
| Browser & vault | 1 (Save to vault) | 0 | 0 | tidak | tidak | tinggi 1193 px |
| Plugins & skills | 1 (Review plugin) | 0 | 0 | tidak | tidak | 1 `<select>` mentah |
| External agents | 0 | 0 | 0 | tidak | tidak | bersih |
| Developer | 0 | 0 | 0 | tidak | tidak | **8349 px**, lihat S12.1 |
| Data | 1 (Back up now) | 0 | 0 | tidak | tidak | tinggi 1583 px |
| Diagnostics | 0 | 0 | 0 | tidak | tidak | bersih |

Hasil pembanding: kekhawatiran audit 1 soal target < 24 px dan input tanpa label **tidak terbukti** di pane Settings pada data ini (0 temuan). Aturan satu primary per tampilan terjaga di semua pane (maksimal 1).

| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| S12.1 | P2 | Developer › Tools menampilkan 109 baris × 61 px (halaman 8349 px), setiap baris dengan 3–4 lencana (Built-in, read, Available, write · asks first). Hanya filter `<select>`/checkbox, tanpa kotak cari | pane Developer; 113 tool | C4.4, D1 | 14b.11/14b.13 | `ListToolbar` + grup terlipat per sumber; satu daftar tool dipakai di Developer dan pemilih Subagents (`ToolList`) |
| S12.2 | P2 | **Dua sumber deskripsi untuk tool yang sama:** `web_search` = "Search the web and images." di Developer, tetapi "Cari web dan gambar (Tavily)." di pemilih Subagents | Dua layar | C3.3, C4.4 | 14b.11 + backend | Satu peta deskripsi Inggris; backend tidak mengirim deskripsi tampil |
| S12.3 | P3 | Placeholder input folder "Its folder on this computer" untuk impor agent lain tanpa pemilih folder | `inputs` Developer | C0.1 | 14b.14 | `PathPicker` |
| S2.1 | P3 | 4 + 1 + 1 `<select>` bawaan di Models & keys, Approvals, dan Plugins; gaya berbeda dari kontrol lain | sapuan | C4.3 | 14b.6 | `Select` bertoken (satu komponen) |

## Kelompok P (lanjutan): Knowledge dan Tasks per tab
| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| P3.2 | **P1** | Knowledge › Catalog: **143 item**, tiap item 121–217 px (rata-rata 162 px), halaman 23.791 px. Tanpa kotak cari dan tanpa filter selain segmen Recommended/Queued/Installed. Tiap item membawa 5–6 lencana (jenis, Tier, lisensi, "Works on Windows", "Not installed", "Needs extra programs") dan URL repo mentah + SHA ("skills/weather @ 745279f") | 155 tombol, `nItems: 143` | D2 | 14b.11/14b.13 | `ListToolbar` (cari + filter jenis/status/kategori + "12 of 143"); baris ringkas satu baris; URL/SHA hanya di detail |
| P5.1 | P2 | **Teks persetujuan Indonesia muncul di Tasks › Activity dan Audit log** ("Izinkan agent melakukan ini? Ubah 1 file …", kata "jalankan", "hapus", "dari"). Teks kartu dipakai apa adanya sebagai judul item | `Waiting for you \| … \| Izinkan agent melakukan ini?` | X1 | 14b.11 + backend | Item Activity dibuat dari `kind` + `summary` terstruktur (lihat I0.3), diterjemahkan klien |
| P5.2 | P3 | Activity memuat pertanyaan persetujuan yang berisi kode lengkap sebagai teks item (blok Python, `no network · 512m memory…`) | Item "Run Python code…" | I6.1 | 14b.11 | Ringkasan satu baris; detail kode di dialog |
| P4.1 | P3 | Tasks › Workflows: 3 input, tanpa tombol primary, halaman 886 px; editor langkah belum dibuka (JSON mentah per audit 1 B4) **(perlu verifikasi dengan workflow seed)** | sapuan | B4 | 14b.11 | Editor langkah berbentuk daftar terstruktur |
| P-ok | – | Knowledge › Memory (kotak "Search memories" ada), Skills, Search; Tasks › Scheduled, Reminders, Notifications: tanpa target < 24 px dan tanpa input tanpa label. Data pratinjau kosong, jadi daftar berisi banyak data tidak teruji | sapuan | D6 (dicoret) | — | — |
| P6/P7 | – | Panel Files, pratinjau berkas, Setup wizard (`#/setup`, `#/pair`) **belum diaudit** | — | — | — | — |

## Kelompok N: navigasi dan shell
| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| N4.1 | P2 | Rute tak dikenal (`#/tidak-ada`) hanya menampilkan teks polos "Not Found" di dalam shell, tanpa penjelasan, tombol kembali, atau halaman bergaya Works | `#/tidak-ada` | D8 | 14b.12 | `NotFoundPage` (ikon + satu kalimat + tombol "Go to Chat"); `errorComponent` per route. Tes: rute tak dikenal tidak pernah menampilkan teks polos |
| N4.2 | P3 | Parameter tak valid disaring diam-diam: `?section=nonexistent` dan `?tab=zzz` menampilkan tab pertama tanpa memberi tahu; `?section=keys` (alias lama) tetap diarahkan | pengujian 6 hash | B-C7 | 14b.4 | Hapus alias lama setelah 14b.4 (sudah diputuskan) |
| N4.3 | P3 | Percakapan yang tidak ada (`?c=0000…`) menampilkan toast "Could not load the conversation…" tetapi URL tetap menunjuk id itu dan toast bertahan saat pindah ke Knowledge | `#/chat?c=0000…` | D9 | 14b.12 | Pindah ke landing dan bersihkan parameter; toast hanya untuk aksi |
| N3.1 | P3 | Registri shortcut belum dipusatkan: `useShortcut` dipanggil di komponen (`chat.tsx:578-584`, `__root.tsx:31`, `chat-composer.tsx:184`). Tidak ada `Ctrl+N`/`Ctrl+1…4`/`Ctrl+,` yang tercatat di §5 ditemukan sebagai `useShortcut` di UI **(perlu verifikasi: mungkin dipasang di menu Electron)** | grep `useShortcut` | B6 | 14b.2 | Satu registri dan tes yang membandingkan tabel §5 dengan registri |
| N5.1 | P3 | Krom Electron: `titleBarStyle: "hidden"` dengan `titleBarOverlay`, dan padding toolbar memakai `env(titlebar-area-x/width)` (`styles.css:363`). Pada layar penuh Windows, overlay hilang dan nilai `env()` berubah, sehingga tata letak toolbar bergeser. Perilaku di fullscreen asli **tidak bisa diuji di pane** | `styles.css:363`; `desktop/src/theme.mjs:29-37` | — | 14b.2 | Tes manual Electron wajib fullscreen/restore; toolbar tidak bergantung pada `env()` tanpa nilai cadangan |
| N6.1 | P3 | Posisi dan ukuran jendela tersimpan (`desktop-state.json`) dan ukuran minimum diterapkan (`minWidth/minHeight`); **fullscreen tidak disimpan** (hanya ukuran normal dan status maximize) | `main.mjs:104-125` | — | — | Tidak ada tindakan; dicatat sebagai perilaku benar |
| N-info | – | N1 (rail), N2 (sidebar riwayat: pin, rename, hapus, menu ⋯), N3 (bentrok shortcut), N7 (Ctrl+K) **belum diuji interaktif** | — | — | — | — |

## Pembaruan I9 (crash #185)
Kandidat tambahan **dieliminasi** dari kode: (c) `visualViewport` di composer (`chat-composer.tsx:105-118`) memakai `setKeyboardInset` yang bernilai 0 di atas 768 px; `setState` dengan nilai sama tidak memicu render ulang. Efek ukur di `chat-code-block` (`:796-805`, `:1160-1186`) konvergen karena ukuran font hanya bergantung pada lebar wrapper. **Kandidat tersisa:** `onOverflow` di `chat-code-block.tsx:800` mengubah state induk yang dapat mengubah lebar `pre` sehingga `scrollWidth > clientWidth` berbalik tiap pengukuran. Hanya bisa dibuktikan dengan kartu persetujuan live bersama blok kode yang melewati lebar kolom. **I9 tetap belum tereproduksi.**

## I9 SELESAI: crash #185 tereproduksi (2026-10-31)
**Koreksi besar:** crash **bukan** disebabkan kartu `ask_user`. Penyebabnya gutter catatan Explain (`ChatExplainGutter`), dan kartu foto 1 hanya kebetulan ada di percakapan yang sama. Dugaan awal (I0.5, I9.2) tentang kartu dan efek di dalamnya **dibantah**.

**Reproduksi** (build dev, `.preview-data`, dark; seed `scratchpad/seed_i9.py`: percakapan dengan jawaban berkode, 4 catatan Explain di tabel `message_explain_notes`, dan kartu persetujuan berisi kode):

| Lebar viewport (CSS px) | Hasil |
|---|---|
| 1400 | normal (gutter nonaktif: di bawah ambang wide 1488) |
| 1536 | **CRASH** saat halaman dimuat |
| 1600 | **CRASH** saat halaman dimuat (dengan dan tanpa kartu persetujuan) |
| 1700 | **CRASH** |
| 1760 | normal |
| 1920 | normal |

Galat: "Maximum update depth exceeded" di `<ChatExplainGutter>` (`chat-explain-gutter.tsx`, efek yang memanggil `setState`), ditangkap `CatchBoundary` sebagai layar "Something went wrong!". Tanpa kartu persetujuan dan tanpa menggulir, crash tetap terjadi.

**Syarat crash:** (1) percakapan memuat catatan Explain, (2) lebar viewport antara ambang wide `1280 + 208 = 1488` px dan ±1712 px dengan sidebar terbuka, (3) gutter aktif. Pada lebar lebih sempit gutter mati; pada lebar lebih besar kartu sudah muat tanpa menggeser kolom.

**Mekanisme (inferensi dari kode, nilai antara belum diinstrumentasi):**
- `recompute()` menghitung `requiredShift(..., columnRect.left + shift, columnRect.right + shift)` (`chat-explain-gutter.tsx`), lalu memanggil `onShiftChange`.
- `columnRect` dibaca lewat `getBoundingClientRect()` pada kolom yang digeser `transform: translateX(-shift)` dengan `transition-transform` (`chat.tsx:644-648`). Saat transisi baru mulai, rect masih belum bergeser, sehingga `+ shift` menghitung ganda.
- Dokumentasi fungsi menyatakan hasil "dihitung dari posisi ALAMI sehingga stabil", tetapi implementasi memakai rect yang terkena transform.
- Pada band lebar tadi, `wanted = 368 − (overlayRight − naturalRight) = K > 0`. Karena natural terhitung ganda, `shift ← shift + K` pada setiap `recompute`. `recompute` berubah identitas saat `shift` berubah, sehingga efek (`[contentRef, recompute, scrollRef]`) berjalan lagi dan memanggil `recompute` lagi secara sinkron. Hasilnya loop tak berujung sampai React membatasi di kedalaman 50.
- Di luar band, `K ≤ 0` sehingga `wanted = 0` dan stabil.

**Dampak produksi:**
- Fitur Explain **nyala secara bawaan** (`explain_notes.py:40`) dan menghasilkan catatan otomatis untuk jawaban panjang yang tersimpan. Percakapan yang sudah punya catatan akan membuat seluruh aplikasi crash **setiap kali dibuka** di lebar CSS 1488–±1712 px.
- Layar penuh Full HD dengan skala Windows 125% (≈1536 px CSS) berada di band ini. Itu sesuai foto 2 pemilik (1912 px layar).
- Pemulihan sementara: ubah lebar jendela keluar dari band, atau lipat sidebar (band bergeser).

| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| I9.1 | **P0** | Crash seluruh aplikasi (error boundary) saat membuka percakapan ber-Explain di lebar 1488–±1712 px | Tabel lebar; konsol: "The above error occurred in the <ChatExplainGutter> component" | C8 audit 1 (gutter Explain tetap), D7 | 14b.5/14b.10 | Gutter Explain **digantikan popover pada teks terpilih** (keputusan C8). Selama gutter ada: posisi alami dibaca dari layout (`offsetLeft/offsetWidth`, bukan rect bertransform), shift fungsi murni dari lebar kontainer, dan tes yang menyapu 600–2400 px dengan catatan Explain |
| I9.2 | P1 | Satu error di satu komponen dekoratif meruntuhkan seluruh aplikasi: tidak ada `errorComponent` per route atau per fitur, dan peringatan TanStack "no errorComponent" muncul di konsol | Konsol: "The following error wasn't caught by any route" | D8 | 14b.12 | `ErrorBoundary` per fitur dekoratif (gutter, diagram, artifact) yang jatuh ke "tanpa fitur" dan tidak merusak thread; `errorComponent` di root route. Tes: komponen yang melempar tidak menjatuhkan halaman |
| I9.3 | P2 | Aturan untuk desain baru: tidak ada efek tanpa dependensi yang memanggil `setState` dengan nilai yang bergantung pada state itu sendiri (umpan balik layout). Efek `useLayoutEffect` tanpa dependensi di gutter (`setHeights`) dan `recompute`↔`shift` adalah contoh | `chat-explain-gutter.tsx` | — | 14b.6 | ESLint `react-hooks/exhaustive-deps` + tes "stres lebar": render setiap layar penting di 720–2400 px (langkah 40 px) dengan data ekstrem dan pastikan tidak ada galat konsol |
| I9.4 | info | Koreksi untuk I6/I7: kartu persetujuan berisi kode (I6.2: tombol Setujui/Tolak 0 px) **tetap P0 tersendiri**, tetapi bukan penyebab crash. I9.2 lama (kandidat yang dieliminasi) diganti oleh hasil di atas | — | — | — | — |

## Keputusan pemilik soal crash I9 (2026-10-31)
**Tunggu 14b. Tidak ada hotfix.** Crash #185 diperbaiki lewat desain baru (rilis 1.10.0), bukan patch 1.9.x.
- Konsekuensi yang diterima: sampai 1.10.0, Works 1.9.x crash saat membuka percakapan ber-catatan Explain di lebar CSS 1488–±1712 px (mis. Full HD dengan skala Windows 125%).
- Cara menghindari: ubah lebar jendela keluar dari band itu, atau lipat sidebar (band bergeser).
- Kontrak desain 14b yang menutupnya: I9.1 (gutter Explain diganti popover pada teks terpilih), I9.2 (`ErrorBoundary` per fitur dan `errorComponent` root), I9.3 (aturan efek tanpa umpan balik layout dan tes stres lebar 600–2400 px).
- Patch 1.9.9 backend (G1/G3) tidak terpengaruh dan tetap menunggu rencana Fase 21.

## Putaran lanjutan (2026-10-31): interaksi kartu, W3/W5, M, N, P, X
Semua pengukuran di pratinjau dark 1280×800 (di luar band crash I9). Data seed: `seed_w35.py`, `seed_long.py`, `readd_pending.py`.

### I1–I4, I6–I8, I10: interaksi kartu
| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| I1.1 | P2 | Saat kartu pertanyaan muncul, fokus tetap di `BODY` (bukan di kartu). Pintasan angka 1–9 dan Enter hanya bekerja bila fokus sudah berada di dalam kartu, dan tidak ada petunjuk pintasan di UI | `activeElement` = BODY setelah kartu tampil; handler `onKeyDown` ada di div kartu; tidak ada teks "press 1…" | F3 | 14b.10 | Kartu memindahkan fokus ke opsi pertama saat muncul (tanpa mencuri fokus dari composer yang sedang diketik), dan menampilkan petunjuk "Press 1–4 to choose" |
| I1.2 | P3 | Empat `radio` dalam satu `radiogroup` semuanya `tabIndex=0` (empat perhentian Tab, bukan satu) **(navigasi panah belum diuji)** | `optionTabIndex: [0,0,0,0]` | — | 14b.10 | Roving tabindex untuk radiogroup; tes keyboard Tab/Panah |
| I4.1 | – | **Tidak ada masalah:** multi-langkah berfungsi. "Question n of m", Next nonaktif sampai ada pilihan, Enter memajukan langkah, Back mempertahankan pilihan sebelumnya | `s1 → s2 → afterBack` | — | — | Pertahankan sebagai perilaku acuan |
| I3.1 | – | **Tidak ada masalah:** ranking punya tombol Move up/Move down berlabel (57×32 dan 76×32 px), region `aria-live`, dan Send aktif secara bawaan (urutan awal sah). Drag-and-drop tidak ada (relevan untuk permintaan #1 hanya di urutan model, C1.1) | rank | C1.1 | 14b.14 | Satu pola reorder bersama (drag + keyboard) dipakai ranking dan urutan model |
| I6.6 | P2 | Pada kartu persetujuan, tombol **Skip** dan **Skip question** (×) menjawab kosong, dan backend menganggap jawaban selain "Setujui" sebagai **tolak** (`approval_choice` → `deny`). Pengguna mengira "melewati", padahal menolak | `tools_local.py:758-768`; label tombol | I6.4 | 14b.10 | Kartu persetujuan hanya punya Approve / Deny (dan Approve for session); tanpa Skip |
| I7.1 | **P1** | **Segmen Manual / Plan / Auto di atas composer tidak bisa diklik:** 0 dari 5 titik uji per segmen mengenai tombol; elemen teratas adalah `div.composer-input`. Terukur pada landing, percakapan biasa, dan percakapan dengan kartu. Composer `position:absolute; bottom:0; z-index:20` (402–800 px) menutupi bar mode yang berada di alur (754–792 px). Di foto 1 pemilik tampak sebagai teks "Manual Plan Auto" yang tertindih composer | `elementFromPoint` ×5 titik ×3 segmen ×3 keadaan | D4 (audit 1: tumpukan bar atas composer), B9 | 14b.10 | Satu wadah dock bawah (bar mode + goal + todo + composer dalam satu kolom flex, bukan komposer absolut di atas elemen alur). Tes: setiap kontrol di dock dapat diklik pada tinggi 500–1080 px |
| I7.2 | P3 | Tombol "jump to latest" 44 px berada 2 px di bawah kartu terbuka (kartu 231–658, tombol 660–704) pada 800 px; jarak aman tidak dijamin (kartu setinggi 42 rem akan menempel) | rect | D4 | 14b.10 | Tombol gulir menjadi bagian dock (di atas kartu), bukan `absolute bottom-24` |
| I7.3 | P3 | Gerbang composer "Answer the question above or pin it first" ada sebagai placeholder, tetapi kartu **tidak** otomatis menggulir ke tampilan dan jawaban sebelumnya dapat tertutup kartu setinggi 427–672 px | placeholder; rect kartu | I6.3 | 14b.10 | Lihat I6.3 |
| I10.1 | – | Semantik dasar benar: `role="group"` berlabel (`aria-labelledby` = pertanyaan), `radiogroup`/`radio`, `aria-live` di ranking. Pemeriksaan fokus terlihat **tidak valid** lewat skrip (tidak memicu `:focus-visible`), jadi tidak dicatat | — | — | — | — |

### W3, W5, W7: media, web-app, bingkai
| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| W3.1 | P3 | Gambar tampil sebagai ubin tetap 384×241 `object-cover`: banner 1600×400 dan poster 400×1600 terpotong; tidak ada rasio asli tanpa membuka lightbox | rect `Open … in …` 384×241 | — | 14b.10 | Ubin menjaga rasio (maks tinggi 320 px) atau menampilkan penanda "dipotong" |
| W3.2 | – | **Tidak bisa dinilai:** muat gambar (`loading="lazy"`) dan galat gambar rusak, karena pane browser tersembunyi tidak memicu IntersectionObserver. Audio tanpa sumber menampilkan "The audio could not be loaded" (keadaan galat ada) | `currentSrc` kosong | — | — | Verifikasi di Electron nyata |
| W5.1 | P2 | Web-app/plugin inline di-mount hanya saat terlihat (IntersectionObserver). Sebelum itu placeholder "Interactive app"; **tidak ada status galat** bila iframe gagal: spinner tetap tampil jika `onLoad` tidak pernah terjadi, dan galat skrip di dalam iframe tidak muncul | `chat-artifact-webapp.tsx:431-454` (kode) | F9 | 14b.10 | `WebAppFrame`: batas waktu muat → status galat dengan "Retry" dan "Open in panel" |
| W5.2 | P3 | Kontrol "Enable message suggestions" berupa tombol teks abu `text-xs` di bawah setiap web-app. Maknanya (mengizinkan app mengisi composer) tidak dijelaskan, padahal itu izin | `:395-405` | F9 | 14b.10 | Izin ditampilkan sebagai satu baris jelas "This app can suggest messages · Allow" di bingkai |
| W5.3 | P3 | Radius tidak konsisten: iframe inline `rounded-lg` tanpa border, versi panel `rounded-xl` + border | `:412-416,427-445` | A2, F9 | 14b.6/14b.10 | `ChatBlock` untuk semua web-app (satu radius, satu border) |
| W5.4 | P2 | **Tidak ada identitas asal:** data artifact hanya `{title, content}`; bingkai tidak menunjukkan plugin/skill pembuatnya | `WebAppArtifactData` | F9 | 14b.10 | Artifact membawa `source` (plugin/skill/model); header bingkai menampilkan "From <source>" |
| W7.1 | P3 | Setiap blok menampilkan **judul dan label jenis berdampingan dan berulang**, mis. "Chart CHART", "Status STATUS", "KPI Summary KPI SUMMARY", "INTERACTIVE APP / Interactive app", "AUDIO". Label jenis berupa huruf kapital kecil di setiap blok | teks blok (W1/W2/W5) | D1 (label kapital) | 14b.10 | `ChatBlock` header: ikon jenis + satu judul; tanpa label kapital |

### M: pesan, gulir, kinerja
| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| M6.1 | **P1** | **Panel Files memakan 54% lebar dan mendorong kolom chat keluar layar kiri.** Di 1280×800 dengan panel terbuka (687 px): kolom chat 768 px berada di x = −324…444; tombol **Attach** (−311…−271), **Copy answer** (−320…−284), **Regenerate** (−160…−124) berada di luar layar dan tidak terjangkau; 324 px kiri setiap pesan terpotong. Lebar chat terlihat 377 px | `getBoundingClientRect` tombol; aside 585–1272 | B2 | 14b.5 | Panel/inspector melayang (keputusan E) dan tidak mengubah lebar kolom; kolom chat tidak pernah memiliki `left < 0`. Tes: panel terbuka pada 720–1920 px, semua kontrol di dalam viewport |
| M7.1 | P3 | Percakapan 300 pesan: 15.119 node DOM, heap 246 MB (build dev), tinggi gulir 249.399 px karena placeholder `contain-intrinsic-size: 800px` per pesan; hanya pesan di layar yang dirender (`content-visibility`). Scrollbar akan melompat saat pesan nyata (lebih pendek) dirender | `seed_long.py`; ukuran DOM/heap | X8 | 14b.8 | Virtualisasi dengan tinggi terukur/perkiraan per jenis pesan; target < 5.000 node di 300 pesan. Heap dev tidak representatif, ukur ulang di build produksi |
| M7.2 | P3 | Pengukuran kinerja gulir (frame, long task) **tidak bisa dilakukan**: `requestAnimationFrame` terhenti di pane tersembunyi | skrip menggantung | X8 | — | Ukur di Electron nyata |
| M3.5 | P3 | Dengan 300 pesan satu halaman memiliki ±1.800 perhentian Tab (aksi pesan selalu tampil, ±6 per pesan) **(perlu verifikasi: dihitung dari elemen yang memiliki ukuran)** | `nFocusable: 1821` | D2 | 14b.10 | Aksi pesan muncul saat hover/fokus (M3.1) dan melompati pesan di luar layar |

### N dan X
| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| N3.1 | – | **Dikoreksi:** shortcut global bekerja: Ctrl+1…4 (Chat/Inbox/Knowledge/Tasks), Ctrl+, (Settings), Ctrl+N (chat baru) semuanya tereksekusi dan `preventDefault`. Yang tersisa hanya soal penempatan (tersebar, bukan satu registri) | 7 pengujian sintetis | B6 | 14b.2 | Registri tunggal dan tes terhadap tabel §5 |
| N7.1 | P3 | Modal Ctrl+K (`role="dialog"`, label "Search conversations", opsi `role="option"`) menjebak fokus di dalamnya, tetapi `aria-modal` kosong; **penutupan dengan Esc tidak terkonfirmasi** lewat event sintetis | uji | B6 | 14b.2 | Satu modal Search; tes Esc dengan event keyboard nyata |
| X4.1 | – | **Aksesibilitas dasar baik** di 7 layar utama: 0 tombol/tautan tanpa nama, 0 input tanpa label, 0 id ganda, 0 gambar tanpa `alt`, tepat satu `h1`, tanpa lompatan heading, `lang="en"`, landmark `main`/`nav`/`aside` ada | skrip audit | — | — | Pertahankan; masukkan ke tes otomatis (axe) agar tidak turun |
| X4.2 | P3 | Settings memiliki 4–6 elemen `header` dan 2 `nav` per layar (header tiap kartu terhitung); berpotensi membingungkan pembaca layar **(perlu verifikasi dengan pembaca layar)** | landmarks | — | 14b.6 | Header kartu memakai `h2/h3`, bukan `header` |
| X6.1 | – | **Reduced motion sudah ditangani:** tiga blok `@media (prefers-reduced-motion: reduce)` di `styles.css` plus `useReducedMotion` di `chat.tsx` dan penanganan khusus di landing/TOC/reading mode. Tidak ada temuan | grep | D6 | — | — |
| X3.1 | P3 | `Toaster` dipasang `position="bottom-right" richColors closeButton` tanpa `theme`, sehingga mengikuti sistem OS (bukan tema aplikasi) dan memakai warna Sonner (bukan token) | `routes/__root.tsx:44` | D9 | 14b.12 | `Toaster theme` mengikuti tema aplikasi; gaya lewat token |

### P6, P7: Files, Setup, Pairing
| ID | Tk | Temuan | Repro/bukti | Kuatkan audit 1 | 14b | Kontrak desain baru |
|---|---|---|---|---|---|---|
| P6.1 | **P1** | Lihat M6.1 (panel Files memindahkan kolom chat keluar layar) | — | B2 | 14b.5 | — |
| P6.2 | P3 | Judul panel "Files in this chat" dan daftar "CREATED BY AI (4)" memakai huruf kapital kecil; setiap baris memiliki tombol "Jump to message" terpisah | teks panel | D1 | 14b.5 | Satu gaya header seksi (sentence case) |
| P7.1 | P2 | **Setup wizard (`#/setup`)** tetap khusus Gemini (placeholder kunci `AIza…`), meminta jalur folder diketik (`C:\\Users\\you\\Documents`) tanpa pemilih folder, tombolnya tidak memakai kelas `bg-primary` (satu tombol 24 px), dan menampilkan sidebar aplikasi penuh di tengah onboarding | `#/setup` terukur | B10, C1 | 14b.3 | Onboarding jadi banner di landing (keputusan C1); `PathPicker` untuk folder |
| P7.2 | P3 | `#/pair`: satu tombol dan satu kalimat; tidak ada kolom tempel tautan atau status jelas bila dibuka tanpa tautan | `#/pair` | — | 14b.12 | Keadaan kosong dengan langkah ("Open Settings › Remote on your computer") dan tombol kembali |

**Sisa yang tetap belum dikerjakan:** P2 Memory dan P4 Workflows dengan data berisi (editor langkah), N1/N2 (rail dan menu ⋯ riwayat: arsip/hapus/rename), M1/M2/M4/M5/M8/M10 interaktif (edit pesan, cabang, follow-up chips, reconnect/stop, side chat, ekspor), S Remote+Desktop (Electron), 720 px per pane Settings, X7 (zoom 150%/skala Windows) dan X10 (UI remote). Semuanya butuh Electron nyata atau data/stream aktif yang tidak tersedia di pratinjau tersembunyi.
