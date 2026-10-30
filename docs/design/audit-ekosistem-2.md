# Audit ekosistem 2 dan profil subagen (20.1 ulang, 20.3 tahap A)

Status: **temuan dan daftar profil disetujui pemilik 2026-10-31** (tahap B sedang dirilis sebagai 1.9.6). Tanggal data: 2026-10-30, Works 1.9.5. Rencana: [PLAN.md](../PLAN.md) §7.6. Data mentah: [audit-ekosistem-2-data.md](audit-ekosistem-2-data.md). Draf profil yang bisa diimpor: [profil-subagen-draf.json](profil-subagen-draf.json). Audit pertama (ekosistem masih kosong): [audit-ekosistem.md](audit-ekosistem.md).

## 1. Cakupan dan batasan
* **Sumber:** manifes katalog (`services/agent/catalog/curated.json` + semua `*.json` di folder manifes pemilik) dan kode tool bawaan (`tool_registry`, `subagents.STATIC_TOOLS`, `tools_local.TIERS`, `approval_policy`). Skrip: `services/agent/scripts/manual/audit_manifest.py` (tanpa DB, tanpa jaringan, deterministik).
* **Belum terverifikasi:** status terpasang, server yang tersambung, nama tool MCP persis, nama skill terpasang (bisa berawalan bila bentrok), dan pemakaian. Penyebab: token API aplikasi acak per peluncuran, dan DB nyata tidak boleh dibaca dari luar (checkpoint §7). Semua ini dikunci di tahap B lewat tombol **Export capabilities** (rencana bagian 6).
* Ringkasan di manifes dipakai sebagai deskripsi; deskripsi `SKILL.md` asli bisa lebih panjang.

## 2. Peta kemampuan
**143 item manifes** (87 skill, 46 server MCP, 10 plugin) + plugin Playwright bawaan + **59 tool bawaan** (13 dapat dipilih subagen).

| Kategori | Skill | MCP | Plugin | Isi utama |
|---|---|---|---|---|
| Kode | 26 | 1 | 10 | debugging, review, TDD, keamanan, arsitektur, git; `ref-git`; plugin Anthropic untuk pengembangan |
| Perencanaan | 14 | 0 | 0 | spesifikasi, rencana, pemecahan tugas, ADR, retro, triase |
| Google | 28 | 1 | 0 | skill `gws-*` (CLI) dan server `google-workspace` (34 tool baca yang ditinjau) |
| Dokumen | 8 | 0 | 0 | Office, PDF, tema, humanizer, diagram arsitektur |
| Produktivitas | 6 | 14 | 0 | rapat, tindak lanjut, mingguan; `ref-memory`, `ref-sequential`; 12 server vendor OAuth |
| Riset | 3 | 9 | 0 | arXiv, riset; deepwiki, microsoft-learn, aws-knowledge, wolfram, context7, fetch, time |
| DevOps | 0 | 14 | 0 | Sentry, Grafana, Datadog, Vercel, Cloudflare, dll. (semua OAuth vendor) |
| Kreatif | 2 | 4 | 0 | seni generatif, artefak web; Figma, Canva, Gamma, Miro |
| Data | 0 | 1 | 0 | `excel-files` |
| Gaya hidup | 0 | 2 | 0 | Strava, AllTrails |

Tool bawaan yang bisa dipilih subagen: `web_search`, `calculate`, `read_file`, `list_dir`, `search_files`, `memory_search`, `session_search`, `use_skill` (baca, otomatis); `memory_save` (tulis tanpa kartu); `write_file`, `edit`, `apply_patch`, `run_shell` (selalu menjadi **usulan** ke agen utama). Browser, `execute_code`, `todo`, `send_message`, jadwal, brankas, dan `web_extract` tidak bisa dipakai subagen.

