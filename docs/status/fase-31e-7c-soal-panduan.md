# 31e.7c soal pemilihan panduan (bagian tanpa biaya)
- Status: 120 pesan `score` terukur untuk dua model; keduanya di bawah ambang (lihat "Hasil dua model")
- Diperbarui: 2026-12-30 (sesi c30d856a, claude-sonnet-5-6 medium)
- Branch / worktree: fase-31e-7c-hasil-dua-model di D:\Works-AI-Agent\alat-uji-lean
- Langkah terakhir selesai: run `gemini-3.1-flash-lite` dan `gemini-3.5-flash-lite`, laporan ditulis
- Langkah berikutnya: pemilik menimbang tiga usulan di bawah; belum ada yang dikerjakan
- Menunggu: keputusan pemilik
- Rencana disetujui: docs/design/rencana-agent-context.md baris 31e.7 dan §7
- Bahan: services/agent/evaluation/guide_cases.jsonl, context_compare.py (`--guides`), test_context_compare.py
- Aturan khusus alur: `score` sudah dibekukan (commit ce2887981); jangan diubah dan jangan dipakai menyetel. Biaya disetujui pemilik: `gemini-3.1-flash-lite` lalu `gemini-3.5-flash-lite`, batas keras US$1,50 dan 290 panggilan (gabungan)

## Catatan

### Cara mengukur
Dari `services/agent`: `python evaluation/context_compare.py --guides --split tune|score|all` (tanpa model; pesan `score` tidak pernah dicetak).
Semua fitur dianggap ditawarkan (giliran desktop). Token = karakter blok panduan / 4 (perkiraan, bukan tokenizer penyedia).

### Kumpulan soal
200 pesan: `score` 120 (42 pesan biasa, tiap panduan 3-4 kali; id 44, en 38, campuran 38) dan `tune` 80 (27 pesan biasa, tiap panduan 2-3 kali;
id 34, en 30, campuran 16). Semua fiktif, tanpa data pribadi pemilik.

### Hasil pemilih kata kunci
| Split | Kapan | Panduan terlewat | Pesan salah siap | Pesan biasa salah siap | Token tambahan per pesan |
|---|---|---|---|---|---|
| tune | sebelum | 8 / 56 | 1 / 80 | 1 / 27 | ~106 |
| tune | sesudah | 1 / 56 | 0 / 80 | 0 / 27 | ~114 |
| score | sebelum | 66 / 81 | 2 / 120 | 1 / 42 | ~21 |
| score | sesudah (diukur sekali) | **66 / 81** | **2 / 120** | **1 / 42** | ~21 |

`score` per bahasa (sebelum = sesudah): en 23/27 terlewat, 0 salah siap; id 25/27, 0; campuran 18/27, 2.

`score` per panduan, terlewat dari yang dibutuhkan (sebelum = sesudah):
reminder 2/4, schedule 3/3, send_message 1/4, vault 2/3, text_to_speech 3/3, browser 2/3, execute_code 3/3, process 3/3, view_image 2/3,
coding_agent 2/3, session_search 3/3, skill 3/3, connection 3/3, delegate 2/3, chart 4/4, function-plot 3/3, diagram 3/3, document 3/4,
mini-app 3/3, quiz 3/3, recipe 3/4, steps 2/3, comparison 3/4, kpi 2/3, progress 3/3. Salah siap: chart 1, comparison 1.

Perubahan (hanya header kata kunci; `selector.py` tidak disentuh): connection (+`sambungin!`, `connect to my!`), mini-app
(`kalkulator interaktif` menjadi `kalkulator`), schedule (bentuk tunggal menjadi permintaan mandiri), skill (+`jadiin skill!`),
text_to_speech (`text to speech` kini butuh kata kerja). Sisa di `tune`: satu permintaan PDF yang kata kerjanya jauh dari "pdf".

