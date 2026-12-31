# 37.4b: blok aturan Works dan katalog tool untuk mesin CLI 🔒

Branch `fase-37-4b-aturan-works` (dari `origin/main`). Mesin CLI tetap mati dan tidak didaftarkan. Tanpa migrasi.

## Hasil

- Blok aturan: `agent_context/delivery.py` (`engine_rules`) dan `agent_context/rules/transport/engine-*.md`. Claude: preset `claude_code` + `append`, dikirim setiap sesi dimulai.
- Works MCP mesin CLI: tambah `find`, `find_skill`, `use_tool` (`tool_registry.CLI_CATALOG`). Aturan lengkap: [security-model §21](../security-model.md).
- `memory_save` dari mesin CLI menandai gilirannya sendiri sebagai isi luar; sebelumnya baru tertandai setelah teks atau hasil tool pertama mesin terbaca.
- Sengaja tidak dibuka: `open` (panduan), server MCP browser, skill yang menunggu sambungan connector.
- Codex: tanpa kode (adapternya belum ada; 37.6 atau irisan yang menyebutnya).

## Uji nyata yang diusulkan (belum dijalankan, butuh izin pemilik)

Memakai kuota langganan. Model terkecil yang tersedia.

1. **Resume memakai blok rekaman:** sesi baru dengan penanda A di blok, tanya penandanya; tutup; resume sesi yang sama dengan penanda B, tanya lagi. Harapan: A. Sekitar 2 panggilan.
2. **Katalog:** satu giliran yang meminta model mencari lalu memanggil satu tool baca MCP tiruan lewat `use_tool`; kartu harus muncul. Sekitar 3 panggilan.

Bila uji 1 menjawab B, blok tetap sampai (hanya tidak direkam); klaim "resume tidak mengirim ulang" di dokumen yang perlu dibetulkan.

## Serah terima (2026-12-31, batas compact 3 tercapai)

Kode, tes, dan dokumen sudah di-commit dan di-push; `origin/main` sudah digabung tanpa konflik. Sisa:

1. Selesaikan tinjauan `securitymaxxing:diff` atas `git diff origin/main...HEAD` (bagian `services/agent`). Diff produksi dan jalur `lookup.resolve`, `lookup.dispatch`, `registry._behind_mcp_door`, `dispatch_mcp_tool_call`, `tool_has_own_approval` sudah dibaca.
2. Buka PR ke `main` (🔒, jangan merge), kawal sampai `ci-ok` hijau pada SHA terakhir.
3. Kirim `worker_done`.

Setelah merge `origin/main`, `test_docs_sync`, `test_route_inventory`, dan tes terfokus belum dijalankan ulang di lokal.

