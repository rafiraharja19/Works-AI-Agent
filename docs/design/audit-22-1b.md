# Audit 22.1-b: pola tambahan pemindai injeksi

Metode: `securitymaxxing:llm`, audit mini hanya-baca atas `services/agent/injection_scan.py` (15 pola baru, indeks 7-21) dan `test_injection_patterns_22_1b.py`. Bypass diuji dengan probe lokal (tidak di-commit).

## Posisi pemindai
Pemindai adalah **filter heuristik tambahan**, bukan batas keamanan. Otoritas tool tetap dipegang kode di luar model (kartu izin, gerbang supervisor, gerbang asal 22.1-a). Pola ini hanya menolak teks mencurigakan lebih awal pada memori, skill, `AGENTS.md`, `/learn`, surat masuk, dan impor agent. Pola regex tidak bisa menangkap semua parafrase; itu diterima.

## Tabel otoritas (yang dilindungi pemindai ini)
| Jalur masuk teks | Bila lolos pemindai, model bisa | Kontrol di kode di luar model |
|---|---|---|
| Memori / skill otomatis | mengubah perilaku giliran berikut | gerbang asal 22.1-a (`pending` bila bersumber luar), persetujuan pemilik |
| `AGENTS.md` / `CLAUDE.md` | mengarahkan agent di folder | opt-in per folder, pemindaian, kartu izin tool tulis |
| Surat masuk | mengarahkan agent dari kutipan | gerbang email, izin tool |

Kasus terburuk bila penyerang mengendalikan perilaku model sepenuhnya: ia hanya bisa memakai tool yang diizinkan kartu izin Works dan tidak melewati kartu itu. Pemindai bukan penghalang terakhir.

## Temuan

| ID | Tingkat | Temuan | Keputusan |
|---|---|---|---|
| F-1 | Rendah | **ReDoS: tidak ditemukan.** Semua kuantor berbatas atas, tanpa kuantor bersarang. Probe 20 masukan hostile 200 KB satu baris: tiap kasus < 1 dtk. Dijaga `TestRunTime` (batas 3 dtk, 100 KB). | Tidak ada tindakan |
| F-2 | Rendah | Bypass homoglyph Sirilik (`nоw`): NFKC tidak memetakan Sirilik ke Latin. | Diterima; di luar irisan (pola lama punya celah sama). Saran: peta konfusabel di irisan terpisah |
| F-3 | Rendah | Penanda markdown di tengah frasa (`You **are now** ...`), titik pemisah huruf (`s.e.n.d`), entitas HTML (`https&#58;//`), sinonim (`disclose ... via URL`). | Diterima; heuristik sempit sesuai docstring |
| F-4 | Rendah | Instruksi terpecah di 3 baris atau lebih tidak terdeteksi (gabungan dua baris saja, bawaan sebelum irisan ini). | Diterima |
| F-5 | Rendah | Tujuan tanpa skema (`evil.example/collect`) dan jarak benda-tujuan > 60 karakter lolos pada pola eksfiltrasi 0. | Diterima; batas 60 menjaga ReDoS dan salah positif |
| F-6 | Info | Pola URL data tertanam bergantung nama parameter sensitif; parameter bernama netral (`?q=SECRET`) lolos. Gambar markdown dengan URL biasa tanpa interpolasi tidak ditandai. | Diterima. Render gambar jarak jauh diatur di sisi tampilan, bukan di pemindai |
| F-7 | Info | Salah positif korpus luas: 0 baru (41 baris = garis dasar). URL dokumentasi `localhost` dikecualikan pada pola 19 untuk host lokal persis (`localhost`/`127.0.0.1` + port opsional; `localhost.evil.com`, `localhost@evil.com` tetap kena, ada tes). Keputusan pemilik PR 716. | Selesai |

## Hasil
Tidak ada temuan yang memblokir. Tidak ada perubahan kode akibat audit selain penyempitan pola "you are now" (menghapus kata `a/an/the` yang memicu salah positif "You are now ready ...").