## 3. Temuan
| # | Temuan | Mengapa penting | Usulan | Keputusan (pemilik) |
|---|---|---|---|---|
| 1 | **41 dari 46 server MCP tidak punya `read_tools`.** Untuk server katalog, tool hanya berjalan otomatis bila ada di daftar baca yang ditinjau DAN pemilik menandai server `trust=read` (`mcp_manager.py:389-400`). | Di subagen, semua tool server itu (deepwiki, microsoft-learn, aws-knowledge, wolfram, twilio-docs, excel-files, 32 server vendor) hanya menjadi usulan, jadi profil riset tidak bisa memakainya sendiri. | Setelah ekspor (nama tool nyata), tambahkan `read_tools` untuk server dokumentasi tanpa akun dan `excel-files` (baca) ke manifes, lalu masukkan ke profil. | |
| 2 | Server yang sudah punya daftar baca (`ref-time`, `ref-context7`, `ref-memory`, `ref-sequential`, `google-workspace`) tetap butuh **`trust=read`** yang ditandai pemilik. | Tanpa itu, profil yang memakai tool-nya tidak berjalan otomatis. | Tandai `trust=read` untuk server yang dipakai profil (daftar di `profil-subagen-draf.json` > `requires_owner_setup`). | |
| 3 | **Skill ganda dari beberapa sumber:** debugging (`sp-`, `hermes-`), TDD (`sp-`, `hermes-`), review (`sp-requesting/receiving`, `hermes-requesting`, `ao-code-review`, plugin `code-review`), simplify (`ao-`, `hermes-`), skill-creator (OpenClaw + plugin Anthropic). | Pemicu yang bersaing membuat model memilih acak; biaya prompt ganda; nama terpasang berawalan sehingga membingungkan. | Pertahankan satu per keluarga (usulan: `sp-*` untuk debugging/TDD/review, `ao-code-simplification`, plugin `skill-creator`) dan nonaktifkan sisanya. | |
| 4 | **32 skill bekerja lewat CLI** (`gws-*` 28, OpenClaw github/obsidian/trello, `nano-pdf`). | Di subagen, CLI = `run_shell` = usulan; nilainya ada di agen utama. Ringkasan `gws-*` saja ±690 token di prompt. | Jangan dimasukkan ke profil subagen. Untuk Google di subagen pakai server `google-workspace` (baca). Pertimbangkan menonaktifkan `gws-*` yang jarang dipakai. | |
| 5 | **3 skill berisiko tinggi** (web-artifacts-builder, hermes-pdf, hermes-microsoft-office) hanya persetujuan manual. | Di subagen hanya teks instruksinya yang terpakai; skripnya tetap lewat `run_shell` dengan kartu. | Aman dipakai di profil `penulis-dokumen`/`analis-data` sebagai petunjuk. | |
| 6 | **32 server vendor OAuth** (devops 14, produktivitas 12, kreatif 4, gaya hidup 2). | Sesuai permintaan pemilik, vendor dikesampingkan; tanpa `read_tools` mereka tidak berguna di subagen. | Tidak dimasukkan ke profil. Bila ada yang dipakai rutin, tambahkan `read_tools` lewat prosedur gelombang. | |
| 7 | **10 plugin** berorientasi pengembangan (Claude Code); komponen `agents/` tidak didukung Works. | Skill/perintahnya berguna di agen utama, bukan sebagai peran subagen. | Tidak ada profil khusus; skill plugin boleh dipilih bila relevan setelah ekspor. | |
| 8 | **Celah sistem profil:** skill tidak bisa diisi lewat UI; regex id UI mengizinkan `_` padahal backend menolak; tidak ada penjaga yang menolak tool di luar daftar profil (C19-21); profil bawaan baru tidak pernah ditambahkan setelah seeding pertama; tidak ada sakelar aktif per profil; mungkin `tool_search`/`dispatch_action` muncul sebagai tool MCP yang bisa dipilih saat mode katalog malas (perlu dicek). | Profil yang dirancang di sini tidak bisa dipasang lengkap lewat UI hari ini. | Tahap B: impor profil, pemilih skill, perbaikan regex, penjaga dispatcher, cek mode malas. Sakelar per profil dan seeding tambahan tetap di daftar 20.3 bila pemilik mau. | |
| 9 | Kombinasi **baca lokal + kirim keluar** (`read_file` dengan `web_search` atau server MCP jarak jauh) memicu peringatan `read_and_outbound`. | Isi berkas bisa terbawa ke kueri pencarian. | Profil dirancang terpisah: peneliti tidak membaca berkas; analis kode/perencana/penulis tidak memakai web atau MCP jarak jauh. | |

