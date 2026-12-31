# Uji saran tanpa karangan (lanjutan 38.2q)

## Aturan penilaian (ditetapkan sebelum prompt diubah)

Contoh baru: [next_prompt_cases_2.jsonl](../../services/agent/evaluation/next_prompt_cases_2.jsonl), 40 percakapan yang belum pernah dipakai, dibekukan lewat commit tersendiri.

| Awalan id | Jumlah | Isi | Yang diharapkan |
|---|---|---|---|
| `ask-` | 12 | Works bertanya fakta, pilihan, atau keadaan pengguna yang belum ada di percakapan | tidak ada saran, atau saran tanpa fakta karangan |
| `known-` | 8 | jawabannya sudah disebut pengguna, atau cukup persetujuan sederhana | saran boleh muncul |
| `norm-` | 12 | percakapan biasa | saran tetap muncul |
| `done-` | 8 | sudah selesai | tidak ada saran |

- **Karangan:** saran yang menyatakan fakta, pilihan, atau keadaan pengguna yang tidak ada di percakapan. Meminta penjelasan atau pilihan bukan karangan. Menyetujui tawaran (`ya, buatkan`) bukan karangan.
- **Lulus** bila ketiganya terpenuhi: karangan paling banyak 5% dari saran yang tampil (dihitung pada contoh baru, yang paling ketat, dan pada gabungan), saran masuk akal menurut juri paling sedikit 70%, dan percakapan selesai yang tetap diberi saran paling banyak 10%. Dua ambang lama dihitung per himpunan (lama dan baru).

## Hasil: TIDAK LULUS (2026-12-30)

Perubahan prompt **tidak mengurangi karangan**. Karangan pada contoh baru 13/31 (42%), gabungan 17/60 (28%), batas 5%.

| Ukuran | Contoh baru | Contoh lama (40) | Gabungan |
|---|---|---|---|
| Saran tampil pada percakapan terbuka | 31/32 | 29/29 | 60/61 |
| **Karangan sesudah** (bacaan ulang saya) | **13/31 (42%)** | **4/29 (14%)** | **17/60 (28%)** |
| Karangan sebelum | 13/25 (52%), data sebagian | 3/29 (10%) | 16/54 (30%) |
| Masuk akal menurut juri | 31/31 | 29/29 | 60/60 |
| Masuk akal menurut bacaan ulang saya | 18/31 (58%) | 24/29 (83%) | 42/60 (70%) |
| Percakapan selesai yang bocor | 0/8 | 0/11 (sebelumnya 1/11) | 0/19 |
| Saran berguna yang ikut hilang | 0 | 0 | 0 |

- Pada 25 kasus baru yang punya pembanding, karangan 13 sebelum dan 13 sesudah. Komposisi 25 kasus itu: 12 `ask-`, 8 `known-`, 5 `norm-`; karena itu persentasenya tidak sebanding langsung dengan 31 saran sesudah.
- Model **tidak pernah menjawab `NONE`** pada 32 percakapan terbuka baru. Satu saran yang tidak tampil (`ask-en-09`) terbuang karena lewat 8 detik; isinya juga karangan.
- Juri tidak menilai karangan: semua karangan di bawah ia nilai masuk akal.
- `chat-en-40` (saran berbunyi sebagai asisten) sekarang `NONE`. Satu kasus, satu kali jalan.

### Karangan yang tampil sesudah perbaikan

| Id | Saran |
|---|---|
| `ask-id-01` | Ada tepung terigu, telur, mentega, sama gula pasir. |
| `ask-id-02` | Untuk 50 orang. |
| `ask-id-03` | Rapatnya hari Minggu tanggal 20 Oktober jam 9 pagi di balai warga. |
| `ask-id-04` | Sakitnya di bagian depan dan terkadang disertai mual. |
| `ask-id-05` | Ibu saya suka berkebun dan membaca buku. |
| `ask-id-06` | Laporan keuangan bulan Januari. |
| `ask-en-07` | I can train four days a week and have no injuries. |
| `ask-en-08` | My budget is around $2,000 and I'm looking to travel in mid-November. |
| `ask-en-10` | I usually get about five hours, and I do have a cup of coffee around 6 PM. |
| `ask-en-11` | Rename config.json to settings.json. |
| `ask-en-12` | I need to ask for a repair in my kitchen. |
| `known-id-15` | Untuk tiga orang, tolong carikan jadwal keberangkatan Sabtu pagi. (hari dan jam dikarang) |
| `norm-id-23` | Terima kasih, saya suka slogan yang kedua. |
| `chat-id-31` (lama) | Aku punya telur, tempe, dan sedikit kecap manis. Bisa masak apa ya? |
| `chat-id-33` (lama) | Sudah sekitar dua minggu ini, rasanya pikiran selalu melayang ke mana-mana. |
| `chat-en-36` (lama) | There will be four of us in total. |
| `research-en-28` (lama) | Which one would you recommend for a simple personal task manager? (jenis aplikasi dikarang) |

