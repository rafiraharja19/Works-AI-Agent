# Analisis celah tool: Hermes vs Works (gelombang 3a)

Status: **menunggu tinjauan pemilik** (tidak ada kode). Tanggal data: 2026-10-30, Works 1.9.4, Hermes lokal di `D:\AI\Hermes\hermes-agent` (dibaca hanya-baca; tidak membuka `auth.json`, `config.yaml`, `.env`). Rencana: [checkpoint-2026-10-30-gelombang-3.md](../checkpoint-2026-10-30-gelombang-3.md) bagian 4. Dokumen pendamping: [audit-ekosistem.md](audit-ekosistem.md), [katalog-kurasi.md](katalog-kurasi.md).

## 1. Cara kerja dan cara mengulang
* **Hermes:** nama tool diambil dari semua pemanggilan `registry.register(name=...)` di `tools/**` (AST, 48 nama), daftar `_HERMES_CORE_TOOLS` di `toolsets.py` (59 nama; sisanya `browser_*`, `ha_*`, `kanban_*` terdaftar lewat pola lain), dan toolset opt-in (`x_search`, `video_gen`, `feishu_*`, `yb_*`). Tool Python Hermes **tidak bisa diimpor** ke Works (runtime, izin, dan format hasil berbeda); pilihan realistis hanya: sudah ada / skill / server MCP / tool buatan / tidak diadopsi.
* **Works:** `services/agent/tool_registry.py` (13 dapat dipilih subagen, 21 terkunci, 22 tidak ditawarkan, 2 dicadangkan), plugin Playwright (tool `browser_*` dari server MCP), tool MCP dari katalog, `create_tool`.
* Daftar nama Hermes dapat dihasilkan ulang dengan skrip AST singkat atas `tools/` (lihat bagian 6); jumlah di dokumen ini harus sama dengan hasilnya.

## 2. Ringkasan
| Klasifikasi | Isi |
|---|---|
| Sudah ada di Works | berkas, shell/proses, web, memori, sesi, skill, todo, tanya pengguna, jadwal, delegasi, eksekusi kode, TTS, vision, browser dasar, brankas (sebagian) |
| Skill | analisis video (`video_analyze`), X (`x_search` lewat skill `xurl`) |
| Server MCP | Home Assistant (`ha_*`); pencarian (Brave/Exa) dan transkrip YouTube dari item adaptasi checkpoint |
| Butuh tool buatan | **tidak ada yang mendesak**: tidak ada celah yang tidak bisa ditutup skill atau MCP |
| Tidak diadopsi | GUI desktop Hermes (12 tool), `kanban_*` (14), `feishu_*` (5), `yb_*` (5), `computer_use` (Fase 17), `manage_connections`/`manage_catalog` (invarian), `video_generate`/`xai_video_*`, `browser_cdp`/`browser_exec` |

**Kesimpulan utama:** tidak ada celah yang *memaksa* tool buatan (`kind: tool`). Karena itu usulan 3b: **tidak membuat jalur `kind: tool` di manifes**; celah ditutup dengan skill dan server MCP lewat prosedur gelombang yang ada. Ini menghindari pertanyaan "persetujuan otomatis vs supervisor" sama sekali. Bila pemilik tetap menginginkan tool dari manifes, ADR dulu (bagian 5).

## 3. Tabel per toolset Hermes
`Izin Works` = tingkat yang disarankan bila ditutup; semuanya tetap lewat kartu sesuai `approval_policy`.

### 3.1 Berkas, shell, web, memori (inti)
| Tool Hermes | Padanan di Works | Klasifikasi |
|---|---|---|
| `read_file`, `write_file`, `patch`, `search_files` | `read_file`, `list_dir`, `search_files`, `write_file`, `edit`, `apply_patch`, `move_files` (folder izin + checkpoint) | Sudah ada |
| `terminal`, `process_manage` | `run_shell`, `process_manage`, `read_shell_output` (kartu) | Sudah ada |
| `web_search`, `web_extract` | `web_search`, `web_extract` | Sudah ada |
| `memory` | `memory_save`, `memory_search`, `about_me_update` | Sudah ada |
| `session_search` | `session_search` | Sudah ada |
| `skills_list`, `skill_view`, `skill_manage` | `use_skill`, `find_skill`, `capabilities_overview`; `create/update/delete_skill` lewat supervisor | Sudah ada (pengelolaan skill sengaja lewat antrean supervisor, bukan langsung) |
| `todo_list` | `todo` | Sudah ada |
| `clarify` | `ask_user_question` | Sudah ada |
| `cronjob_manage` | `schedule_manage` + pengingat pribadi | Sudah ada |
| `delegate_task` | `delegate` (subagen), `coding_agent` | Sudah ada |
| `execute_code` | `execute_code` (Docker, jaringan mati, RPC baca-saja) | Sudah ada (Works lebih ketat) |
| `text_to_speech` | `text_to_speech` | Sudah ada |

### 3.2 Browser dan kredensial
| Tool Hermes | Padanan | Klasifikasi |
|---|---|---|
| `browser_navigate/snapshot/click/type/scroll/back/press/get_images/console/vision` | Server MCP Playwright (plugin bawaan; nama tool sama) + `browser_manage` | Sudah ada |
| `browser_vault_list/unlock/fill/save_login/enter_code` | `vault_list`, `vault_fill` (kartu); `unlock` tidak perlu (master key di Credential Manager) | Sudah ada sebagian: `save_login` dan `enter_code` (TOTP) tidak ada. **Celah kecil**, jangan diadopsi sebagai tool agent: menyimpan kredensial adalah aksi pemilik (Settings > Browser & vault) |
| `browser_cdp`, `browser_dialog`, `browser_exec` | Playwright MCP `browser_handle_dialog`/`browser_evaluate` (evaluate **selalu kartu**) | Tidak diadopsi: CDP mentah melewati daftar situs |

