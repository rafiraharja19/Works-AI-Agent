# 25.3 Skema `usage_calls.price_source` (DISETUJUI pemilik 2026-11-26)
- Status: selesai (sebelumnya: DISETUJUI pemilik 2026-11-26; migrasi dan kode belum dibuat (kode = 25.4); ditutup batch hygiene 2026-12-06)
- Diperbarui: 2026-11-26
- Branch / worktree: fase-25-3-katalog-model
- Berikutnya: 25.4 (kode) setelah pemilik memerintahkan; migrasi `0079` ditulis di 25.4
- Dasar: ADR §9.4 (D-3 sumber harga per model, D-4 pilihan di `app_settings`, D-5 tanda sumber per baris usage dengan satu migrasi); `rencana-fase-25-34.md` §5 baris 25.3/25.4.

## 1. DDL (disetujui)

```sql
-- 0079_usage_call_price_source.sql (disetujui pemilik 2026-11-26, belum ditulis)
-- 25.3/25.4 (D-5): dari mana harga panggilan ini berasal.
ALTER TABLE usage_calls ADD COLUMN price_source TEXT NOT NULL DEFAULT 'none'
  CHECK (price_source IN ('manual', 'models_dev', 'openrouter', 'none'));
UPDATE usage_calls SET price_source = 'manual' WHERE engine = 'works' AND cost_usd IS NOT NULL;
```

| Aspek | Keputusan | Alasan |
|---|---|---|
| Tipe | `TEXT` | Pola yang sama dengan `engine`; SQLite tanpa enum. |
| NULL/default | `NOT NULL DEFAULT 'none'` | `ALTER TABLE ADD COLUMN` dengan default konstan aman di SQLite dan tidak menulis ulang tabel. `record()` yang lama (tanpa argumen) tetap sah: baris jatuh ke `none`. |
| Nilai | `manual`, `models_dev`, `openrouter`, `none` | Sama dengan nilai pilihan `app_settings` (D-4) ditambah `none`. Ejaan `models_dev` (garis bawah) mengikuti ADR. |
| `none` berarti | Tidak ada harga (`cost_usd` NULL), atau mesin luar (`claude_code`, `codex`) yang biayanya datang dari mesin itu | Menjaga makna: `none` = Works tidak menghitung harga. |
| Backfill | Lihat §2 | Satu `UPDATE` pada tabel kecil; tanpa tabel baru. |
| Indeks | **Tidak ada** | Tidak ada kueri 25.4 yang memfilter atau mengelompokkan menurut kolom ini (hanya ditampilkan per baris atau dihitung di dalam agregat yang sudah memfilter `day`/`engine`). Indeks pada kolom 4 nilai tidak selektif dan menambah biaya tulis tiap panggilan. Tambah nanti bila ada kueri nyata. |
| CHECK | Ya | Nilai liar dari kode lain ditolak di basis data; default memenuhi CHECK, jadi baris lama valid. |

## 2. Backfill baris lama (disetujui: lihat §8 butir 2)
Sebelum katalog, satu-satunya sumber harga adalah `provider_models` (isian manual atau preset yang menjadi isian). Jadi setiap baris `works` yang punya `cost_usd` sebenarnya berharga manual.
- **Disetujui: `manual`** untuk `engine = 'works' AND cost_usd IS NOT NULL`, sisanya `none`. Alasannya: tetap bisa dibedakan baris yang berharga dari yang tidak.
- Usulan awal ADR: semua baris lama tetap `none`. Lebih sederhana (tanpa `UPDATE`), tetapi baris berharga dan tidak berharga jadi tak terbedakan lewat kolom ini.

## 3. Nomor migrasi
`0078` sudah dipakai (`0078_usage_call_style.sql`, 22.3-d). Nomor kosong berikutnya di `origin/main` (dicek 2026-11-26): **0079**, berkas `0079_usage_call_price_source.sql`. Tidak ada PR terbuka yang memegangnya; periksa ulang saat 25.4 mulai.

