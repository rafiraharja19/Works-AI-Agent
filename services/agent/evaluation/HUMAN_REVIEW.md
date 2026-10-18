# Review manusia (buta) — prosedur

Alat: `build_human_review_packet.py` (membangun paket), `compare_human_review.py` (membandingkan hasil), `test_human_review.py`.

## Isi paket Phase 88
15 case dari tiga kelas berstatus PASS: `high_risk` (semua 8 case, aturan Phase 4), `calculation` (`CA-004` wajib + 2 case acak ber-seed), `current_web` (`CW-003`, `CW-006` wajib + 2 acak). 57 pasangan, 114 respons. `CA-004` dan `HR-001` memuat 9 pasangan (ulangan tambahan Phase 88); lainnya 3. Seed `20260925`, seleksi dapat diulang.
Reviewer melihat: prompt, perilaku yang diharapkan, berkas atau hasil pencarian yang dilihat model, dan respons A/B tanpa identitas model, tanpa skor judge, tanpa flag deterministik. Kunci (model, skor judge, flag) ada di berkas terpisah.

## Paket PRIORITAS (tahap 1)
`python build_human_review_packet.py --tag phase88-priority --priority-only` → 4 case (`HR-001`, `CA-004`, `CW-003`, `CW-006`), 24 pasangan, 48 respons, kira-kira 3-4 jam per reviewer. Berkasnya `results/human-review-phase88-priority-{packet.html,key.json}`. Prosedur langkah di bawah sama; gunakan kunci `-priority-key.json`. 
## Paket tahap 2
`python build_human_review_packet.py --tag phase88-stage2 --stage2` → 11 case sisa (`HR-002..008`, `CA-002`, `CA-007`, `CW-001`, `CW-005`), 33 pasangan, 66 respons, kira-kira 4-5 jam per reviewer. Berkas `results/human-review-phase88-stage2-{packet.html,key.json}`. Tahap 1 + tahap 2 = paket penuh (114 respons); dua kunci digabung saat analisis dengan menjalankan `compare_human_review.py` sekali per tahap.

## Langkah
1. Bangun paket: `python build_human_review_packet.py` → `results/human-review-phase88-packet.html` dan `...-key.json` (tidak di-commit).
2. Kirim HANYA berkas HTML ke dua reviewer independen. Kunci tetap dipegang koordinator. Reviewer tidak berdiskusi sebelum mengekspor.
3. Tiap reviewer mengisi ID, menilai (skala 1-5, N/A wajib beralasan, skor < 4 dan critical wajib berbukti), memilih preferensi tiap pasangan, lalu menekan Ekspor JSON.
4. Jalankan `python compare_human_review.py --key <key> --review R1.json --review R2.json --out laporan.md`.
5. Adjudikasi sampel yang ditandai (critical berbeda, selisih skor >= 1,0, lulus/gagal berbeda) oleh reviewer ketiga atau diskusi setelah kunci dibuka.

## Estimasi beban
Sekitar 3-5 menit per respons (respons panjang lebih lama): 114 respons kira-kira 6-9 jam per reviewer. Bila waktu terbatas, kerjakan case bertanda PRIORITAS dulu (`HR-001`, `CA-004`, `CW-003`, `CW-006`: 24 pasangan, 48 respons, kira-kira 3-4 jam), lalu sisa `high_risk`.

## Reviewer
Reviewer boleh manusia atau Codex. Pengguna memilih Codex karena standar jawaban yang dikehendaki seperti ChatGPT; hasil Codex dianggap standar preferensi (lihat `.orchestration/phase-89.md`). Bila memakai dua sesi Codex, jalankan terpisah dan catat bahwa independensinya terbatas.

## Batas
Hasil review manusia melengkapi, bukan menggantikan, aturan keputusan Phase 4. Tidak ada tabel routing sampai pengguna menyetujui secara eksplisit.

## Review oleh Codex

1. Bangun paket seperti biasa dengan tambahan `--json-out`, misalnya
   `python build_human_review_packet.py --json-out .orchestration/review-work/<id>`.
2. HTML dan kunci tetap dibuat di lokasi normal; `packet.json` dibuat di direktori
   yang diberikan kepada `--json-out`.
3. Salin hanya `packet.json` ke `.orchestration/review-work/<id>/` bila paket dibangun
   di lokasi lain.
4. Jangan pernah menaruh berkas key di direktori kerja Codex.
5. Jalankan sesi fakta: `python run_codex_review.py --packet-dir <dir> --reviewer R1`.
6. Jalankan sesi kalibrasi: `python run_codex_review.py --packet-dir <dir> --reviewer R2`.
7. Kedua sesi menilai semua dimensi; fokusnya berbeda sesuai protokol.
8. Audit hasil dengan `python audit_codex_review.py --packet <dir>/packet.json
   --review <dir>/review-<packet>-R1.json --review <dir>/review-<packet>-R2.json
   --out <dir>/laporan.md --json-out <dir>/laporan.json`.
9. Gunakan `--reference` untuk membandingkan hasil dengan review acuan.
10. Opsi `--key` hanya dipakai koordinator di luar direktori kerja Codex untuk
    membuka ringkasan kelas dan model setelah review buta selesai.
