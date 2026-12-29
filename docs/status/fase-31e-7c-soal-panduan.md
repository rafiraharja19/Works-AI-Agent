# 31e.7c soal pemilihan panduan (bagian tanpa biaya)
- Status: menunggu pemilik
- Diperbarui: 2026-12-29 17:39 WIB (sesi 952d29d3, claude-sonnet-5-6 high)
- Branch / worktree: fase-31e-7c-soal-panduan di D:\Works-AI-Agent\alat-uji-lean
- Langkah terakhir selesai: 200 pesan, pengukuran tanpa model, penyetelan kata kunci dari `tune`, satu pengukuran `score`
- Langkah berikutnya: review dan merge PR; bagian bermodel (apakah panduan dibuka lewat `open`) menunggu persetujuan biaya
- Menunggu: keputusan pemilik (biaya; lihat juga "Perkiraan 31e.14b naik")
- Rencana disetujui: docs/design/rencana-agent-context.md baris 31e.7 dan §7
- Bahan: services/agent/evaluation/guide_cases.jsonl, context_compare.py (`--guides`), test_context_compare.py
- Aturan khusus alur: `score` sudah dibekukan (commit ce2887981); jangan diubah dan jangan dipakai menyetel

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
- Penyetelan **tidak membawa apa-apa** ke pesan yang belum dilihat. Pemilih hanya menyiapkan 15 dari 81 panduan yang dibutuhkan (19%).
- Penulis soal sudah membaca daftar kata kunci, padahal rencana meminta penulis yang tidak melihatnya. Baseline `tune` (14% terlewat) jauh
  di bawah `score` (81%): `tune` tertulis jauh lebih dekat ke kata kunci, sehingga tidak bisa mengajari `score`. Itu cacat kumpulan `tune`.
  Saya tidak menulis ulang `tune` lalu mengukur `score` lagi, karena itu berarti mengukur dua kali.
- Ambang baris 31e.7 (disiapkan **atau dibuka** >= 95% model menengah ke atas) jadi hampir seluruhnya bergantung pada model membuka sendiri
  lewat `open`. Itu belum diukur. Menambah kata kunci satu per satu kemungkinan tidak akan menutup selisihnya.
- Angka `score` hanya dilihat sebagai jumlah; pesan yang gagal tidak dibaca untuk menyetel.

### Perkiraan biaya bagian bermodel (belum dijalankan)
200 pesan, profil `lean` saja, ~300 panggilan per model, harga snapshot katalog repo:
gemini-3.1-flash-lite ~US$1.86, gemini-3.6-flash ~US$5.40, gemini-3.1-pro-preview ~US$14.88, claude-haiku-5-5 ~US$0.72,
claude-sonnet-5-5 ~US$14.40, claude-opus-5-5 ~US$28.80 (enam model ~US$66). Alat belum punya perintah untuk menjalankannya.

### Perkiraan 31e.14b naik
Dengan berkas soal ini `context_compare.py` memperkirakan ~1023 panggilan per model dan total ~US$225.53 untuk Gemini + Anthropic
(sebelumnya ~US$88). Sebabnya 120 pesan `score` ikut dijalankan penuh (classic, lean, juri), padahal tidak ada syarat yang menilai
pembukaan panduan. Usul: keluarkan kelompok `guide` dari 14b dan ukur "dibuka" hanya pada `lean`. Belum diubah: ini mengubah isi 14b,
dan sesudah dikeluarkan keputusan LULUS harus menandai ambang 31e.7 sebagai "tidak terukur".

### Diperbaiki dari 31e.14a
`coverage()` menuntut 200 pesan panduan dari split `score` yang hanya berisi 120, sehingga tidak ada model yang bisa LULUS.