### Cara membaca angka ini
- **Kelompok `tune` ditulis setelah membaca kata kunci, jadi angka `tune` tidak boleh dikutip sebagai mutu.**
- Penyetelan **tidak membawa apa-apa** ke pesan yang belum dilihat. Pemilih hanya menyiapkan 15 dari 81 panduan yang dibutuhkan (19%).
- Penulis soal sudah membaca daftar kata kunci, padahal rencana meminta penulis yang tidak melihatnya. Baseline `tune` (14% terlewat) jauh
  di bawah `score` (81%): `tune` tertulis jauh lebih dekat ke kata kunci, sehingga tidak bisa mengajari `score`. Itu cacat kumpulan `tune`.
  Saya tidak menulis ulang `tune` lalu mengukur `score` lagi, karena itu berarti mengukur dua kali.
- Ambang baris 31e.7 (disiapkan **atau dibuka** >= 95% model menengah ke atas) jadi hampir seluruhnya bergantung pada model membuka sendiri
  lewat `open`. Itu belum diukur. Menambah kata kunci satu per satu kemungkinan tidak akan menutup selisihnya.
- Angka `score` hanya dilihat sebagai jumlah; pesan yang gagal tidak dibaca untuk menyetel.

### Mode panduan
`python evaluation/context_compare.py --guides --run --max-calls N --max-usd X [--model M]`: 120 pesan `score`, profil `lean` saja, pipeline chat
asli, **satu panggilan model per pesan** (panggilan lanjutan, router, dan embedding tidak sampai ke penyedia). Catatan masuk berkas yang sama
dengan 14b, jadi batas panggilan dan biaya berlaku gabungan dan bisa dilanjutkan. Hasil: `guides.md`, juga bagian "Panduan 31e.7" di laporan 14b.

- **Dimuat** = panduan yang dibutuhkan disiapkan pemilih ATAU diminta model lewat `open` pada panggilan itu. Model yang memanggil tool fitur
  langsung tanpa `open`, atau baru membuka sesudah hasil tool lain, dihitung belum dimuat.
- **Dibuka tanpa perlu** = `open` untuk panduan yang tidak dibutuhkan (salah siap pemilih dihitung terpisah).
- **Token tambahan** = karakter blok yang disiapkan + teks balasan `open`, dibagi 4 (perkiraan).
- `coding_agent`, `execute_code`, dan `vault` tidak ditawarkan di giliran uji (tanpa folder dan tanpa isi brankas): 9 kebutuhan di `score`
  keluar dari penyebut dan dilaporkan "tidak ditawarkan". Jadi ketiga panduan itu **tidak terukur** di mode ini.
- §7 tidak memberi ambang, jadi ini ukuran saja. Laporan 14b tidak bisa LULUS bila sebuah model belum punya ukuran untuk ke-120 pesan.

### Perkiraan biaya (belum dijalankan; harga snapshot katalog repo; kasar, Tavily belum termasuk)
Mode panduan, 120 panggilan per model: **gemini-3.1-flash-lite ~US$0.74**, gemini-3.6-flash ~US$2.16, gemini-3.1-pro-preview ~US$5.95,
claude-haiku-5-5 ~US$0.29, claude-sonnet-5-5 ~US$5.76, claude-opus-5-5 ~US$11.52, gpt-6-luna ~US$0.29, gpt-6.1-terra ~US$2.88, gpt-6.2-sol ~US$5.76.

| 31e.14b (tiga tingkat x dua penyedia) | Perbandingan (~2538 panggilan) | Mode panduan (720 panggilan) | Total |
|---|---|---|---|
| Gemini + Anthropic | ~US$88.05 | ~US$26.42 | ~US$114.47 |
| Gemini + OpenAI | ~US$60.81 | ~US$17.78 | ~US$78.59 |

Pesan panduan tidak lagi ikut classic, lean, dan juri (saat ikut, perkiraan Gemini + Anthropic ~US$225.53).

### Diperbaiki dari 31e.14a
- `coverage()` menuntut 200 pesan panduan dari split `score` yang hanya berisi 120, sehingga tidak ada model yang bisa LULUS.
- Kotak pasir memblokir tool `open`, sehingga run `lean` 31e.14b tidak akan pernah bisa memuat panduan. `open` hanya-baca, kini diizinkan.

