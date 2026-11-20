# 22.3-d0 Mockup dashboard gaya
- Status: PR 726 dibuka; skema disetujui pemilik; menunggu merge main chat
- Diperbarui: 2026-11-20 (sesi worktree, Sonnet)
- Branch / worktree: claude/fase-22-3d0-mockup-dashboard-8b3a92 di D:\VSCode\Works-AI-Agent\.claude\worktrees\fase-22-3d0-mockup-dashboard-8b3a92
- Langkah terakhir selesai: mockup dirapikan ke pilihan pemilik (chip level saja, baris di atas composer, popover 380, Answer dulu, baris angka, lencana Estimated); skema disetujui dan ditulis final
- Langkah berikutnya: merge oleh main chat, lalu 22.3-d dan 22.3-e
- Menunggu: merge PR 726 oleh main chat (izin pemilik)
- Rencana disetujui: docs/design/rencana-fase-22.md (baris 22.3-d0)

## Catatan
- Hanya dokumen: `mockup-fase-22.html` dan berkas ini. Tanpa kode, tanpa migrasi.
- Nomor migrasi kosong berikutnya di `origin/main` (2026-11-20): **0078** (terakhir 0077_tool_checkpoints). PR lain yang belum merge bisa merebutnya; periksa ulang saat 22.3-d dimulai.
- Angka hemat Terse terhadap Brief masih terbuka (22.3-c): mockup memakai angka contoh dan punya keadaan "perkiraan belum ada".

## Skema 22.3-d: DISETUJUI pemilik 2026-11-20 (apa adanya; `level_known` dipakai, statistik hanya menghitung `level_known=1`, baris lama dikeluarkan). Tetap bukan kode di PR ini
Keputusan pemilik 2026-11-20: tabel terpisah terhubung ke `usage_calls`, kolom level NOT NULL, backfill nilai bawaan, tambah kolom berguna. Nomor migrasi: **0078** (terakhir di `origin/main`: 0077_tool_checkpoints; periksa ulang saat 22.3-d dimulai).

```sql
-- 0078_usage_call_style.sql (disetujui)
CREATE TABLE usage_call_style (
  usage_call_id     INTEGER PRIMARY KEY REFERENCES usage_calls(id) ON DELETE CASCADE,
  response_length   TEXT    NOT NULL DEFAULT 'standard' CHECK (response_length IN ('terse','brief','standard','detailed')),
  coding_rules      TEXT    NOT NULL DEFAULT 'off'      CHECK (coding_rules IN ('off','lite','full','ultra')),
  high_risk_skipped INTEGER NOT NULL DEFAULT 0 CHECK (high_risk_skipped IN (0,1)),
  rules_applied     INTEGER NOT NULL DEFAULT 0 CHECK (rules_applied IN (0,1)),
  level_known       INTEGER NOT NULL DEFAULT 1 CHECK (level_known IN (0,1))
);
-- Backfill: semua baris lama jadi ('standard','off'), tidak dikenal.
INSERT INTO usage_call_style (usage_call_id, level_known)
SELECT id, 0 FROM usage_calls;
```

**Kolom (satu baris alasan):**
- `usage_call_id` PK + FK CASCADE: relasi 1:1; `retention.py` menghapus `usage_calls` per hari dan baris gaya ikut hilang. `foreign_keys=ON` sudah dipasang `store/db.py:185`, `maintenance.py`.
- `response_length`, `coding_rules` NOT NULL (keputusan pemilik): level pengaturan saat panggilan.
- `high_risk_skipped`: blok Terse tidak dipasang (aksi berisiko / dokumen tersimpan), jadi panggilan berlabel `terse` bukan sampel Terse sungguhan.
- `rules_applied`: blok Coding rules hanya dipasang bila `caps.local_tools` dan bukan side chat (22.3-b); tanpa ini level `full` yang tidak terpasang ikut mencemari rata-rata.
- `level_known` (disetujui pemilik): 0 = baris backfill; 22.3-d bisa mengecualikannya dari baseline.
- **Tidak ditambah `engine`**: sudah ada di `usage_calls.engine` ('works','claude_code','codex'); cukup JOIN. `terse_active` tidak disimpan: turunan (`response_length='terse' AND high_risk_skipped=0`).

**Indeks:** tidak ada tambahan. PK dipakai untuk JOIN; penyaringan hari/percakapan memakai `usage_calls_day_idx` dan `usage_calls_conversation_idx` yang sudah ada; kardinalitas level rendah (4 nilai), indeks tidak berguna.

**Backfill dan konsekuensi:** semua baris lama jadi `standard`/`off`. Untuk `coding_rules` itu benar (fitur baru ada sejak 22.3-b). Untuk `response_length` baris sejak 22.3-a (Brief/Detailed bisa sudah dipakai) salah-label sebagai Standard. Karena itu data lama ikut terhitung sebagai Standard/off bila `level_known` tidak dipakai; dengan `level_known=0` dikecualikan dari rata-rata per level. Baseline hemat (Brief untuk Terse, `off` untuk Coding rules) hanya memakai `level_known=1` agar baris lama tidak membengkokkan baseline `off`.

**Dampak ke rumus 22.3-d:**
- Gabung: `usage_calls u JOIN usage_call_style s ON s.usage_call_id = u.id WHERE s.level_known = 1`.
- Level efektif Answer: `response_length`, kecuali `terse` dengan `high_risk_skipped=1` (dikeluarkan dari kelompok Terse).
- Level efektif Coding: `CASE WHEN rules_applied=1 THEN coding_rules ELSE 'off' END`.
- Rata-rata token keluaran per giliran: `SUM(u.output_tokens) / COUNT(DISTINCT conversation_id||':'||turn_no)` per level dan jendela (percakapan ini, 7 hari UTC).
- Biaya hemat hanya `u.engine='works'` dan `cost_usd`/harga diketahui; selain itu `null`.
- `store/usage_calls.record()` menulis baris gaya di transaksi yang sama, tidak pernah melempar (sama dengan perilaku sekarang).
- Tes tambahan 22.3-d: backfill (baris lama = standard/off/level_known 0), CASCADE saat retensi, `test_migration_upgrade.py`.
