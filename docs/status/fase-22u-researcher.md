# Fase 22U: pecah Researcher (backend + migrasi)
- Status: selesai
- Langkah terakhir selesai: PR #709 merge ke main (2026-11-19)
- Diperbarui: 2026-11-19 (sesi fase-22u-pecah-researcher, Sonnet)
- Branch: claude/fase-22u-pecah-researcher-2442d0
- Rencana: `docs/status/fase-22u-panes-b.md` (keputusan pemilik 2026-11-19), `docs/design/audit-subagents-ringkas.md` §5
- Langkah berikutnya: tunggu `ci-ok`, lalu merge oleh main chat (izin pemilik)

## Hasil
- `store/subagents.py`: `peneliti` = **Web researcher** (`web_search`, `calculate`); `peneliti-lokal` = **Local researcher** (`read_file`, `list_dir`, `memory_search`), ikon `folder`/`blue`. Deskripsi mengikuti mockup; instruksi Inggris.
- Migrasi `_split_researcher()` (dipanggil `ensure_defaults()`), **tanpa kolom/migrasi skema baru**: "belum disunting" = semua kolom baris `peneliti` sama persis dengan nilai bawaan lama (`_LEGACY_RESEARCHER`). Sekali jalan, penandanya baris `researcher_split_done` di `subagent_settings` (pola sama dengan `defaults_seeded`). Belum disunting: diubah + `peneliti-lokal` ditambah. Sudah disunting: tidak disentuh, `peneliti-lokal` tetap ditambah. DB baru: dua profil langsung, penanda ikut diset. `reset_defaults()` memulihkan keduanya.
- **Catatan untuk pemilik:** profil `peneliti` hasil impor `profil-subagen-final.json` (punya skill) tidak cocok dengan nilai lama, jadi dianggap disunting dan tetap berisi campuran web + baca lokal (peringatan tetap muncul pada baris itu). Itu perilaku yang diminta; ubah manual atau tekan reset bila mau.
- Tes diperbarui: `test_subagents` (+3 tes: migrasi belum disunting + idempoten, sudah disunting, tanpa risky mix pada bawaan), `test_subagent_profiles_203`, `test_subagent_proposals`, `test_subagent_waiting`. Lulus: itu, `test_audit_export`, `test_b3_data`, `test_capabilities_overview`, `test_integration_5_7`, `test_subagent_identity`, `test_skill_budget`, `test_docs_sync`, `test_route_inventory` (tanpa perubahan rute). `test_catalog` lulus (galat ProxyError advisori = tanpa jaringan, di luar tes).
- Electron (data sementara, slot-1, sudah dihapus): pane Subagents menampilkan Web researcher (default) dan Local researcher, tanpa "risky tool mix", terang + gelap. Bukti: `docs/status/komparasi/bukti/22u-researcher/`. Catatan: UI memakai `apps/ui/dist` checkout utama (lama); daftar profil datang dari backend cabang ini.
- Audit `securitymaxxing:llm` singkat (tool mix): Web researcher tidak punya tool baca lokal, Local researcher tidak punya tool keluar, jadi jalur "baca berkas lalu bocor lewat kata kunci pencarian" tertutup di profil bawaan. Sisa risiko: (1) agent utama punya kedua kelompok tool, tetapi hasil subagen diperlakukan sebagai data tak tepercaya (aturan tetap di prompt, `test_subagent_waiting`); (2) pemilik masih boleh membuat campuran sendiri, hanya diberi peringatan (disengaja); (3) `peneliti` yang sudah disunting tetap seperti semula.
- Tidak diubah: `catalog/curated.json` (`suggested_profiles: ["peneliti"]` untuk skill cuaca/arXiv tetap sah, keduanya web); `profil-subagen-*.json` (fixture impor pemilik); `docs/uji-kapabilitas.md` (id tetap).