### Run bermodel: tertahan 429 (2026-12-30, 06.26 sampai 07.02 WIB)
- Terpakai 18 dari 150 panggilan: 4 lewat alat (3 kunci pertama, 1 kunci kedua, pesan `tune`) dan 14 panggilan REST mini untuk cek kuota.
  Biaya tercatat ~US$0.065 (pesanan terburuk yang tidak pernah diselesaikan; semua panggilan ditolak). **0 dari 120 pesan terukur.**
- Semua 10 kunci uji menjawab sama, juga sesudah jeda 4 dan 30 menit. Teks galat (nomor proyek dibuang; tiap kunci yang dicek beda proyek):
  `429 RESOURCE_EXHAUSTED: Quota exceeded for quota metric 'API requests' and limit 'Request limit per minute for a region' of service 'generativelanguage.googleapis.com' for consumer 'project_number:<dibuang>'.`
  Jawaban tidak memuat `quotaId`, `quotaValue`, atau `retryDelay`. Penyebabnya belum diketahui.
- Catatan lanjutan (di luar repo, tanpa kunci): `%USERPROFILE%\.works-test\fase-31e-7c-hasil-model\` berisi `out/records.jsonl` (hitungan batas),
  `run_guides.py` (pembungkus: kunci ke env, jejak tool per pesan ke `trace.jsonl`, berhenti di galat batas pertama) dan `probe.py`.

### Sesudah 31e.8c2 (2026-12-30 15.10 WIB)
- Alat ukur diperbaiki (tes model tiruan): `use_tool("open", ...)` kini dihitung membuka, dan token tambahan memakai balasan `open` yang
  benar-benar diterima model, termasuk skema tool. Sebelumnya hanya teks panduan. Tool fitur lewat `use_tool` tetap bukan "dimuat";
  `find` hanya mengembalikan nama. Token deklarasi tool yang disiapkan **tidak** ikut dihitung.
- Keadaan yang akan diukur: `lean` hanya mendeklarasikan tool inti dan yang disiapkan.
- Satu panggilan percobaan (kunci pertama): masih 429, pesan sama dengan pagi hari: metrik `API requests`, batas
  `Request limit per minute for a region`, layanan `generativelanguage.googleapis.com`. Jadi reset harian tidak menghilangkannya.
  Nama internal kuota (`details[].metadata`) tidak tersimpan: `probe.py` hanya membaca `violations` (kosong). Cetak seluruh `details`
  pada percobaan berikutnya.
- Terpakai **19** dari 150 panggilan, ~US$0.065.

Penyebab 429 kemudian dipastikan: `quota_limit_value` 0 karena proyek kunci lama ditutup Google. Pemilik memberi kunci baru.

### Hasil dua model (2026-12-30)
Soal, aturan, kata kunci, dan penilai tidak diubah sesudah hasil dilihat. Satu kali jalan per model, tanpa ulangan pengukuran.
81 panduan dibutuhkan; 9 (`coding_agent`, `execute_code`, `vault`) tidak ditawarkan, jadi penyebutnya 72.

| Ukuran | gemini-3.1-flash-lite | gemini-3.5-flash-lite |
|---|---|---|
| Pesan terukur | 120/120 | 120/120 |
| Dimuat (disiapkan + dibuka) | 58/72 = 80,6% (13 + 45) | 59/72 = 81,9% (13 + 46) |
| Dibuka tanpa perlu (semua pesan) | 6 (quiz 2, reminder 2, delegate 1, chart 1) | 4 (delegate 2, quiz 1, reminder 1) |
| Pesan biasa yang membuka (dari 42) | 5 = 11,9% | 2 = 4,8% |
| Pesan biasa yang memanggil tool apa pun | 16 | 6 |
| Disiapkan tanpa perlu | 2 | 2 |
| Token tambahan rata-rata per pesan | ~160 | ~176 |
| Percobaan galat / ulangan | 0 / 0 | 11 / 11 (semua berhasil saat diulang) |
| Biaya tercatat | US$0.3351 | US$0.2605 |

Biaya gabungan tercatat **US$0.5958** dari US$1,50, dengan **274** dari 290 panggilan (19 ditolak sebelumnya, 4 percobaan `tune`, 120 + 131).
Angka 3.1 memuat pesanan terburuk dari 19 panggilan yang ditolak (~US$0.065), dan panggilan galat juga tercatat sebesar pesanan terburuk,
jadi biaya nyata lebih rendah.

Galat hanya di `gemini-3.5-flash-lite`, pada 9 pesan (S010 dan S033 dua kali): 8 "provider is temporarily unavailable", 2 "Frame done tidak
memuat teks jawaban final" (S033), 1 galat umum (S003). Catatan HTTP hanya memuat satu status bukan 200 (503); penyebab galat lain tidak
dipastikan. Tidak ada 429. Kunci yang dipakai: id 11 (utama) dan 12 (satu percobaan); id 13 tidak dipakai.
Jeda antar awal permintaan ditahan >= 5,5 detik, kecuali 2 panggilan percobaan pertama: pembungkus waktu itu menambal `httpx`, padahal SDK
memakai `httpx2`. Sudah diperbaiki sebelum 240 pesan dijalankan.

#### Rincian "tidak dimuat"
| Sebab | 3.1 | 3.5 |
|---|---|---|
| Memanggil tool fitur langsung, tanpa `open` | 4 | 2 |
| Menjawab tanpa tool | 0 | 3 |
| Membuka panduan lain | 0 | 0 |
| Memakai `find` lalu berhenti | 1 | 4 |
| Memanggil tool lain (bukan tool fitur panduan itu) | 9 | 4 |
| Jumlah | 14 | 13 |

"Tool lain" di 3.1: `progress` 2 dan `skill` 1 dipanggil seolah tool (keduanya nama panduan, bukan tool), `search_files` untuk progress dan
chart, `memory_search` untuk session_search, `session_search` untuk skill, `ask_user_question` untuk text_to_speech, dan satu untuk document.
Di 3.5: `search_files` untuk document dan chart, `run_shell` untuk process, `ask_user_question` untuk text_to_speech.
`use_tool` dipakai 0 kali oleh 3.1 dan 4 kali oleh 3.5; `open` dipanggil 51 dan 50 kali.

#### Per bahasa (dimuat / dibutuhkan; disiapkan + dibuka)
| Bahasa | 3.1 | 3.5 |
|---|---|---|
| id | 19/24 (2 + 17) | 20/24 (2 + 18) |
| en | 20/24 (3 + 17) | 19/24 (3 + 16) |
| campuran | 19/24 (8 + 11) | 20/24 (8 + 12) |

#### Per panduan (dimuat / dibutuhkan)
| Panduan | 3.1 | 3.5 | Panduan | 3.1 | 3.5 |
|---|---|---|---|---|---|
| browser | 3/3 | 3/3 | progress | 0/3 | 3/3 |
| chart | 3/4 | 3/4 | quiz | 3/3 | 3/3 |
| comparison | 3/4 | 3/4 | recipe | 4/4 | 3/4 |
| connection | 3/3 | 2/3 | reminder | 4/4 | 4/4 |
| delegate | 2/3 | 3/3 | schedule | 3/3 | 3/3 |
| diagram | 3/3 | 3/3 | send_message | 4/4 | 4/4 |
| document | 3/4 | 3/4 | session_search | 0/3 | 1/3 |
| function-plot | 3/3 | 3/3 | skill | 0/3 | 2/3 |
| kpi | 3/3 | 3/3 | steps | 3/3 | 2/3 |
| mini-app | 3/3 | 3/3 | text_to_speech | 2/3 | 2/3 |
| process | 3/3 | 1/3 | view_image | 3/3 | 2/3 |

`coding_agent`, `execute_code`, `vault`: tidak terukur.

#### Terhadap ambang baris 31e.7
- Dimuat: ambang model kecil >= 88% **tidak tercapai** (80,6% dan 81,9%). Ambang >= 95% untuk model menengah ke atas hanya pembanding.
- Pesan biasa yang membuka fitur <= 2%: **tidak tercapai** (11,9% dan 4,8%).

#### Cara membaca
- Diukur di bawah 31e.8c2: tool fitur tidak dideklarasikan, sehingga model harus lewat `open`, `find`, atau `use_tool`.
- Hanya panggilan pertama yang dihitung. Model yang memakai `find` mungkin membuka pada panggilan berikutnya, jadi angka muat bisa lebih rendah
  daripada pemakaian nyata.
- Pemilih kata kunci hanya menyiapkan 13 dari 72; sisanya bergantung pada model membuka sendiri.
- Selisih satu atau dua pesan antar model atau antar panduan (3-4 pesan per panduan) tidak bermakna.
- Token tambahan tidak memuat deklarasi tool yang disiapkan.

#### Usulan perbaikan (belum dikerjakan)
1. Perlakukan panggilan ke nama fitur yang bukan tool (`progress`, `skill`) sebagai `open` fitur itu. Data: 3 dari 14 kegagalan 3.1; 3.5 tidak
   melakukannya.
2. Pertegas di daftar fitur bahwa `session_search`, `skill`, `process`, dan panduan sejenis harus dibuka dulu, bukan diganti tool yang mirip.
   Data: session_search 0/3 dan 1/3; "tool lain" plus "tool langsung" menyumbang 13 dan 6 kegagalan. Ukur pada soal baru, bukan `score` ini.
3. Batasi kapan `open` pantas untuk permintaan biasa, terutama `reminder`, `quiz`, dan `delegate`. Data: hanya tiga itu plus satu chart yang
   dibuka tanpa perlu, dan pesan biasa melewati ambang 2% pada kedua model.

## 31e.7d: perbaikan pemilihan panduan dan uji ulang (2026-12-30)

### Rencana lintasan (dibekukan sebelum panggilan model pertama)

Koordinator memilih batas tetap US$0,70 (380 panggilan), panggilan gagal ikut dihitung. Urutan:

1. Sesudah perbaikan, `gemini-3.1-flash-lite`, 120 pesan `score2`.
2. Sesudah perbaikan, `gemini-3.5-flash-lite`, 120 pesan `score2`.
3. Sebelum perbaikan (kode `57230000c`), `gemini-3.1-flash-lite`, sejauh sisa uang, dibandingkan hanya pada pesan yang sama.

Kelulusan (dimuat >= 88%, pesan biasa membuka <= 2%) dinilai dari lintasan 1 dan 2.

Urutan lintasan 3: acak berlapis, seed `20261230`. Lapisan = panduan pertama yang dibutuhkan, atau `biasa-<bahasa>`. Id di tiap lapisan diurutkan lalu dikocok, diberi posisi `(i + acak) / jumlah`, lalu semua diurutkan menurut posisi. Hasilnya (`GD-` dibuang):

`R098 R017 R066 R006 R087 R112 R039 R074 R022 R008 R088 R072 R042 R048 R063 R014 R067 R045 R032 R027 R049 R083 R094 R117 R086 R058 R116 R002 R101 R076 R054 R089 R021 R095 R029 R091 R034 R056 R110 R104 R015 R055 R073 R119 R052 R003 R030 R081 R031 R085 R007 R044 R099 R041 R115 R047 R069 R100 R062 R011 R038 R035 R025 R065 R077 R093 R018 R009 R051 R114 R080 R096 R118 R059 R111 R023 R019 R079 R071 R004 R016 R053 R106 R013 R057 R043 R061 R107 R028 R050 R082 R068 R102 R024 R060 R012 R064 R010 R078 R036 R040 R075 R120 R046 R113 R103 R033 R108 R084 R037 R020 R070 R005 R097 R026 R090 R109 R092 R001 R105`

### Yang dikerjakan

- 2a: panggilan bernama fitur yang bukan tool (langsung atau lewat `use_tool`) menjadi `open` fitur itu, bila `open` dideklarasikan dan fiturnya boleh dipakai giliran itu. Tool sungguhan dengan nama sama tetap menang. Matriks izin tidak berubah. Review `securitymaxxing:diff`: tidak ada temuan.
- 2b: `summary` delapan panduan dipertegas (`session_search`, `skill`, `process`, `text_to_speech`, `progress`, `reminder`, `quiz`, `delegate`), dan `core/find.md` menyebut "no other tool replaces it".
- 2c: `core/find.md` menyebut obrolan tentang suatu topik tidak perlu `open`; `reminder` "if asked", `quiz` "when they want to be tested".
- Alat ukur: kolom "Tertangani" di samping "Dimuat"; `--split score2`.
- Token: aturan inti 596 menjadi 598 (batas 600); daftar fitur 339 menjadi 348 (batas 350); blok `find` + daftar 420 menjadi 432.
- 120 pesan `score2` dibekukan (`8aa653b57`) sebelum aturan disentuh.

### Hasil pada `score2` (sesudah perbaikan)

| Model | Pesan terukur | Dimuat / dibutuhkan (disiapkan + dibuka) | Tertangani | Dibuka tanpa perlu | Pesan biasa yang membuka | Token panduan per pesan |
|---|---|---|---|---|---|---|
| `gemini-3.1-flash-lite` | 56 dari 120 | 42 dari 53 (8 + 34) = 79,2% | 42 dari 53 | 1 | tidak ada pesan biasa terukur | ~243 |
| `gemini-3.5-flash-lite` | 117 dari 120 | 48 dari 72 (10 + 38) = 66,7% | 51 dari 72 (1 ditolak dulu) | 2 | 0 dari 39 | ~128 |

Terhadap ambang (dimuat >= 88%, pesan biasa membuka <= 2%):

- **3.5: gagal pada "dimuat"** (66,7%). Semua pesan yang butuh panduan sudah terukur. Pesan biasa: 0 dari 39; 3 pesan biasa belum diukur, jadi ambang 2% belum final.
- **3.1: kelulusan belum dinilai** (lintasan tidak penuh, tanpa pesan biasa). Hitungan saja: dari 72 panduan di set penuh, paling banyak 8 boleh terlewat; 11 sudah terlewat pada 56 pesan, jadi lintasan penuh paling tinggi 61 dari 72 = 84,7%.
- Di luar hitungan karena fiturnya tidak ditawarkan di lingkungan uji: `coding_agent`, `execute_code`, `vault` (3 pesan masing-masing; pada 56 pesan 3.1 hanya dua yang pertama).

**Lintasan "sebelum" tidak dijalankan.** Tidak ada perbandingan sebelum-sesudah, jadi angka di atas tidak membuktikan perbaikan menaikkan atau menurunkan apa pun. Angka 31e.7c dipakai pada soal `score` yang berbeda dan tidak sebanding.

Yang masih terlewat (contoh): `process` tidak dimuat pada kedua pesan yang terukur di kedua model; pada 3.5 juga `send_message`, `connection`, `schedule`, `steps`, `skill` (model memanggil nama fitur, tercatat "tertangani"). 2a terpakai: model memanggil nama fitur (bukan tool) pada 6 panggilan di 3.1 dan 14 di 3.5.

### Pemakaian dan yang tersisa

- 202 panggilan dari 380; US$0,6169 dari 0,70 (termasuk cadangan panggilan gagal; tidak memasukkan token thinking, jadi bukan biaya sebenarnya pada harga katalog).
- Kunci id 11, 12, 13 untuk semua lintasan; 14 dan 15 (diizinkan koordinator) hanya untuk dua panggilan 3.1, keduanya 429. Kuota harian free tier 3.1 (500 per kunci) habis di kelima kunci (3.5 juga habis di 11 dan 12); pulih sekitar 15.00 WIB, 2026-12-31. Jeda 5,5 detik, lalu 10 detik sesudah banyak 429.
- Sisa US$0,083 cukup untuk kira-kira 50 pesan 3.1 tanpa panggilan gagal, bukan 64. Menyelesaikan semuanya butuh batas baru.
- Belum diukur, 3.1 (64): `GD-R047`, `GD-R058` sampai `GD-R120`.
- Belum diukur, 3.5 (3): `GD-R109`, `GD-R119`, `GD-R120`.
- Lintasan "sebelum" 3.1: belum mulai; urutan sudah dibekukan di atas.
- Pembungkus dan catatan mentah (di luar repo): `C:/Users/user/.works-test/fase-31e-7d-hasil/` (`drive.sh`, `run_guides.py`, `report.py`, `kode-sebelum/`). Menjalankan lagi dengan folder keluaran yang sama melewati pesan yang sudah terukur.

Keterbatasan: pesan `score2` dan perbaikan ditulis agen yang sama, sesudah membaca catatan hasil 31e.7c. Tidak ada penyetelan sesudah melihat hasil `score2`.

## 31e.7d: uji model menengah `gemini-3.6-flash` (disetujui pemilik)

Ditulis sebelum panggilan model pertama. Aturan, soal (`score2`, 120 pesan) dan kode sama dengan `fd179de46`; tidak ada penyetelan sesudah melihat hasil.

- Batas baru, terpisah dari US$0,70: US$2,16 atau 150 panggilan, folder keluaran sendiri. Panggilan gagal ikut dihitung. Token thinking ikut dihitung sebagai token keluaran (pembungkus di luar repo; alat bawaan hanya menghitung `candidates_token_count`).
- Urutan pesan: urutan acak berlapis seed `20261230` di atas, supaya hasil sebagian tetap seimbang. Jeda minimal 5,5 detik.
- Ambang model tingkat ini (baris rencana 31e.7): dimuat >= 95%, pesan biasa membuka <= 2%. Dilaporkan juga "tertangani", biaya, token thinking, dan untuk tiap panduan terlewat apakah 3.5 dan 3.1 juga melewatkannya pada pesan yang sama.
- Lintasan "sebelum" dan sisa pesan 3.1 tidak dijalankan.
- Satu 429 kuota harian menghentikan lintasan tanpa mencoba kunci lain.

### Hasil `gemini-3.6-flash` (sebagian: 18 dari 120)

Berhenti karena kuota harian free tier: **20 permintaan per proyek per model** (`GenerateRequestsPerDayPerProjectPerModel-FreeTier`). Hanya kunci 11 yang dipakai.

| Pesan terukur | Dimuat / dibutuhkan (disiapkan + dibuka) | Tertangani | Dibuka tanpa perlu | Pesan biasa yang membuka | Token panduan per pesan |
|---|---|---|---|---|---|
| 18 dari 120 | 11 dari 12 (1 + 10) = 91,7% | 11 dari 12 (0 ditolak dulu) | 0 | 0 dari 4 | ~235 |

- **Kelulusan belum dinilai.** Ambang 95% pada 72 panduan set penuh berarti paling banyak 3 terlewat; baru 1. Pesan biasa baru 4.
- Di luar hitungan karena tidak ditawarkan di lingkungan uji: `execute_code`, `vault` (1 pesan masing-masing).
- Terlewat: `function-plot` pada `GD-R042`. **Juga terlewat di 3.5 dan 3.1** pada pesan yang sama. Kesalahan yang sama di tiga model menunjuk ke instruksi, bukan ke kemampuan model; ini satu pesan saja.
- Pesan yang sama, 18 pesan: 3.6 memuat 11 dari 12, 3.5 memuat 6 dari 12 (`skill`, `session_search`, `recipe`, `steps`, `kpi` dimuat 3.6 tetapi tidak 3.5). Pada 9 pesan yang terukur di ketiga model: 3.6 7 dari 8, 3.5 5 dari 8, 3.1 6 dari 8.
- Sampel ini terlalu kecil untuk memutuskan dugaan "model lite lemah", dan tidak mengatakan apa pun tentang model teratas atau agen eksternal.
- Pemakaian: 20 panggilan dari 150 (18 terukur, 1 galat 503, 1 galat 429). Token: 93.497 masuk, 2.240 jawaban, 8.767 thinking (rata-rata 487, paling banyak 2.032; setelan thinking bawaan Works).
- Biaya pada harga katalog (US$0,75 / US$3,75 per juta): sekitar US$0,11 dari pemakaian nyata; yang dihitung ke batas US$2,16 adalah US$0,1835 (termasuk cadangan dua panggilan gagal). Kunci free tier.
- **Sisa 102 pesan:** urutan beku di atas mulai `R032` sampai akhir. Dengan 20 permintaan per hari perlu sedikitnya 6 hari (kuota pulih sekitar 15.00 WIB). Dengan kunci berbayar, perkiraan sisanya sekitar US$0,63.
- Melanjutkan: dari `services/agent`, `bash C:/Users/user/.works-test/fase-31e-7d-hasil/drive36.sh 11` (folder `sesudah-36/`; pesan terukur dilewati, batas biaya berlanjut).

### Lanjutan `gemini-3.6-flash` (2026-12-31, kunci id 21-25): 29 dari 120

Kode, aturan, soal dan penilaian tidak diubah. Id 21 dipakai sampai 429 harian; id 22 langsung 429 harian pada permintaan pertama, jadi **kunci-kunci ini berbagi satu kuota proyek** (kesimpulan dari id 21 dan 22; 23-25 tidak diuji, sesuai aturan berhenti).

| Pesan terukur (total) | Dimuat / dibutuhkan (disiapkan + dibuka) | Tertangani | Dibuka tanpa perlu | Pesan biasa yang membuka | Token panduan per pesan |
|---|---|---|---|---|---|
| 29 dari 120 | 16 dari 18 (1 + 15) = 88,9% | 16 dari 18 | 0 | 0 dari 8 | ~197 |

- Per panduan (dimuat/dibutuhkan): `browser` 1/1, `chart` 1/1, `comparison` 1/1, `delegate` 1/1, `document` 1/1, `function-plot` 0/1, `kpi` 1/1, `mini-app` 1/1, `process` 0/1, `progress` 1/1, `recipe` 1/1, `reminder` 1/1, `schedule` 1/1, `session_search` 1/1, `skill` 1/1, `steps` 1/1, `text_to_speech` 1/1, `view_image` 1/1. Di luar hitungan (tidak ditawarkan): `execute_code`, `vault`, `coding_agent` 1 pesan masing-masing.
- Terlewat (keduanya juga terlewat di 3.5 dan 3.1; model tidak memanggil apa pun):
  - `GD-R042` `function-plot`: "gambarin parabola f(x) = 2x^2 - 8x + 3, I want to see titik puncaknya"
  - `GD-R049` `process`: "jalankan server pengembangan di latar belakang lalu biarkan tetap hidup sementara kita lanjut ngobrol"
- Pesan yang sama: 29 pesan 3.6 16/18, 3.5 9/18; 14 pesan yang terukur di ketiga model 3.6 10/12, 3.5 7/12, 3.1 8/12.
- **Kelulusan belum dinilai** (ambang 95%: paling banyak 3 dari 72 terlewat; sudah 2).
- Kuota: id 21 menjawab 11, gagal 503 (model penuh) 8 kali, lalu 429; pulih sekitar 15.00 WIB. Sesudah 503, pembungkus menunggu 90 detik.
- Biaya pada harga katalog: US$0,18 dari pemakaian nyata (148.859 token masuk, 3.399 jawaban, 13.983 thinking; kunci free tier). Dihitung ke batas US$2,16: US$0,7516 (termasuk cadangan panggilan gagal), 45 dari 150 panggilan.
- **Sisa 91 pesan**, urutan beku mulai `R117` (pesan yang kena 503 dilewati dan diulang). Di free tier perlu sedikitnya 5 hari; dengan kunci berbayar perkiraan US$0,55.
- Melanjutkan: dari `services/agent`, `bash C:/Users/user/.works-test/fase-31e-7d-hasil/drive36b.sh`.