## 4. Prinsip desain profil
1. **Tidak pernah lebih longgar dari agen utama.** Tool efektif = profil ∩ yang bisa dipilih ∩ milik induk (`subagents.py:98-112`).
2. **Satu peran, 4-13 tool.** Deskripsi profil ditulis sebagai pemicu ("Use for ...") karena tampil di tool `delegate`.
3. **Aksi yang mengubah selalu kembali sebagai usulan** (tulis berkas, shell, MCP non-baca); subagen tidak pernah memunculkan kartu sendiri.
4. **Pisahkan data lokal dari jalur keluar** (temuan 9).
5. **Konten luar tidak tepercaya:** instruksi profil yang membaca email/dokumen/web menegaskan untuk melaporkan, bukan mengikuti, instruksi di dalamnya.
6. **Model:** `null` untuk semua (mengikuti peran `subagent`, lalu `light`); ganti per profil hanya bila hasil uji menuntut.

## 5. Profil yang diusulkan (30, 10 menyala sejak awal)
Setiap profil mengikuti prinsip bagian 4. **Keadaan awal** (kolom Awal) diputuskan pemilik 2026-10-31: sepuluh profil menyala (`peneliti`, `analis-kode`, `perencana`, `penulis-dokumen`, `peringkas`, `pemeriksa-fakta`, `editor-bahasa`, `pemindai-rahasia`, `perangkum-rapat`, `peneliti-api`), sisanya mati sampai pemilik menyalakannya dengan sakelar per profil (rilis 1.9.6). Profil Google (`asisten-google`, `asisten-jadwal`, `penyiap-rapat`, `triase-inbox`) dinyalakan pemilik setelah server `google-workspace` tersambung dan ditandai `trust=read`. Berkas profil yang diimpor tanpa `enabled` selalu masuk dalam keadaan mati.

