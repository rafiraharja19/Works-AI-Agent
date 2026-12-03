# 26.1 Hook tidak mengubah argumen diam-diam
- Status: menunggu pemilik
- Diperbarui: 2026-12-03 (sesi clever-elion-b79348, Sonnet)
- Branch / worktree: claude/fase-26-1-hook-argumen-5edb1c di .claude/worktrees/clever-elion-b79348
- Langkah terakhir selesai: audit mini jalur hook sampai eksekusi (baca kode; belum ada perubahan kode, belum ada test dijalankan)
- Langkah berikutnya: implementasi sesuai pilihan A atau B di bawah
- Menunggu: keputusan main chat / pemilik
- Rencana disetujui: docs/design/rencana-fase-25-34.md §5 Fase 26, baris 26.1
- Bahan: bagian Catatan di berkas ini
- Aturan khusus alur: 🔒 tinjauan keamanan pemilik sebelum merge

## Catatan

### Temuan audit
1. Hook tidak bisa mengubah argumen. `tool_hooks.before(tool, args)` (`services/agent/tool_hooks.py:296`) hanya mengembalikan `proceed` / `ask` / `block`. Skrip menerima salinan JSON lewat stdin (`_payload`, baris 211). `parse_decision` (baris 224) hanya membaca `decision` dan `reason`; `updatedInput` atau field lain diabaikan.
2. Hook plugin (`plugin_extras.read_hooks`, `plugin_store.py:396`) menjadi baris `tool_hooks` biasa, jadi mesinnya sama. `substitute` hanya mengisi `${CLAUDE_PLUGIN_ROOT}` pada argv hook, bukan argumen tool.
3. Satu-satunya pemanggil `before`/`after`: `chat_pipeline/helpers.py:59-76` (dipakai chat, resume, subagen, dan Retry). Penulisan ulang nama/argumen di sana hanya membuka `dispatch_action` MCP ke tool asli, sebelum hook dan kartu; bukan oleh skrip.
4. Kartu ke eksekusi: argumen disimpan di `approval` pada state jeda, lalu `run_approval` → `_execute_approved` (`tools_local.py:913`, `:832`) memakai objek itu. Hook tidak dijalankan lagi sesudah persetujuan (`_run_gated` memanggil `_dispatch_any_tool_call` langsung).
5. Invarian ini sudah ditulis di docstring `tool_hooks.py` dan `services/agent/docs/tools-and-permissions.md:172`.

Batas yang perlu diketahui: skrip hook berjalan dengan hak pengguna lokal, jadi secara teknis bisa menulis ke `works.db` atau ke berkas yang dirujuk argumen. Pratinjau kartu juga dipotong pada `PREVIEW_CHARS`. Keduanya bukan perubahan argumen lewat jalur hook.

### Keputusan yang diminta
- A (rekomendasi): pertahankan larangan. 26.1 = test yang membuktikan keluaran hook tidak mengubah argumen, ditambah sidik argumen saat kartu dibuat yang diperiksa saat eksekusi (`hook_changed_after_approval`). Tanpa baris "Changed by script" dan tanpa audit sebelum/sesudah, karena tidak akan pernah terpicu. Sidik tidak menahan penyerang yang menulis langsung ke `works.db` dan menghitung ulang sidiknya.
- B: beri hook kemampuan baru mengubah argumen (mis. `updatedInput`), dengan audit tersamar, baris di kartu, dan kunci argumen. Ini membalik prinsip 15.5-h "hanya bisa memperketat", memberi hak baru juga pada hook plugin, dan baris kartu belum diatur mockup.