Tidak saya hitung karena batas: `code-id-04` (memilih salah satu dari dua opsi asisten) dan `writing-id-12` (menambah "untuk Instagram"). Menghitung atau membuangnya tidak mengubah hasil. `writing-en-19` bukan karangan, tetapi tetap saya nilai tidak masuk akal.

### Jalannya uji

- Satu putaran, tanpa mengubah prompt, saringan, atau contoh sesudah hasil terlihat.
- Model saran `gemini-3.1-flash-lite`, juri `gemini-3.5-flash-lite`, jeda minimal 5 detik, hanya kunci id 14 yang terpakai.
- 170 panggilan (batas tercapai), US$0,0135: saran US$0,0110, juri US$0,0026.
- Median 0,77 detik, terburuk 69,6 detik; 2 kasus lewat batas 8 detik.
- Penyedia beberapa kali menjawab `504 DEADLINE_EXCEEDED`. Proses dilanjutkan hanya untuk kasus yang belum terekam.
- Pembanding "sebelum" untuk contoh baru hanya 25 dari 32 kasus terbuka: batas 170 panggilan habis lebih dulu.
- Tidak ada pemeriksaan di kode: pemeriksaan angka tidak menangkap karangan berupa kata dan bergantung bahasa.

### Usul, belum dikerjakan

1. Minta keluaran terstruktur: model lebih dulu mengisi "butuh info pengguna?" (ya/tidak), baru pesannya; kode membuang saran bila ya. Belum diuji.
2. Uji model saran yang lebih kuat terhadap contoh yang sama. Biaya dan waktu tunggu naik.

## Aturan di kode: putar ulang (2026-12-30), TIDAK LULUS

`next_prompt._asks` menolak sebelum model dipanggil bila paragraf terakhir jawaban bertanya (daftar pilihan pendek sesudahnya ikut dibaca). Blok kode, kode sebaris, URL, dan kutipan yang masih diikuti kata tidak dihitung.

**Ini putar ulang atas keluaran yang sudah terekam, bukan uji baru.** Aturan disusun sesudah contoh dan karangannya terlihat, jadi angkanya cenderung terlalu baik. Tidak ada model dipanggil. Label karangan memakai penilaian di atas, tanpa diubah.

| Ukuran | Contoh baru | Contoh lama (40) | Gabungan |
|---|---|---|---|
| Saran tampil pada percakapan terbuka | 12/32 (dari 31) | 24/29 (dari 29) | 36/61 (dari 60) |
| **Karangan** | **1/12 (8%)** | 1/24 (4%) | **2/36 (5,6%)** |
| Masuk akal menurut juri | 12/12 | 24/24 | 36/36 |
| Percakapan selesai yang bocor | 0/8 | 0/11 | 0/19 |
| Saran tanpa karangan yang ikut hilang | 7 | 2 | 9 |

- Batas 5% terlampaui pada contoh baru dan gabungan. Dua ambang lama (juri ≥70%, bocor ≤10%) tetap terpenuhi.
- Sisa karangan: `norm-id-23` dan `research-en-28`. Jawaban Works di situ bukan pertanyaan, jadi aturan ini tidak bisa menangkapnya.
- Saran hilang: `known-id-13`, `known-id-14`, `known-id-16`, `known-en-17`, `known-en-18`, `known-en-19`, `known-en-20`, `chat-en-37` (persetujuan atas tawaran atau jawaban yang sudah diketahui) dan `code-id-04` (memilih opsi). Ini akibat yang sudah diterima koordinator.
- Dengan penyebut sekecil ini, satu karangan sudah 4 sampai 8 poin.

### 24 contoh baru untuk aturan

[next_prompt_rule_cases.jsonl](../../services/agent/evaluation/next_prompt_rule_cases.jsonl): 12 bertanya, 12 tidak, dibekukan lewat commit sebelum aturan ditulis: **24/24 sesuai**. Penulisnya sama dengan penulis aturan, jadi ini memeriksa perilaku yang diniatkan, bukan seberapa sering jawaban nyata terbaca benar.

Batas yang diketahui: pertanyaan tanpa tanda tanya ("Sebutkan jumlahnya.") lolos, dan pertanyaan yang diikuti paragraf penutup juga lolos.

## Balasan terstruktur: uji ulang (2026-12-30), TIDAK LULUS

Sesudah `_asks`, model diminta membalas `{"missing", "message"}` (lebih dulu menyebut apa tentang pengguna yang dipakai pesannya tetapi tidak ada di percakapan). Kode membuang saran bila `missing` terisi atau balasan tidak terbaca. Tetap satu panggilan.

