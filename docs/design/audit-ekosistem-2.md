# Audit ekosistem 2 dan profil subagen (20.1 ulang, 20.3 tahap A)

Status: **menunggu tinjauan pemilik** (temuan bagian 3 dan daftar profil bagian 5). Tanggal data: 2026-10-30, Works 1.9.5. Rencana: [PLAN.md](../PLAN.md) §7.6. Data mentah: [audit-ekosistem-2-data.md](audit-ekosistem-2-data.md). Draf profil yang bisa diimpor: [profil-subagen-draf.json](profil-subagen-draf.json). Audit pertama (ekosistem masih kosong): [audit-ekosistem.md](audit-ekosistem.md).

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

## 5. Profil yang diusulkan
| id | Nama | Kapan dipakai | Tool | Skill (ID manifes) | Batas (dtk/langkah/hasil) | Prasyarat |
|---|---|---|---|---|---|---|
| `peneliti` (bawaan, diperbarui) | Researcher | fakta terkini, dokumentasi pustaka, makalah | web_search, calculate, memory_search, use_skill, `ref_time__*` (2), `ref_context7__*` (2) | hermes-arxiv, mp-research | 180/8/3000 | `trust=read`: ref-time, ref-context7. Server dokumentasi lain menyusul setelah temuan 1 |
| `analis-kode` | Code analyst | bug, akar masalah, review keamanan, arsitektur (offline) | read_file, list_dir, search_files, use_skill | sp-systematic-debugging, sp-receiving-code-review, ao-code-review-and-quality, ao-security-and-hardening, mp-improve-codebase-architecture, sp-verification-before-completion | 300/10/4000 | folder diizinkan |
| `perencana` | Planner | spesifikasi, rencana, ADR dari berkas dan riwayat | read_file, list_dir, search_files, memory_search, session_search | sp-writing-plans, ao-spec-driven-development, ao-planning-and-task-breakdown, ao-documentation-and-adrs, mp-to-spec | 240/8/4000 | - |
| `penulis-dokumen` | Document writer | laporan, surat, kerangka slide; usulan berkas Office/PDF | read_file, list_dir, search_files, write_file*, edit*, use_skill | hermes-microsoft-office, hermes-pdf, anthropic-theme-factory, hermes-humanizer | 240/8/4000 | *usulan, disetujui di agen utama |
| `analis-data` | Data analyst | CSV/Excel, total, perbandingan, cek angka | read_file, list_dir, search_files, calculate, use_skill | hermes-microsoft-office | 240/8/4000 | tool `excel-files` ditambahkan setelah `read_tools` dan `EXCEL_FILES_PATH` (temuan 1) |
| `asisten-google` (baru) | Google read assistant | cari email, jadwal, waktu luang, baca Drive/Docs/Sheets/Tasks | 13 tool baca `google_workspace__*` (search/get Gmail, kalender, freebusy, Drive, Docs, Sheets, Tasks) | - | 180/8/4000 | server `google-workspace` tersambung (OAuth klien milik Anda) + `trust=read` |
| `asisten-produktivitas` | Productivity assistant | tindak lanjut rapat, review mingguan | read_file, list_dir, memory_search, session_search, use_skill, `ref_memory__*` (3) | hermes-meeting-action-items, hermes-weekly-review-planning, hermes-document-to-action-items | 180/6/3000 | `trust=read`: ref-memory |
| `peringkas` (bawaan) | Summarizer | ringkas teks yang sudah ada di tugas | - | - | 60/2/1500 | - |

Tidak diusulkan: profil DevOps, kreatif, dan vendor (temuan 6), profil Google berbasis `gws-*` (temuan 4), dan profil "coder" yang menulis berkas (sudah ada `coding_agent` lewat kartu di agen utama).

**Pengaturan subagen yang disarankan:** aktif; paralel 3; per tugas 6; item per panggilan 5; profil bawaan `peneliti`; batas token 150.000 per subagen dan 600.000 per tugas (penjaga biaya, bisa dinolkan); anggaran skill 24.000 karakter (dicek ulang dari ukuran `SKILL.md` nyata setelah ekspor).

## 6. Langkah berikutnya (tahap B, setelah persetujuan)
1. Rilis 1.9.6: **Export capabilities** (Settings > Diagnostics, JSON tanpa rahasia), **Import profiles** (Settings > Subagents, pratinjau lalu konfirmasi; tidak pernah menghapus), **pemilih skill** di form profil, perbaikan regex id UI, penjaga tool di luar profil.
2. Anda menekan Export; saya jalankan `audit_ekosistem.py --from-export`, menambah `read_tools` yang perlu ke manifes, dan memfinalkan nama tool/skill di berkas profil.
3. Anda mengimpor berkas profil dan menandai `trust=read` pada server yang dipakai; kita uji C19-20..28 bersama.
