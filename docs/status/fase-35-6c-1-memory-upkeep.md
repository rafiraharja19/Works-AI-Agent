# 35.6c-1: Memory upkeep per Bot (backend)

Branch `fase-35-6c-1-upkeep`. UI dan Look around: irisan berikutnya.

## Keputusan koordinator (pilihan A)

Satu panggilan model ringan tanpa tool; model hanya mengusulkan gabung/arsip; backend memeriksa semua operasi sebelum menerapkan satu pun. Tanpa migrasi (`bots.upkeep_cfg`, migrasi 0086, sudah ada).

## Kontrak untuk UI

- Setelan: `PATCH /api/bots/{id}` `{"upkeep_cfg": {"enabled": bool, "schedule": "weekly" | "daily"}}` (bawaan mati, `weekly`). Kunci lain diabaikan; menyalakan dari mati mengulang hitungan gagal.
- Keadaan: `bot.upkeep_cfg` = `consecutive_failures`, `last_run_at`, `last_result`, `last_error`, `last_changes` `{merged, archived}`, `last_version` (bila ada, kartu "Last tidy-up" bisa di-Undo).
- `POST /api/bots/{id}/upkeep/run` dan `/upkeep/undo` (desktop saja).

## Penafsiran

- "Tidy now" tetap bisa dipakai saat saklar mati; kegagalannya ikut dihitung.
- Jalan yang tidak mengubah apa pun tidak menghapus Undo perapian sebelumnya.
- Memori kurang dari 5 baris: sukses tanpa panggilan model.
- Asal per baris tidak disimpan; diturunkan dari riwayat revisi. Baris yang pernah diperkenalkan revisi `owner` terkunci; baris `import` tidak dianggap tulisan pemilik.
- Tambahan di luar syarat: tiap baris sumber gabungan harus berbagi minimal satu kata (3 huruf atau lebih) dengan hasilnya, karena batas 30% hanya mengatur arsip. Gabungan sinonim penuh akan ditolak dan dihitung gagal.
- Pemeriksaan angka tidak menangkap angka yang ditulis sebagai kata.

## Verifikasi

`test_bot_upkeep.py` (12 tes, model palsu). Hasil gerbang lengkap ada di PR.
