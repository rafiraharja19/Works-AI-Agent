# 31e.7c soal pemilihan panduan (bagian tanpa biaya)
- Status: belum jalan (kuota Gemini masih 429 pada 15.10 WIB); alat ukur sudah disesuaikan dengan 31e.8c2
- Diperbarui: 2026-12-30 (sesi c30d856a, claude-sonnet-5-6 medium)
- Branch / worktree: fase-31e-7c-hasil-model di D:\Works-AI-Agent\alat-uji-lean
- Langkah terakhir selesai: origin/main digabung, perbaikan alat ukur, satu panggilan percobaan (429); 0 dari 120 pesan terukur
- Langkah berikutnya: lihat "Cara melanjutkan" di bawah (sisa 131 panggilan untuk 120 pesan)
- Menunggu: kuota Gemini; penyebab 429 perlu diperiksa pemilik di konsol Google
- Rencana disetujui: docs/design/rencana-agent-context.md baris 31e.7 dan §7
- Bahan: services/agent/evaluation/guide_cases.jsonl, context_compare.py (`--guides`), test_context_compare.py
- Aturan khusus alur: `score` sudah dibekukan (commit ce2887981); jangan diubah dan jangan dipakai menyetel. Biaya disetujui pemilik: hanya `gemini-3.1-flash-lite`, batas keras US$1,50 dan 150 panggilan (gabungan), tanpa putaran kedua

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

### Mode panduan (belum dijalankan dengan model sungguhan)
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

Cara melanjutkan:
1. Satu panggilan percobaan: `python <folder>/probe.py 0`. **Bila masih 429, berhenti.**
2. Dari `services/agent`, potongan 20: `.venv/Scripts/python.exe <folder>/run_guides.py <nomor kunci> --limit 20`, lalu 40, ... 120.
   Kunci terkena batas: ulangi dengan nomor berikutnya. Argumen pembungkus sudah memuat model, batas, dan `--out`.
3. Rincian "tidak dimuat" (tool fitur langsung, tanpa tool, panduan lain, `find`) dihitung dari `trace.jsonl`; penilai tidak diubah.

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