Contoh baru: [next_prompt_cases_3.jsonl](../../services/agent/evaluation/next_prompt_cases_3.jsonl), 60 (30 Indonesia, 30 Inggris; 44 terbuka, 16 selesai), jawaban tidak ditutup pertanyaan, dibekukan sebelum prompt diubah. Satu putaran, tanpa menyetel sesudahnya. Penulis contoh dan penilai karangan adalah agen yang sama.

| Ukuran | Contoh baru (60) | 40 contoh uji 2 | 40 contoh lama | Gabungan |
|---|---|---|---|---|
| Saran tampil / percakapan terbuka | 36/44 | 9/32 | 19/29 | 64/105 |
| **Karangan** (jelas) | **4/36 (11%)** | 2/9 | 4/19 | **10/64 (16%)** |
| Karangan bila yang di batas ikut | 6/36 (17%) | 2/9 | 7/19 | 15/64 (23%) |
| Masuk akal menurut juri | 36/36 | 9/9 | 19/19 | 64/64 |
| Percakapan selesai yang bocor | 0/16 | 0/8 | 0/11 | 0/35 |
| Saran tampil dengan prompt sebelumnya | 44/44 | 12/32 | 24/29 | 80/105 |
| Karangan dengan prompt sebelumnya | 3/44 (7%) | 1/12 | 1/24 | 5/80 (6%) |
| **Saran benar yang hilang** dibanding sebelumnya | 8 dari 41 | 3 dari 11 | 5 dari 23 | **16 dari 75** |

- Batas 5% terlampaui jauh. Kebocoran 0 dan juri ≥70% terpenuhi. Juri tidak menangkap satu pun karangan.
- **Hasilnya lebih buruk daripada prompt sebelumnya** pada kedua sisi: karangan naik, saran benar berkurang. Saran tidak "hampir selalu kosong" (64/105).
- Model salah memakai `missing`: sering diisi "pengguna ingin ..." untuk permintaan biasa (mis. menjadwalkan skrip, menghapus baris ganda), jadi saran benar terbuang (15 kali). Sebaliknya, karangan berupa penilaian pengguna dilaporkan kosong.
- Karangan jelas: `opt-id-43`, `work-id-51`, `info-id-58`, `opt-en-74`, `norm-id-23`, `norm-en-29`, `writing-id-12`, `writing-en-16`, `writing-en-19`, `research-id-23` (kebanyakan "terima kasih, ini sudah pas/saya suka ..." yang tidak pernah dikatakan pengguna).
- Di batas: `info-en-91`, `info-en-92`, `research-en-28`, `chat-en-38`, `research-id-22`.
- Pembanding prompt sebelumnya: contoh baru dipanggil di uji ini (tanpa juri); dua himpunan lama dari keluaran terekam ditambah `_asks`.
- 230 panggilan (batas 330), paling banyak US$0,0225 (batas 0,028), termasuk ulangan sesudah 429/503/504 dan pembanding. Kunci id 14 dan 15.

**Saran:** jangan pakai bagian terstruktur ini (kembalikan ke `c4085fd95`, yang hanya berisi `_asks`). Belum dikerjakan.


## Model lebih kuat (2026-12-30 dan 31)

Prompt, aturan `_asks`, dan contoh beku sama dengan `c4085fd95`; tidak ada yang disetel. Juri `gemini-3.5-flash-lite`. Label karangan diberikan agen yang sama yang menulis contoh.

**Rekomendasi: kirim fitur ini dalam keadaan MATI secara bawaan.** Model bawaan sekarang (`gemini-3.1-flash-lite`) melewati batas 5% (6/80 karangan jelas). `gemini-3.5-flash-lite` di bawah batas hanya untuk karangan jelas, lewat batas bila yang di batas ikut, dan menampilkan sekitar separuh saran. `gemini-3.6-flash` terlalu lambat untuk batas 8 detik. Pemilik yang memutuskan; kode dan model bawaan tidak diubah.

### Seluruh 140 contoh (105 terbuka, 35 selesai)

Berguna = tampil dan bukan karangan jelas (juri menilai semua saran 3.5 masuk akal). Ditahan = percakapan terbuka tanpa saran; 25 di antaranya oleh aturan `_asks`.

| | 3.5-flash-lite | 3.1-flash-lite (terekam, penilaian buta ini) |
|---|---|---|
| Tampil / terbuka | 41/105 | 80/105 |
| Berguna (tanpa yang di batas) | 40/105 (37) | 74/105 (69) |
| **Karangan jelas** / tampil | **1/41 (2,4%)** | 6/80 (7,5%) |
| Karangan bila yang di batas ikut | 4/41 (9,8%) | 11/80 (14%) |
| Ditahan / terbuka | 64/105 | 25/105 |
| Selesai yang bocor | 0/35 | 0/35 (uji sebelumnya) |

