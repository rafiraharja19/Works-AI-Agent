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

## Tinjauan akhir (2026-12-31, peninjau baru)

`securitymaxxing:diff` atas `git diff origin/main...HEAD` selesai. Dua temuan, keduanya diperbaiki; tesnya gagal sebelum perbaikan.

1. `dispatch_mcp_tool_call` membaca `classify` lagi: server yang berubah menjadi hanya-baca di sela dua pembacaan menjalankan tool tanpa kartu. Sekarang jalur otomatis mati di bawah gerbang mesin CLI (`mcp_manager.py`).
2. Hasil web, MCP, dan skill lewat listener tidak terlihat oleh gerbang tool bawaan CLI bila giliran sudah memuat teks mesin (berlaku sejak 37.4 untuk web dan skill). Sumber selain `cli_engine` kini dicatat terpisah (`run_context.outside_beside_engine`).

`secret_targets` selalu kosong untuk nama tool MCP, jadi `tool_has_own_approval` tidak pernah meloloskan tool MCP tanpa kartu.

| Syarat | Tes (`test_cli_catalog.py`) |
|---|---|
| `find`, `find_skill`, `use_tool` terdaftar; `open` tidak | `ListTests.test_catalog_tools_are_listed_and_mcp_tools_are_not` |
| `use_tool` diurai sebelum semua pemeriksaan | `UseToolTests.test_the_target_rules_apply_to_a_built_in_tool` |
| Terkunci, bersarang, ambigu, alias, huruf besar, katalog malas ditolak | `UseToolTests.test_nested_locked_ambiguous_browser_and_unknown_names_are_refused`, `NegativeTests.test_aliases_capitals_and_nesting_do_not_reach_a_tool`, `NegativeTests.test_the_lazy_mcp_catalog_opens_no_second_door` |
| Tool pihak ketiga selalu berkartu, tanpa izin sesi; kartu dan audit menyebut tool tujuan | `UseToolTests.test_a_third_party_tool_always_waits_for_a_card_that_names_it`, `NegativeTests.test_an_mcp_name_is_never_a_secret_target_and_still_gets_a_card`, `NegativeTests.test_a_server_that_turns_automatic_between_the_two_checks_still_gets_a_card` |
| `find` tidak menampilkan yang tidak bisa dipanggil | `FindTests` (dua tes) |
| Bot dengan larangan | `BotAndPlanTests.test_a_bot_sees_and_runs_only_what_its_policy_allows`, `NegativeTests.test_a_bot_without_the_server_gets_nothing` |
| Plan | `BotAndPlanTests.test_plan_mode_hides_and_refuses_a_writing_tool` |
| Hard Stop, giliran selesai | `NegativeTests.test_hard_stop_and_a_finished_turn_run_nothing` |
| Hasil tool luar dihitung sebagai isi luar | `NegativeTests.test_an_mcp_result_counts_as_outside_content_for_the_cli_own_tools` |
| `memory_save` (chat biasa tidak disentuh: perubahan hanya di `works_mcp.py`) | `UseToolTests.test_a_memory_cut_off_on_the_card_waits_even_before_the_engine_says_anything` |
| Mesin tidak terdaftar | `test_cli_engine.py::test_application_registry_ships_empty` |
| Tanpa migrasi | diff tidak menyentuh `store/` |

Tidak diperiksa: CLI Claude sungguhan, Codex, Electron, suite penuh lokal (diserahkan ke CI), kait buatan pemilik (`tool_hooks`) bersama `use_tool`.