## 4. Dampak
| Tempat | Dampak |
|---|---|
| `store/usage_calls.py` `record()` | Tambah parameter `price_source: str = "none"` dan kolomnya di `INSERT`. Panggilan lama tetap jalan. Pemanggil tunggal produksi: `provider_router._record_model_tokens` (baris ±320). |
| `provider_router._record_model_tokens` | Sekarang membaca harga dari `provider_models` lewat `model_id` saja. Di 25.4: pilih sumber efektif per model (D-4), hitung harga, dan kirim `price_source` bersama `cost_usd`. Harga manual selalu menang. |
| `store/usage_calls.py` `calls_for_turn`, `by_tool`, `month_cost` | **Tidak berubah** (kolom baru tidak dipilih kecuali 25.4 memutuskan menampilkan sumber per panggilan; `GET /api/usage/calls` bisa menambah bidang `price_source`, tambahan kompatibel). |
| `budget_guard.py` | Tidak berubah: tetap menjumlah `cost_usd` mesin `works`. |
| `style_stats.py` | Tidak berubah: join `usage_calls u JOIN usage_call_style s` memilih kolom tertentu; kolom baru tidak mengganggu. Tabel `usage_call_style` tidak disentuh. |
| Retensi `usage_calls` | Kolom ikut baris; tidak ada pembersihan terpisah. |
| Tes yang menyisipkan langsung ke `usage_calls` (`test_style_stats.py`, `test_usage_calls.py`) | Tetap lulus karena default `none`. |
| `model_usage` (agregat lama per model) | Di luar lingkup; ADR menyatakan `usage_calls` satu-satunya sumber biaya (KI-2). |

Uji migrasi (25.4): pada salinan database, bukan `%APPDATA%\Works\works.db`, dengan `WORKS_DATA_DIR` terisolasi: kolom ada, baris lama sesuai backfill, `INSERT` dengan nilai di luar daftar ditolak, `record()` lama menghasilkan `none`.

## 5. Opsi alternatif (singkat; tidak dipilih)
| Opsi | Catatan |
|---|---|
| A (disetujui) kolom `TEXT NOT NULL DEFAULT 'none'` + CHECK | Sesuai D-5; satu migrasi; bentuk paling sederhana. |
| B tanpa CHECK | Lebih mudah menambah sumber baru (tanpa membangun ulang tabel), tetapi tanpa penjaga basis data. SQLite tidak bisa mengubah CHECK tanpa membangun ulang tabel; menambah sumber ke-4 nanti butuh migrasi tabel. Pilih B bila sumber baru diperkirakan sering. |
| C kolom nullable (`NULL` = tak diketahui) | Membedakan "tak diketahui" (baris lama) dari "memang tanpa harga" (`none`). Lebih jujur, tetapi pembaca harus menangani NULL dan ADR sudah menetapkan `none`. |
| D tabel samping `usage_call_price` (pola `usage_call_style`) | Tidak perlu: hanya satu bidang, hubungan 1:1 menambah join tanpa manfaat. |

## 6. Keputusan
Opsi A dengan backfill `manual` (§2), tanpa indeks, nomor `0079`, CHECK dipertahankan (§8).

## 7. Rancangan `app_settings` (pilihan per model, tanpa tabel baru)
Diputuskan pemilik 2026-11-19 (ADR §9.4). Tanpa migrasi: tabel `app_settings (key, value, updated_at)` sudah ada (0012).
- Kunci: `catalog_price_source:<provider_id>:<model_id>`. Nilai: JSON string `"manual"` | `"openrouter"` | `"models_dev"`, sama dengan kolom `price_source` (kecuali `none`).
- Penguraian: `model_id` boleh memuat `:` dan `/` (id OpenRouter), jadi pisahkan dengan `split(":", 2)` dari kiri; `provider_id` tidak memuat `:`.
- Aturan efektif: pilihan pemilik bila ada dan sumbernya punya entri untuk model itu; bila tidak ada pilihan: OpenRouter untuk provider OpenRouter, selain itu models.dev; harga manual yang terisi di `provider_models` selalu menang dan tidak ditimpa. Pilihan yang sumbernya hilang (mis. cache OpenRouter terhapus) jatuh ke aturan bawaan, bukan galat.
- Tulis/hapus: set lewat endpoint providers (25.4) dengan upsert yang sama seperti `store/app_settings.py`; memilih "bawaan" menghapus kunci; menghapus model atau provider menghapus kuncinya (25.4 harus membersihkan, agar tidak ada kunci yatim).
- Aman terhadap pembaca lama: `get_settings()` hanya memuat kunci di `DEFAULTS`, jadi kunci per model tidak bocor ke `GET` pengaturan umum.
- Baca saat panggilan oleh `provider_router`, sehingga `usage_calls.price_source` mencerminkan pilihan saat itu.
- Ikut cadangan database; harga katalog tidak ditulis ke `provider_models` (D-4).

## 8. Keputusan pemilik (2026-11-26)
1. Skema opsi A, migrasi `0079`: `ALTER TABLE usage_calls ADD COLUMN price_source TEXT NOT NULL DEFAULT 'none' CHECK (price_source IN ('manual','models_dev','openrouter','none'))`, tanpa indeks.
2. Backfill: `manual` untuk baris `engine = 'works' AND cost_usd IS NOT NULL`, sisanya `none`.
3. CHECK dipertahankan (tiga sumber sesuai ADR).
4. 25.4 hanya mencatat `price_source`; tidak menampilkannya per panggilan.