| id | Nama | Kapan dipakai | Tool | Skill (ID manifes) | Batas (dtk/langkah/hasil) | Awal |
|---|---|---|---|---|---|---|
| `peneliti` | Researcher | Web and documentation research with sources | `web_search`, `calculate`, `memory_search`, `use_skill`, `ref_time__get_current_time`, `ref_time__convert_time`, `ref_context7__resolve_library_id`, `ref_context7__query_docs` | hermes-arxiv, mp-research | 180/8/3000 | menyala |
| `analis-kode` | Code analyst | Read-only code review, debugging and security review of files in allowed folders | `read_file`, `list_dir`, `search_files`, `use_skill` | sp-systematic-debugging, sp-receiving-code-review, ao-code-review-and-quality, ao-security-and-hardening, mp-improve-codebase-architecture, sp-verification-before-completion | 300/10/4000 | menyala |
| `perencana` | Planner | Turns a goal into a spec, task breakdown, or ADR using local notes, files and past conversations | `read_file`, `list_dir`, `search_files`, `memory_search`, `session_search` | sp-writing-plans, ao-spec-driven-development, ao-planning-and-task-breakdown, ao-documentation-and-adrs, mp-to-spec | 240/8/4000 | menyala |
| `penulis-dokumen` | Document writer | Drafts and polishes reports, letters and slide outlines from local files, and proposes Word, PowerPoint, Excel or PDF output | `read_file`, `list_dir`, `search_files`, `write_file`, `edit`, `use_skill` | hermes-microsoft-office, hermes-pdf, anthropic-theme-factory, hermes-humanizer | 240/8/4000 | menyala |
| `analis-data` | Data analyst | Reads CSV and Excel data from allowed folders, checks numbers and summarizes trends | `read_file`, `list_dir`, `search_files`, `calculate`, `use_skill` | hermes-microsoft-office | 240/8/4000 | mati |
| `asisten-google` | Google read assistant | Read-only look at your Gmail, Calendar, Drive, Docs, Sheets and Tasks through the Google Workspace server | `google_workspace__search_gmail_messages`, `google_workspace__get_gmail_message_content`, `google_workspace__get_gmail_thread_content`, `google_workspace__list_gmail_labels`, `google_workspace__list_calendars`, `google_workspace__get_events`, `google_workspace__query_freebusy`, `google_workspace__search_drive_files`, `google_workspace__get_drive_file_content`, `google_workspace__get_doc_as_markdown`, `google_workspace__read_sheet_values`, `google_workspace__list_task_lists`, `google_workspace__list_tasks` | - | 180/8/4000 | mati |
| `asisten-produktivitas` | Productivity assistant | Turns meeting notes, documents and past conversations into action items, follow-ups and a weekly review | `read_file`, `list_dir`, `memory_search`, `session_search`, `use_skill`, `ref_memory__read_graph`, `ref_memory__search_nodes`, `ref_memory__open_nodes` | hermes-meeting-action-items, hermes-weekly-review-planning, hermes-document-to-action-items | 180/6/3000 | mati |
| `peringkas` | Summarizer | Summarizes text that is already in the task | - | - | 60/2/1500 | menyala |
| `pemeriksa-fakta` | Fact checker | Checks claims in a draft against current web sources and flags what is wrong, outdated or unsupported | `web_search`, `calculate`, `ref_time__get_current_time`, `ref_time__convert_time` | - | 180/8/3500 | menyala |
| `perancang-tes` | Test designer | Reads code and proposes unit tests with edge cases | `read_file`, `list_dir`, `search_files`, `write_file`, `use_skill` | sp-test-driven-development, sp-verification-before-completion | 240/8/4000 | mati |
| `analis-log` | Log analyst | Reads log and error output in allowed folders and finds the first failure, the likely root cause and a pattern across repeats | `read_file`, `list_dir`, `search_files`, `use_skill` | sp-systematic-debugging | 240/8/3500 | mati |
| `editor-bahasa` | Language editor | Edits text you give it for clarity, tone and grammar in the same language, without adding facts | - | hermes-humanizer, mp-writing-for-agents | 90/3/3500 | menyala |
| `pencari-berkas` | File finder | Finds files and folders by name or content and proposes a tidy-up plan | `list_dir`, `search_files`, `read_file` | - | 180/8/3000 | mati |
| `asisten-jadwal` | Schedule assistant | Finds free time and conflicts across your calendar and related email threads, then suggests meeting slots | `google_workspace__list_calendars`, `google_workspace__get_events`, `google_workspace__query_freebusy`, `google_workspace__search_gmail_messages`, `google_workspace__get_gmail_thread_content`, `ref_time__convert_time` | hermes-meeting-action-items | 180/8/3000 | mati |
| `kurator-memori` | Memory curator | Reviews saved memories and past conversations for duplicates, outdated facts and gaps, and proposes clean-ups | `memory_search`, `session_search`, `ref_memory__read_graph`, `ref_memory__search_nodes`, `ref_memory__open_nodes` | - | 180/8/3500 | mati |
| `peninjau-diff` | Diff reviewer | Reviews a change (files or a pasted diff) for bugs, risky edits and missing tests | `read_file`, `search_files` | sp-receiving-code-review, ao-code-review-and-quality | 240/8/4000 | mati |
| `pemindai-rahasia` | Secret scanner | Looks for hard-coded secrets, keys and risky configuration in allowed folders, without printing the secret values | `read_file`, `list_dir`, `search_files`, `use_skill` | ao-security-and-hardening | 240/8/3000 | menyala |
| `penulis-adr` | ADR writer | Drafts an architecture decision record from the code and past conversations: context, options, decision, consequences | `read_file`, `session_search` | ao-documentation-and-adrs | 180/6/4000 | mati |
| `pemeriksa-dependensi` | Dependency checker | Reads manifests and lock files and flags outdated, deprecated or risky dependencies and migration work | `read_file`, `search_files` | ao-deprecation-and-migration | 180/6/3500 | mati |
| `penjelas-kode` | Code explainer | Explains how a codebase or file works, with a short architecture overview and diagram description | `read_file`, `list_dir`, `search_files` | mp-improve-codebase-architecture, hermes-architecture-diagram | 240/10/4000 | mati |
| `perangkum-rapat` | Meeting summarizer | Turns a meeting transcript or notes file into decisions, action items with owners and dates, and open questions | `read_file` | hermes-meeting-action-items | 120/4/3000 | menyala |
| `pembanding-dokumen` | Document comparer | Compares two versions of a document or two documents and lists differences that matter | `read_file` | hermes-microsoft-office, hermes-pdf | 180/6/4000 | mati |
| `pengekstrak-tabel` | Table extractor | Pulls tables and figures out of documents and checks the totals | `read_file`, `calculate`, `write_file` | hermes-pdf, hermes-microsoft-office | 240/8/4000 | mati |
| `penulis-email` | Email drafter | Drafts and polishes emails you describe | - | hermes-humanizer | 90/3/2500 | mati |
| `peneliti-pustaka` | Literature researcher | Finds and summarizes papers and sources on a topic, with citations | `web_search` | hermes-arxiv, mp-research | 240/10/4000 | mati |
| `peneliti-api` | API docs researcher | Looks up current library and API documentation and returns exact usage with version notes | `web_search`, `ref_context7__resolve_library_id`, `ref_context7__query_docs` | - | 180/8/3500 | menyala |
| `pembanding-produk` | Product comparer | Compares products or services on price and features from current web sources and shows the numbers in a table | `web_search`, `calculate` | mp-research | 240/10/3500 | mati |
| `penyiap-rapat` | Meeting prep | Prepares a briefing for an upcoming meeting from your calendar, related email and shared documents | `google_workspace__get_events`, `google_workspace__search_gmail_messages`, `google_workspace__get_gmail_thread_content`, `google_workspace__search_drive_files`, `google_workspace__get_drive_file_content`, `google_workspace__get_doc_as_markdown` | hermes-meeting-action-items | 240/10/4000 | mati |
| `triase-inbox` | Inbox triage | Sorts recent email into needs-reply, waiting, and FYI with a one-line reason each | `google_workspace__search_gmail_messages`, `google_workspace__get_gmail_message_content`, `google_workspace__get_gmail_thread_content`, `google_workspace__list_gmail_labels` | - | 180/8/3500 | mati |
| `review-mingguan` | Weekly reviewer | Builds a weekly review from past conversations and memories: what was done, what slipped and next priorities | `session_search`, `memory_search` | hermes-weekly-review-planning | 180/6/3000 | mati |