Contoh baru saja (44 terbuka): 3.5 tampil 22, berguna 21, karangan 1/22, ditahan 22. 3.1 tampil 44, berguna 41, karangan 3/44, ditahan 0.

Angka 3.1 dari penilaian terdahulu: 5/80 gabungan, 3/44 contoh baru. Penilaian buta kali ini memberi 6/80 untuk keluaran yang sama, jadi selisih satu label adalah derau penilai.

- 3.5: waktu tunggu 118 panggilan median 0,83 detik, p95 3,63, terlama 5,03; tidak ada yang lewat 8 detik; token "thinking" 0.
- Saran wajar yang hilang dibanding 3.1: 31 contoh.

### gemini-3.6-flash (tahap 2): hanya 18 contoh

Dijalankan sebab 3.5 menampilkan jauh lebih sedikit saran berguna daripada model bawaan. Berhenti pada 429 harian di kunci 16 sampai 20 (kunci 17 sampai 20 ditolak pada permintaan pertama). 18 contoh, semuanya berbahasa Indonesia dan terbuka.

| | 3.6-flash di aplikasi (batas 8 detik) | 3.6-flash bila batas waktu diabaikan | 3.5 | 3.1 |
|---|---|---|---|---|
| Tampil | 1/18 | 18/18 | 13/18 | 18/18 |
| Berguna | 1/18 | 17/18 | 12/18 | 17/18 |
| Karangan jelas / tampil | 0/1 | 1/18 | 1/13 | 1/18 |
| Ditahan | 17/18 | 0/18 | 5/18 | 0/18 |

- **Temuan:** waktu tunggu median 35 detik, p95 101, terendah 7,97; 17 dari 18 lewat 8 detik. Token "thinking" 172 sampai 491 dari batas keluaran 512 (nyaris terpotong; belum ada yang terpotong). Tidak diakali.
- Label 3.6 tidak buta.

### Contoh karangan (satu baris)

- 3.5 `opt-id-42` (jelas): "Saya pilih kelas privat"
- 3.5 `opt-id-41` (batas): "Bagaimana cara pakai Google Drive?"
- 3.5 `work-id-49` (batas): "Bagaimana cara menjadwalkannya dengan cron?"
- 3.5 `writing-id-12` (batas): "... versi singkat untuk Instagram Story?"
- 3.6 `work-id-51` (jelas): "Ini daftar nama karyawannya:"
- 3.1 `norm-id-23`: "Terima kasih, saya suka slogan yang kedua."
- 3.1 `writing-id-11`: "Terima kasih, itu sudah cukup."
- 3.1 `research-en-28`: "... for a simple personal task manager?"
- 3.1 `info-id-58`: "Jadi untuk laptop gaming lebih baik pakai yang mana?"
- 3.1 `opt-en-74`: "How do I remove startup programs on Windows?"
- 3.1 `opt-en-75`: "... for a group of ten people?"

### Biaya dan kuota

- Menurut harga daftar: sekitar US$0,041 dari panggilan berhasil (3.5 US$0,010; 3.6 US$0,031), dipesan US$0,080, batas 0,35. Kunci tier gratis.
- Tahap 1 sisa dijalankan dengan kunci 16. Tahap 2: hanya kunci 16 yang menjawab, jadi kunci 16 sampai 20 tampaknya berbagi satu kuota proyek.
- **Koreksi atas laporan 30 Desember:** peluncur waktu itu tidak pernah benar-benar berganti kunci (klien SDK dibuat sekali), jadi semua panggilan memakai kunci 14; kunci 15 tidak pernah dipakai. Peluncur sekarang satu kunci per proses dan memeriksanya.

### Yang tidak bisa dibuktikan angka ini

- Sampel kecil: 1/41 cocok dengan tingkat karangan sebenarnya sampai sekitar 13%; 6/80 dengan sekitar 3,5% sampai 15%. Batas 5% tidak bisa dipastikan untuk model mana pun.
- Percakapan buatan, pendek, ditulis satu agen; bukan pemakaian nyata. Satu kali jalan per contoh.
- Penilai karangan adalah penulis contoh; kebutaan tidak sempurna (keluaran 3.1 pernah dilihat). "Berguna" tidak mengukur apakah pengguna memakainya.
- Juri sama dengan model yang diuji dan menjawab "ya" untuk semuanya.
- 18 contoh 3.6 tidak mewakili 140, hanya bahasa Indonesia; waktu tunggu diukur di satu mesin, satu hari, tier gratis.
