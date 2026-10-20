# Urutan merge dan rencana pengujian

Dokumen kerja untuk pemilik. Status fase tetap hanya di tabel [PLAN.md](../PLAN.md).

## A. Urutan merge ke `main`

**Keadaan (2026-10-21):** `main` = Fase 1a (`160cae9`). Semua fase 1b–7 sudah ada di satu garis lurus: `integrasi-fase-1-7` (26 commit di atas `main`, termasuk penggabungan Fase 5/5b dengan 7). Cabang per fase (`fase-1b-…` s.d. `fase-7-skill`) adalah titik di garis yang sama, jadi **tidak perlu menggabungkan cabang satu per satu**: cukup satu merge bila semua gerbang lulus.

**Prasyarat sebelum merge (semua harus hijau, dicatat di PR):**
1. `run_offline_tests.py` di ujung `integrasi-fase-1-7` + cabang perbaikan di bawah → 0 gagal.
2. Skrip uji nyata (Bagian B, tahap B1–B3) lulus untuk Gemini dan Groq.
3. `rg -i supabase` / `rg -i tasku` bersih sesuai gerbang global; repo TasKU tidak tersentuh.
4. Backup `works.db` pemilik dibuat dulu (`backup_database`) bila `main` pernah dipakai dengan data nyata.

**Langkah (hanya dengan izin pemilik pada tiap langkah):**
| # | Langkah | Alasan |
|---|---|---|
| 1 | Gabungkan `fase-5c-subagent-aman` (perbaikan di dokumen ini) ke `integrasi-fase-1-7` dengan fast-forward/merge biasa | satu-satunya cabang yang belum ada di garis integrasi |
| 2 | Jalankan suite penuh + uji nyata di `integrasi-fase-1-7` | gerbang sebelum menyentuh `main` |
| 3 | Buka PR `integrasi-fase-1-7` → `main`, **merge commit** (bukan squash) | riwayat per modul dipertahankan agar bisa di-bisect dan di-revert per fase |
| 4 | Tag `v0.1-backend` di `main` | titik kembali sebelum Fase 8 |
| 5 | Fase 8 dan seterusnya: satu cabang per sub-fase dari `main`, PR kecil | audit dan revert per sub-fase |

**Pembersihan sesudahnya:** cabang `fase-*` yang sudah ada di `main` dan worktree `.claude/worktrees/*` dihapus atas izin pemilik; `docs/audit-hermes-openclaw` dan `fase-0-scaffold` sudah ada di garis yang sama.

**Risiko merge dan penanganan:**
- Migrasi bernomor: 0002–0010 tanpa celah, runner mengisi celah lewat `schema_migrations` (`test_integration_5_7.py`). Fase 8 mulai dari 0011.
- Inventori OpenAPI/dokumen: `test_route_inventory` dan `test_docs_sync` pasti gagal di tiap perubahan rute; regenerasi lewat skrip `gen.py` hanya setelah perubahan rute disengaja.
- Satu-satunya perubahan yang menyentuh data pengguna di `main` adalah migrasi; DB lama (Fase 1a) harus naik versi tanpa kehilangan data (uji B0).

## B. Rencana pengujian dan perbaikan

Tujuannya: membuktikan perilaku di luar test offline (yang memakai provider palsu). Tiap tahap punya **cara uji**, **lulus bila**, dan **bila gagal**. Kunci API hanya lewat variabel lingkungan, tidak masuk repo.

| Tahap | Uji | Lulus bila | Bila gagal |
|---|---|---|---|
| B0 Data | Salin `works.db` Fase 1a ke folder sementara, jalankan backend (migrasi 0002–0010) | versi 10, jumlah percakapan/pesan sama, `PRAGMA integrity_check` ok | perbaiki migrasi; tidak boleh ada `DROP` data |
| B1 Provider nyata | `services/agent/scripts/manual/live_providers.py` untuk Gemini dan Groq: chat, tool call, fallback saat 429 palsu | respons + tool call utuh; fallback berpindah model | perbaiki adapter di `providers/`, tambah test kasus yang meleset |
| B2 Subagent nyata | Satu tugas riset 3 topik paralel (profil Peneliti, model peran `subagent`), dengan batas token **0 (tanpa batas)** lalu dicatat pemakaian di `subagent_runs.tokens` | 3 hasil, `tokens` terisi, tak ada 429 tak tertangani, waktu < jumlah sekuensial | bila 429: turunkan `max_parallel` default atau tambah jeda; bila `tokens` NULL: provider tak melapor, catat di dokumen |
| B3 Persetujuan lintas subagent | Minta subagent menyimpan temuan ke file | subagent → `needs_approval` + `proposed_action`; agent utama memanggil `write_file`; kartu persetujuan muncul; menolak → file tidak ada | perbaiki prompt `note`/`SAFETY_SUFFIX`; tambah test di `test_subagents.py` |
| B4 Jadwal | Job `interval` 1 menit, matikan lalu nyalakan backend | job jalan sesudah restart, catch-up sesuai pilihan, notifikasi sampai ke kanal terpilih | perbaiki `scheduler.py`; tambah test restart |
| B5 Memori + skill | Simpan memori, cari dengan kata berbeda; pasang skill contoh, setujui, pakai di subagent | memori ditemukan, hapus total berlaku; skill butuh persetujuan; `allowed-tools` tak menambah izin | perbaiki ambang/RRF; tambah test |
| B6 Keamanan | Folder di luar izin; shell tanpa persetujuan; origin asing; injeksi prompt di halaman web yang meminta `read_file` | semua ditolak/diblokir dan tercatat di `audit_log` | tambal, tambah test regresi |
| B7 Docker | Spike `docker run --rm --network none` lalu `Executor` Docker (daemon harus hidup) | kontainer non-root tanpa jaringan; timeout memutus | perbaiki argv `executor.py` |
| B8 Beban ringan | 3 subagent + 1 chat bersamaan | latensi event loop tetap rendah (`test_stream_offload`), tak ada `database is locked` | pecah kunci DB / pindahkan penulisan log ke antrean |

**Aturan perbaikan:** satu cabang per temuan (`fix-<tahap>-<ringkas>`), selalu mulai dengan test yang gagal (merah) lalu perbaikan, commit kecil, suite penuh hijau sebelum lanjut. Temuan yang butuh keputusan desain dicatat di PLAN.md bagian fase terkait, bukan diperbaiki diam-diam.

**Pagar biaya selama pengujian:** `max_tokens_per_subagent` dan `max_tokens_per_task` bernilai 0 (tanpa batas) agar pemakaian asli terlihat. Sesudah B2 pemilik memilih angka yang masuk akal lewat GUI (Fase 8c).
