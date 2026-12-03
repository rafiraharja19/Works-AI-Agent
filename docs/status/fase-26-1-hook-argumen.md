# 26.1 Hook tidak mengubah argumen diam-diam
- Status: menunggu pemilik
- Diperbarui: 2026-12-03 (sesi clever-elion-b79348, Sonnet)
- Branch / worktree: claude/fase-26-1-hook-argumen-5edb1c di .claude/worktrees/clever-elion-b79348
- Langkah terakhir selesai: implementasi, test, securitymaxxing:diff; PR "26.1 Hook tidak mengubah argumen diam-diam" dibuka. Suite penuh lokal 5591 test: 1 gagal (test kartu yang dipalsukan, perlu sidik ikut dipalsukan); sesudah diperbaiki, modul itu, test_tool_hooks, dan test_plugin_extras diulang 0 gagal; suite penuh ulang diserahkan ke CI
- Langkah berikutnya: tinjauan keamanan pemilik atas PR; jangan merge dari sesi ini
- Menunggu: tinjauan keamanan pemilik, izin merge, dan `ci-ok` hijau
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 Fase 26, baris 26.1 (dengan penyimpangan di bawah)
- Bahan: bagian Catatan di berkas ini
- Aturan khusus alur: 🔒 tinjauan keamanan pemilik sebelum merge; jangan merge dari sesi ini

## Catatan

### Keputusan pemilik: opsi A, larangan dipertahankan
Dijawab pemilik di main chat 2026-12-03: "A: Pertahankan larangan (Recommended)".

Penyimpangan dari baris 26.1 rencana: tidak ada baris kartu "Changed by script <nama>", tidak ada audit sebelum/sesudah, dan tidak ada perubahan UI, karena hook tidak bisa mengubah argumen. Pembaruan baris rencana dikerjakan main chat.

### Temuan audit
1. Hook tidak bisa mengubah argumen. `tool_hooks.before(tool, args)` hanya mengembalikan `proceed` / `ask` / `block`. Skrip menerima salinan JSON lewat stdin; `parse_decision` hanya membaca `decision` dan `reason`.
2. Hook plugin menjadi baris `tool_hooks` biasa. `substitute` hanya mengisi `${CLAUDE_PLUGIN_ROOT}` pada argv hook.
3. Satu-satunya pemanggil `before`/`after`: `chat_pipeline/helpers.py` (chat, resume, subagen, Retry).
4. Hook tidak dijalankan lagi sesudah persetujuan.

### Yang dikerjakan
- `tools_local.request_approval` menyimpan `args_sha`; `tools_local.run_approval` menolak `hook_changed_after_approval` bila tidak cocok atau tidak ada, sebelum audit "approved" dan sebelum izin sesi.
- Kartu yang masih menunggu saat aplikasi diperbarui tidak punya sidik, jadi ditolak dan harus diminta ulang.
- `propose_plan` tidak lewat `run_approval` (tidak menjalankan tool), jadi tidak disidik.

### Hasil securitymaxxing:diff (2026-12-03)
Cakupan: diff terhadap HEAD, pemanggil `run_approval` (3) dan `_execute_approved`. Verdict: aman di-merge dengan catatan. Tidak ada temuan yang memblokir. Tidak ada entri baru, rahasia, dependensi, atau pemeriksaan yang dihapus.

Catatan tidak memblokir (batas, keparahan rendah):
- Sidik tidak berkunci. Proses dengan hak pengguna lokal (termasuk skrip hook) yang menulis `works.db` bisa menghitung ulang sidik.
- Sidik mengikat nama tool dan argumen, bukan isi berkas yang dirujuk argumen.
- Pratinjau kartu dipotong pada `PREVIEW_CHARS` (perilaku lama).
