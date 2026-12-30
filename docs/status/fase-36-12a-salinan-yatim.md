# 36.12a 🔒 Salinan tugas yatim dan folder sementara
- Status: menunggu pemilik
- Diperbarui: 2026-12-30 05:35 WIB (sesi 1c94c81f, claude-sonnet-5-6)
- Branch / worktree: salinan-yatim di D:\Works-AI-Agent\kartu-berkas-rahasia
- Langkah terakhir selesai: implementasi, tes terfokus, tinjauan `securitymaxxing:diff`
- Langkah berikutnya: PR ke main, `ci-ok`, persetujuan pemilik (worker tidak merge)
- Menunggu: keputusan pemilik (PR 🔒)
- Rencana disetujui: docs/design/rencana-storage.md (baris 36.12a)

## Catatan

### Yang berubah
- Retensi tidak menghapus catatan `agent_runs` selama salinannya ada atau tidak bisa dipastikan hilang.
- Salinan yatim (tanpa catatan, lebih dari sehari, cabang cocok dengan nama folder) dibuatkan catatan lagi (`interrupted`, `error_kind = orphan`) dan tidak dihitung pada batas 8. Pemilik menghapusnya lewat tombol yang sudah ada. **Tidak ada salinan yang dihapus otomatis.**
- `worktrees.remove` melepas symlink/junction di dalam salinan sebelum `git worktree remove --force`.
- Penyapu TEMP mencakup semua awalan `works-*` milik aplikasi, melewati tautan, dan mengganti nama entri dulu (gagal bila dipakai proses hidup; hanya satu penyapu yang menang).
- Tanpa perubahan skema, tanpa perubahan UI (tidak ada screenshot).

### Verifikasi (lokal)
- Merah sebelum perbaikan: `test_orphan_copies` 12 tes, 9 gagal, 2 galat.
- Hijau lewat `run_offline_tests.py -k`: orphan_copies 12, retention 11, worktrees 29, coding_agent 52, agent_runs_api 5, external_agents_api 6, docs_sync 4, repo_hygiene 10, route_inventory 3, checkpoints 16, data_sisa_21_7_9 16, usage 40, audit_35_9 17.
- Suite penuh: diserahkan ke CI.
- CI pertama (834611e07): 2 gagal, `test_import_cycles` (dua impor di dalam fungsi di `store/agent_runs.py`) dan `test_agent_runs.FeedTests` (repo palsu dianggap belum pasti). Diperbaiki; lokal import_cycles 3, agent_runs 12, activity 22, orphan_copies 12, retention 11, coding_agent 52 hijau.

### Tidak disapu aplikasi (dicatat saja)
- Awalan milik pengujian dan skrip manual, mis. `works-test-data-`, `works-offline-tests-`, `works-live-*`, `works-audit-*`, `works-gerbang-`.
- Berkas sementara tanpa awalan `works-` (`chat_pipeline/files.py`): asalnya tidak bisa dipastikan.

### Batasan
- Daftar run di UI berbatas 50: catatan lama yang dipertahankan bisa berada di luar daftar bila ada lebih dari 50 run yang lebih baru.
- Di luar Windows, penggantian nama tidak mendeteksi folder yang sedang dipakai (`shortcut:` di `store/retention.py`).
- Catatan milik repo yang dihapus permanen tetap disimpan (tidak bisa dibedakan dari drive yang dicabut).
- Salinan milik instalasi Works lain (mis. data dir pengembangan) pada repo yang sama akan tampak sebagai yatim di sini; penghapusannya tetap hanya atas klik pemilik.
