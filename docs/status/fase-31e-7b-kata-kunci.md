# 31e.7b: kata kunci yang menyiapkan fitur, dan catatan yang dikirim

**Keadaan (2026-12-29): kode, tes, dan dokumen selesai; PR ke `main`. Jangan merge tanpa persetujuan.**

Cabang `fase-31e-7b-kata-kunci`. Dispatch `task_de39a95fd05a`. Sumber: `docs/design/rencana-agent-context.md` §4.5, §4.9.

## Selesai

- `agent_context/selector.py`: paling banyak 3 fitur yang jelas diminta; kata kunci di kepala `rules/guides/`. Hanya `lean`.
- Panduannya ikut di bagian berubah (`rules/lean/prepared.md`). Hanya pesan pemilik saat ini, hanya fitur yang tersedia.
- `messages.context_log` (migrasi 0096, tidak ada kolom yang cocok): profil, berkas aturan, fitur disiapkan/dibuka, nama tool.
  Belum ada API yang membacanya; layar Developer di 31e.11c2.

## Keputusan

- Nama benda perlu kata suruh. "grafik penjualan bagus ya" adalah komentar, jadi tidak menyiapkan apa pun.
- Nama berkas aturan dibaca dari teks prompt yang terkirim (`loader.sent_in`), bukan dicatat di tiap pemanggil.

## Ukuran (buatan sendiri, bukan uji model)

| Kumpulan | Terlewat | Salah siap |
|---|---|---|
| 60 + 60, jalan pertama | 1 dari 60 | 2 dari 60 |
| 60 + 60, setelah disetel | 0 dari 60 | 1 dari 60 (`Show some respect to the recipe author`) |
| 15 + 15 baru, jalan pertama | 10 dari 15 | 3 dari 15 |

Angka baris ketiga yang jujur untuk pesan baru: kata kunci sering tidak menyiapkan apa pun, lalu model harus memanggil `open`.
Sesudahnya "jangan lupa ingatkan", "bandingin", dan beberapa kata suruh diperbaiki; kumpulan itu tidak diukur ulang sebagai bukti.
Sisa salah siap yang diketahui dari kumpulan itu: "show me how this quiz is scored" sudah dicegah, "kirim uang ke telegram itu aman?" belum.

## Rekaman

`evaluation/prompt_recording_lean_31e6.json.gz` direkam ulang: 5 dari 1016 prompt berubah, hanya sisipan blok panduan
(`chat/ST-POL03-004/1`, `ST-POL05-005/1`, `ST-POL05-006/1`, `ST-POL14-007/1`, `ST-POL24-004/1`). `classic` tidak berubah.
Rekaman sempat menunjukkan dua salah siap ("Buat fungsi Python", "Ajari saya membaca grafik fungsi"); keduanya diperbaiki dan diuji.

## Belum

- Uji dengan model (31e.7c).
- Side chat dan incognito tidak menyimpan catatan. Jalur mesin CLI tidak mencatat nama tool.