Ringkasan batasan yang sama di semua profil: tool tulis (`write_file`, `edit`, `run_shell`) hanya muncul sebagai usulan; tidak ada profil yang memakai `memory_save` (tulis tanpa kartu); profil yang membaca berkas lokal tidak memakai web atau MCP jarak jauh (dijaga tes `DraftTests`); profil yang membaca web, email, kalender, atau dokumen jarak jauh menyatakan kontennya tidak tepercaya; tool MCP hanya dari daftar baca yang ditinjau (`read_tools`). Nama tool MCP final dan nama skill terpasang dikunci dari ekspor kemampuan.

Tidak diusulkan: profil DevOps, kreatif, dan vendor (temuan 6), profil Google berbasis `gws-*` (temuan 4), dan profil "coder" yang menulis berkas (sudah ada `coding_agent` lewat kartu di agen utama).

**Pengaturan subagen yang disarankan:** aktif; paralel 3; per tugas 6; item per panggilan 5; profil bawaan `peneliti`; batas token 150.000 per subagen dan 600.000 per tugas (penjaga biaya, bisa dinolkan); anggaran skill 24.000 karakter (dicek ulang dari ukuran `SKILL.md` nyata setelah ekspor).

**Tahap C (setelah 1.9.6 terbit, disetujui pemilik):** model utama boleh *mengusulkan* profil lewat tool `propose_subagent_profile` (usulan masuk antrean dan Inbox; pemilik yang membuat, profil jadi mati). Dicatat di PLAN §7.6.

## 6. Langkah berikutnya (tahap B, setelah persetujuan)
1. Rilis 1.9.6 (dengan **sakelar aktif per profil**, migrasi 0059): **Export capabilities** (Settings > Diagnostics, JSON tanpa rahasia), **Import profiles** (Settings > Subagents, pratinjau lalu konfirmasi; tidak pernah menghapus), **pemilih skill** di form profil, perbaikan regex id UI, penjaga tool di luar profil.
2. Anda menekan Export; saya jalankan `audit_ekosistem.py --from-export`, menambah `read_tools` yang perlu ke manifes, dan memfinalkan nama tool/skill di berkas profil.
3. Anda mengimpor berkas profil dan menandai `trust=read` pada server yang dipakai; kita uji C19-20..28 bersama.