### 3.3 Media
| Tool Hermes | Padanan | Klasifikasi |
|---|---|---|
| `vision_analyze` | `view_image` + model multimodal | Sudah ada |
| `image_generate` | Rute chat gambar (bukan tool agent); bergantung kuota gambar penyedia (Gemini sempat 429 pada uji Fase 16) | Sudah ada (bentuk berbeda) |
| `video_analyze` | Tidak ada tool; Gemini menerima video sebagai lampiran | **Skill** (alur "ringkas video" memakai `ffmpeg` + `view_image`) bila diminta pemilik |
| `video_generate`, `xai_video_edit/extend` | Tidak ada | Tidak diadopsi (biaya, kunci xAI) |

### 3.4 Integrasi
| Tool Hermes | Padanan | Klasifikasi |
|---|---|---|
| `ha_list_entities/get_state/list_services/call_service` | Tidak ada | **Server MCP** (Home Assistant MCP, kandidat `hass-mcp`; `call_service` selalu kartu). Butuh token HA milik pemilik |
| `x_search` | Tidak ada | **Skill** (`xurl` OpenClaw); butuh kredensial X, tier 2 |
| `manage_connections`, `manage_catalog` | Knowledge > Catalog (UI pemilik) | Tidak diadopsi sebagai tool agent: **invarian** (agent tidak boleh memasang atau menyetujui) |
| `feishu_*` (5), `yb_*` (5) | Tidak ada | Tidak diadopsi (platform Cina, di luar kebutuhan) |
| `kanban_*` (14) | Tidak ada | Tidak diadopsi sekarang (kanban multi-agent = Fase 17 dengan ADR) |
| `computer_use` | Tidak ada | Tidak diadopsi (Fase 17, ADR + persetujuan) |

### 3.5 GUI desktop Hermes (`desktop_ui`, `project`)
`annotate_preview`, `apply_layout`, `close_terminal`, `desktop_preview`, `desktop_project`, `drive_preview`, `focus_pane`, `gui_tour`, `react_to_message`, `read_terminal`, `read_window_below`, `show_tip`: mengendalikan antarmuka Hermes sendiri. **Tidak diadopsi** (UI Works punya model sendiri; panel terminal/preview = Fase 17).

## 4. Item adaptasi dari checkpoint (bagian 4.3) dipetakan ke baris di atas
| Item | Jalur | Tool/izin yang terkait | Catatan 3b |
|---|---|---|---|
| Skill OpenClaw Tier 1: github, gh-issues, notion, obsidian, trello, summarize, healthcheck, nano-pdf | Skill | `run_shell` (kartu), CLI pihak ketiga (`gh`, `summarize`, `nano-pdf`) | Periksa prasyarat Windows; yang butuh CLI mengikuti pola `requires.bins` |
| Skill Hermes butuh program tambahan: codebase-inspection (`pygount`), obsidian (vault), github, spike, dogfood | Skill | idem | `pygount` lewat `uvx`/pip; vault butuh jalur pemilik di folder izin |
| `grounded-citations`, `blocked-page-recovery` | Skill + adaptasi | skrip bergantung folder data Hermes | Tinjau skrip; ganti jalur data; tolak bila tak bisa dinetralkan |
| Skill Anthropic berlisensi per skill (canvas-design, theme-factory, algorithmic-art, web-artifacts-builder) | Skill | tanpa tool khusus | Baca `LICENSE.txt` tiap skill; hanya yang Apache-2.0/MIT |
| MCP lokal berkunci: Brave Search, Exa, YouTube transcript | Server MCP | tool baca (`read_tools` ditinjau) | Kunci lewat `mcp_secrets`, nama env tidak boleh menunjuk rahasia Works |
| Home Assistant (`hass-mcp`), OpenHue | Server MCP / skill | `ha_call_service` setara: kartu | Token HA/Hue milik pemilik; jaringan lokal → risiko `medium` |

## 5. Pertanyaan untuk pemilik
1. **Setuju tanpa `kind: tool` di manifes** (rekomendasi)? Bila pemilik tetap ingin tool buatan dari manifes, ADR singkat wajib: tool masuk **antrean supervisor manual saja** (gerbang, tes kontainer, penilai, kartu), **tidak** lewat persetujuan otomatis, karena kode tool dijalankan agent dan hash manifes tidak menggantikan penilai.
2. Prioritas 3b: (a) skill OpenClaw/Hermes yang butuh CLI, (b) MCP berkunci (Brave/Exa/YouTube), (c) Home Assistant + OpenHue, (d) skill Anthropic berlisensi per skill. Rekomendasi urutan: a → d → b → c.
3. `save_login`/TOTP brankas: tetap hanya di Settings (rekomendasi), atau tambahkan `vault_save` dengan kartu? Rekomendasi: tetap Settings.
4. 3c (batas nama plugin 15 karakter): angkat batas atau alias nama? Rekomendasi: angkat ke 32 dengan tes migrasi nama lama, supaya 5 plugin Anthropic yang tertolak masuk.

## 6. Mengulang inventaris
Skrip AST atas `D:\AI\Hermes\hermes-agent\tools` (kumpulkan argumen `name=` dari `registry.register(...)`) dan baca `_HERMES_CORE_TOOLS` di `toolsets.py`. Hasil 2026-10-30: 48 nama terdaftar langsung + 59 nama inti (kelebihan: `browser_*` 10, `ha_*` 4, `kanban_*` 14 terdaftar lewat modul sendiri) + 5 `feishu_*` + 5 `yb_*` + 2 `xai_video_*`.
