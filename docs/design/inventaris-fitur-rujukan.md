# Inventaris fitur enam repo rujukan dan perbandingannya dengan Works

Tanggal: 2026-11-17. Lanjutan dari [audit-rujukan-eksternal.md](audit-rujukan-eksternal.md); laporan itu menilai enam keinginan pemilik, dokumen ini memindai semua fitur yang tampak di permukaan tiap repo. Baca-saja; tidak ada kode Works yang diubah. Rencana: [rencana-adopsi-rujukan.md](rencana-adopsi-rujukan.md).

SHA sama dengan audit sebelumnya (diperiksa ulang, tidak berubah): hermes-agent `458a0046ad6c`, openclaw `53278c30303f`, opencode `a0777f318202`, orca `37beab43271f`, ponytail `96608e078b2d`, caveman `9b243662ff98`. Works: HEAD `477c0327` (1.10.0).

## Ringkasan

1. Enam repo dipindai: ±330 fitur mentah (lampiran L.1–L.6), digabung menjadi **106 baris** matriks.
2. Jumlah per label: **48** sudah ada dan setara atau lebih baik · **2** perlu diperbaiki · **11** perlu disempurnakan · **19** belum ada dan layak · **26** tidak relevan atau ditolak.
3. Dua yang "perlu diperbaiki" bukan temuan baru: memori tersimpan otomatis tanpa gerbang asal (M-12 = 22.1-a) dan token Claude dipakai bersama penilai dan agent (M-63 = 22.5-a).
4. Dari 30 baris `S+`/`+`: 10 sudah ada di Fase 22, 6 sudah ada di Fase 17 atau 14c, **6 baru dan dijadwalkan** (22.6), 8 bernilai rendah dan hanya dicatat (22.7, tidak dijadwalkan).
5. Sepuluh prioritas (nilai dibagi ukuran, keamanan didahulukan):
   1. M-12 gerbang asal memori (22.1-a)
   2. M-63 autentikasi Claude Code (22.5-a)
   3. M-102 batas belanja bulanan yang benar-benar ditegakkan (22.6-d, baru)
   4. M-80 henti darurat global (22.6-b, baru)
   5. M-38 cek advisori malware paket MCP/plugin (22.6-a, baru)
   6. M-01 preset provider dan alur tambah satu langkah (22.2)
   7. M-14 dan M-13 pola ancaman dan mode tinjau memori (22.1-b, -c)
   8. M-82 halaman diagnostik (22.6-c, baru)
   9. M-30 penyedia web search cadangan (22.6-e, baru)
   10. M-68 izin per perangkat jarak jauh (22.4-a)
6. Yang mengubah rencana sebelumnya: ditambah sub-fase **22.6** (enam butir kecil) dan daftar cadangan **22.7**; 22.6-b dan 22.6-d diusulkan masuk rilis pertama bersama 22.1 karena kecil dan menyangkut keselamatan. Tidak ada butir lama yang dibatalkan, dan tidak ada penolakan lama yang perlu dibalik.
7. Temuan baru tentang Works: batas USD per bulan bisa diisi dan ditampilkan tetapi tidak menghentikan apa pun (`services/agent/routers/budget.py:21`); jeda otomasi hanya per jadwal; web search bergantung pada satu penyedia.
8. Hampir separuh fitur rujukan sudah dimiliki Works, sering dengan gerbang yang lebih ketat (pin versi MCP, katalog ber-SHA, persetujuan). Jumlah fitur di repo rujukan bukan ukuran; 26 baris ditolak karena tidak cocok untuk agent pribadi satu pengguna.
9. Keputusan terbuka baru: K-13 s.d. K-18, K-V5, dan K-V6 (di rencana §5).

## Cara membaca
- **Bukti** repo luar ditulis `repo/path:baris`. Untuk fitur yang berupa paket atau folder, buktinya adalah berkas manifes atau berkas masuknya; isi folder tidak selalu dibaca.
- **Status di repo:** `S` = ada di kode dan terdaftar di permukaan pengguna (tool, perintah, manifes plugin); `E` = repo sendiri menandainya eksperimental atau opt-in; `K` = hanya klaim di README/dokumen. **Kestabilan tidak saya uji**; `S` berarti "terpasang di kode", bukan "terbukti andal".
- **Label Works:** `=` sudah ada, setara atau lebih baik · `P` sudah ada, perlu diperbaiki · `S+` sudah ada, perlu disempurnakan · `+` belum ada, layak ditambahkan · `×` belum ada, tidak relevan atau ditolak.
- Fakta dan penilaian dipisah: kolom Works dan Bukti adalah fakta; Label, Nilai, Ukuran, Risiko, Catatan adalah penilaian.

## Matriks utama

Singkatan repo: **H** Hermes, **OCl** OpenClaw, **OC** Opencode, **Or** Orca, **P** Ponytail, **C** Caveman. Repo yang dicetak tebal adalah rujukan terbaik untuk baris itu; alasannya di kolom Catatan bila tidak jelas. Path Works tanpa awalan berada di `services/agent/`. Kolom Nilai, Ukuran, Risiko hanya diisi untuk label `P`, `S+`, `+`. "22.x" merujuk sub-fase di [rencana-adopsi-rujukan.md](rencana-adopsi-rujukan.md); "cadangan" berarti dicatat di §3 22.7 rencana tanpa dijadwalkan.

| Kategori | Fitur | Repo sumber | Works sekarang (bukti) | Label | Nilai | Ukuran | Risiko | Catatan |
|---|---|---|---|---|---|---|---|---|
| Provider & model | M-01 Banyak provider siap pakai | H, OCl, **OC** | 3 jenis adapter; provider lain diisi manual lewat `openai_compat` (`provider_admin.py:23`, `:84-117`) | S+ | tinggi: menambah provider sekarang butuh 5 isian teknis | M | kunci baru masuk secret store | Sama dengan 22.2-a..d. OC dipilih karena provider adalah data konfigurasi, cocok dengan model Works |
| Provider & model | M-02 Daftar model dan harga otomatis | **OC**, OCl | diisi manual (`model_registry.py:23-24`; `apps/ui/src/components/settings/providers-section.tsx:231-232`) | S+ | sedang | S | panggilan ke pihak ketiga; data bisa basi | Daftar model: 22.2-b (probe `/models`). Harga tetap manual; snapshot models.dev 8,2 MB tidak diambil |
| Provider & model | M-03 Pool kunci, cadangan, pendinginan | H, OC | `key_pool.py:6`; `provider_router.py:7` | = | | | | |
| Provider & model | M-04 Coba ulang dengan `retry-after` berbatas | OC | `providers/common.py:83-85`; `key_pool.py:6` (maks 1 jam) | = | | | | |
| Provider & model | M-05 Login langganan sebagai provider (Codex, Copilot, Qwen, ChatGPT) | H, OCl, OC | tidak ada; dikecualikan di `docs/PLAN.md:643` | × | | | | Risiko syarat layanan; keputusan lama tetap |
| Provider & model | M-06 Ganti model per percakapan | H, OC | `/model` (`provider_router.py:152`) | = | | | | |
| Provider & model | M-07 Tingkat penalaran per percakapan | **H**, OC | hanya `include_thoughts` Gemini (`providers/gemini.py:130`); pengaturan tingkat tidak ditemukan | + | rendah: rute peran sudah memilih model per tugas | S–M | biaya naik pada tingkat tinggi | Cadangan |
| Provider & model | M-08 Mixture of Agents | H | tidak ada | × | | | | Biaya berlipat untuk satu pengguna; penilai supervisor sudah memberi pendapat kedua |
| Provider & model | M-09 Model bantu per tugas | H | rute peran (`provider_admin.py:214-225`) | = | | | | |
| Provider & model | M-10 Banyak akun per provider | OC, Or | hingga 8 kunci per provider (`key_pool.py`) | = | | | | |
| Provider & model | M-11 Rahasia dari 1Password / Vault | OCl | Fernet + Windows Credential Manager (`secret_store.py:27`) | × | | | | Satu pengguna, satu mesin |
| Memori & konteks | M-12 Belajar sendiri setelah giliran | **H**, OCl | `learning.py:1-13`; simpan otomatis `:360-389` tanpa gerbang asal | P | tinggi: teks dari web/MCP bisa menjadi memori permanen | S | keamanan (racun memori) | Sama dengan 22.1-a (temuan S2). Tidak ada perubahan |
| Memori & konteks | M-13 Persetujuan sebelum menulis memori | H | mode off/standar/agresif (`learning.py:93-94`); tidak ada "tinjau semua" | S+ | sedang | S | tidak ada | Sama dengan 22.1-c, K-3 |
| Memori & konteks | M-14 Pola ancaman pada memori | H (24 pola) | 7 regex (`injection_scan.py:12-20`) | S+ | sedang | S | positif palsu | Sama dengan 22.1-b |
| Memori & konteks | M-15 Belajar dari folder/URL menjadi skill | H | `/learn` (`learn.py:1`) | = | | | | |
| Memori & konteks | M-16 Tinjau percakapan sekarang (`/refine`) | H | tinjauan berjalan otomatis (`learning_turn.py:33-35`); pemicu manual belum terverifikasi | × | | | | Tinjauan otomatis sudah menutup kebutuhannya |
| Memori & konteks | M-17 Cari percakapan lama | H, OCl, Or, C | `session_search.py`; Search Ctrl+K (`apps/ui/src/lib/app-shell.tsx:27`) | = | | | | |
| Memori & konteks | M-18 Memori lokal vektor + teks | OCl, C | FTS5 + sqlite-vec (`agent_memory.py:24-29`) | = | | | | Catatan R3 di audit: pindai kemiripan linear |
| Memori & konteks | M-19 Penyedia memori pihak ketiga, LanceDB, wiki | H, OCl | tidak ada | × | | | | Data keluar dari mesin atau menambah penyimpanan kedua tanpa kebutuhan |
| Memori & konteks | M-20 Curator memori | H | `memory_curator.py:1-13` | = | | | | |
| Memori & konteks | M-21 Kompaksi dan pembuangan gambar lama | H, OCl, OC | `compaction.py:28`, `:75` | = | | | | |
| Memori & konteks | M-22 Kembali, cabang, ulang | H, OC | `tree_mode.py:1`; `rollback.py`; `routers/checkpoints.py` | = | | | | |
| Memori & konteks | M-23 Instruksi proyek (AGENTS.md) | H, OC, OCl | `project_instructions.py:18` | = | | | | Instruksi dari URL jarak jauh (OC) ditolak: permukaan injeksi |
| Memori & konteks | M-24 Persona dan instruksi pribadi | H, OCl | `personal.py:19-23` | = | | | | |
| Memori & konteks | M-25 Indikator pemakaian konteks | H | `context_usage.py:46` | = | | | | |
| Memori & konteks | M-26 Rincian prefiks (prompt sistem, skema tool, riwayat) | **C** | `context_usage.py:46` memberi satu angka; rincian tidak ditemukan | + | rendah | S | tidak ada | Cadangan. Berguna untuk menilai K-10 |
| Memori & konteks | M-27 Linimasa belajar | H | tidak ada | × | | | | Hiasan; daftar memori sudah ada |
| Memori & konteks | M-28 Cari sesi agent CLI lain (AI Vault) | Or | `agent_import.py:1` mengimpor konfigurasi, bukan sesi | × | | | | Works bukan pengelola banyak CLI |
| Tool/skill/plugin/MCP | M-29 Tool berkas, terminal, proses | semua | `tool_registry.py:1-13`; `process_manager.py:30-31` | = | | | | |
| Tool/skill/plugin/MCP | M-30 Web search lebih dari satu penyedia | **H** (11), OCl, OC | Tavily saja (`tools_web_search.py:1`) | S+ | sedang: kuota Tavily habis berarti pencarian mati | S | kunci tambahan; syarat layanan penyedia | Baru: 22.6-e, K-16 |
| Tool/skill/plugin/MCP | M-31 Kode buatan model memanggil tool | H, OC, OCl | `tools_execute_code.py:1` (Docker) | = | | | | |
| Tool/skill/plugin/MCP | M-32 Browser dan brankas kredensial | H, Or, OCl, C | `browser_control.py`; `vault.py:1` | = | | | | |
| Tool/skill/plugin/MCP | M-33 Computer use | H, OCl, Or | tidak ada; ada di Fase 17 (`docs/PLAN.md:785`) | + | sedang | L | keamanan tinggi | Sudah di Fase 17; tidak diduplikasi |
| Tool/skill/plugin/MCP | M-34 Kelola dan buat skill | H, OCl | `skills_store.py:33`; `tool_authoring.py:48-67` | = | | | | |
| Tool/skill/plugin/MCP | M-35 Umur skill (arsip yang tidak terpakai) | **H** | memori punya `use_count` (`agent_memory.py:153-156`); skill tidak | + | rendah: jumlah skill masih kecil | S | tidak ada | Cadangan |
| Tool/skill/plugin/MCP | M-36 Klien MCP, OAuth, pin versi | H, OC, OCl | `mcp_oauth.py`; `mcp_pin.py:60-88` | = | | | | Works lebih ketat (pin wajib) |
| Tool/skill/plugin/MCP | M-37 MCP sampling dan elicitation | H | tidak ada | × | | | | Belum ada server kurasi yang memerlukannya |
| Tool/skill/plugin/MCP | M-38 Cek advisori malware paket sebelum dijalankan | **H** | versi wajib dipin (`mcp_pin.py:5`, `:18`) dan analisis statis (`static_scan.py:1`); cek advisori tidak ada | + | sedang: pin menjamin versi, bukan keamanan versi itu | S | nama paket dikirim ke osv.dev; gagal jaringan harus terlihat | Baru: 22.6-a, K-13 |
| Tool/skill/plugin/MCP | M-39 Katalog plugin terkurasi | H, OCl, OC | `catalog_verify.py:132-243`; `plugin_store.py:42-45` | = | | | | |
| Tool/skill/plugin/MCP | M-40 Pembuatan gambar | H, OCl, OC | `router.py:75`; `image_edit.py` | = | | | | |
| Tool/skill/plugin/MCP | M-41 Pembuatan video dan musik | H, OCl, OC | tidak ada | × | | | | `docs/design/parity.md:30` |
| Tool/skill/plugin/MCP | M-42 TTS dan dikte | H, OCl, Or | `routers/tts.py`; `apps/ui/src/components/chat-composer.tsx:404` | = | | | | |
| Tool/skill/plugin/MCP | M-43 Transkripsi berkas audio | H, **Or** | `router.py:169-171`: TRANSCRIBE belum diklasifikasi | S+ | rendah | S | tidak ada | Cadangan |
| Tool/skill/plugin/MCP | M-44 LSP dan format otomatis | H, OC | tidak ada | × | | | | Koding berat didelegasikan ke `coding_agent` |
| Tool/skill/plugin/MCP | M-45 Riset mendalam bersumber | **OCl** | tidak ada alur khusus; bahan sudah ada (`tools_web_search.py`, `web_extract.py`, `citation_policy.py`, `subagents.py`) | + | sedang | S (sebagai skill) | biaya token | Baru: 22.6-f. Sebagai skill, bukan tool baru |
| Tool/skill/plugin/MCP | M-46 PDF dan dokumen | OCl | `pdf_worker.py`; `document_export.py` | = | | | | |
| Tool/skill/plugin/MCP | M-47 Pertanyaan terstruktur ke pengguna | H, OC, OCl | `ask_user_question` (`tool_registry.py:32`) | = | | | | |
| Tool/skill/plugin/MCP | M-48 Penampil diff | OCl, Or | `ChatDiffView` (`apps/ui/src/components/activity/activity-cards.tsx:58`) | = | | | | |
| Tool/skill/plugin/MCP | M-49 Impor dari agent lain | OCl, Or | `agent_import.py:1`; `mcp_import.py` | = | | | | |
| Tool/skill/plugin/MCP | M-50 Katalog tool dimuat malas | C | `tool_search`/`tool_describe` (`mcp_manager.py:42`, `:428`) | = | | | | |
| Tool/skill/plugin/MCP | M-51 Hook sebelum/sesudah tool | H, OCl, Or | `tool_hooks.py:1-5` | = | | | | |
| Tool/skill/plugin/MCP | M-52 Tiket/forge, emulator, notebook, transfer berkas antar-node | Or, OCl | `github_status.py` saja | × | | | | Di luar tujuan agent pribadi |
| Tool/skill/plugin/MCP | M-53 Skill disiplin kerja dan audit | **C**, P | katalog 20 item (`catalog/curated.json`) | + | rendah | S | atribusi MIT/Apache-2.0 | Cadangan; terkait K-6 |
| Orkestrasi & subagen | M-54 Subagen dan tugas latar | semua | `subagents.py:37-38`; `background.py:31` | = | | | | |
| Orkestrasi & subagen | M-55 Papan kanban multi-agent | H, OCl | tidak ada; Fase 17 | + | sedang | L | tidak ada | Sudah di Fase 17 |
| Orkestrasi & subagen | M-56 Tujuan persisten dan mode rencana | H, OCl | `goal.py:1`; `plan_mode.py` | = | | | | |
| Orkestrasi & subagen | M-57 Steer (sisipkan arahan saat berjalan) | H | belum ada; ada di 14c (AS-38..44) | + | sedang | S | tidak ada | Sudah di 14c |
| Orkestrasi & subagen | M-58 Antre prompt dan pertanyaan samping | H | `apps/ui/src/components/chat-composer.tsx:89`; `side_chat.py:1` | = | | | | |
| Orkestrasi & subagen | M-59 Peninjau independen | H, OCl, C | `supervisor/judge_runner.py` | = | | | | Lihat M-63 untuk token bersama |
| Orkestrasi & subagen | M-60 Worktree per tugas | H, OC, Or | `worktrees.py:27` | = | | | | UI-nya di Fase 17 |
| Orkestrasi & subagen | M-61 Backend eksekusi jarak jauh (ssh, VM, cloud) | H, OCl, Or | Docker lokal saja | × | | | | Satu mesin |
| Orkestrasi & subagen | M-62 ACP dan A2A | H, OCl, OC, Or | tidak ada | × | | | | `docs/design/parity.md:30` |
| Orkestrasi & subagen | M-63 Menjalankan CLI agent resmi | **Or** | `external_agents.py:30-47`; token Claude dipakai bersama penilai dan agent | P | tinggi | M | syarat layanan, keamanan | Sama dengan 22.5-a (temuan S3), K-4 |
| Orkestrasi & subagen | M-64 Agent eksternal kedua (Codex) | Or | `AGENTS = ("claude",)` | + | sedang | M | syarat layanan | Sama dengan 22.5-b, K-5 |
| Orkestrasi & subagen | M-65 Alur kerja dengan persetujuan yang bisa dilanjutkan | OCl, OC | `workflows.py:1-9`; `routers/recovery.py` | = | | | | |
| Orkestrasi & subagen | M-66 Subagen sempit berbatas berkas | C | tidak ada | × | | | | Batas sudah diatur per tool dan mode |
| Kanal & akses jarak jauh | M-67 Platform pesan lain | H (26), OCl (±25) | Telegram, WhatsApp, email (`channels.py:23-30`) | × | | | | `docs/design/parity.md:30` |
| Kanal & akses jarak jauh | M-68 Izin per perangkat | **OCl** | pairing dan allowlist tanpa scope (`store/remote.py:199-208`) | S+ | sedang | S–M | keamanan | Sama dengan 22.4-a, K-11 |
| Kanal & akses jarak jauh | M-69 Web Push / PWA | **OCl** | tidak ada | + | sedang | M | keamanan; dukungan iOS | Sama dengan 22.4-0/b/c, K-12 |
| Kanal & akses jarak jauh | M-70 Aplikasi seluler asli dan node | OCl, Or | tidak ada | × | | | | `docs/design/parity.md:30` |
| Kanal & akses jarak jauh | M-71 Server API kompatibel OpenAI | H, OC | tidak ada | × | | | | `docs/PLAN.md:643` |
| Kanal & akses jarak jauh | M-72 Webhook masuk | H | `webhooks.py:1-5` | = | | | | |
| Kanal & akses jarak jauh | M-73 Pindahkan percakapan ke kanal | **H** | Telegram hanya `/new` (`telegram_gateway.py:63`); memilih percakapan desktop dari kanal belum terverifikasi | + | rendah | S–M | tidak ada | Cadangan |
| Kanal & akses jarak jauh | M-74 Kata bangun dan mode bicara | H, OCl | tidak ada; Fase 17 | + | rendah | L | privasi mikrofon | Sudah di Fase 17 |
| Kanal & akses jarak jauh | M-75 Telepon, bot rapat, berbagi sesi, ekstensi browser | OCl, C | tidak ada | × | | | | Di luar tujuan |
| Kanal & akses jarak jauh | M-76 Mulai otomatis dan tray | OC | `apps/desktop/src/main.mjs:552` | = | | | | |
| Keamanan & izin | M-77 Persetujuan berlapis dan mode kerja | semua | `approval_policy.py:23`; `work_mode.py:22-26` | = | | | | |
| Keamanan & izin | M-78 Masa berlaku persetujuan | OCl | belum; ada di 14c (AS-38..44) dan 21.8 | + | sedang | S | tidak ada | Sudah di 14c |
| Keamanan & izin | M-79 Penyamaran rahasia | H, OC | `secret_redaction.py:100`, `:130` | = | | | | |
| Keamanan & izin | M-80 Henti darurat global | **H** | jeda hanya per jadwal (`routers/schedule.py:188`); sakelar global hanya variabel lingkungan (`scheduler.py:40`) | + | sedang: satu tindakan menghentikan semua pemicu otomatis, juga dari HP | S | tidak ada (menurunkan risiko) | Baru: 22.6-b, K-14 |
| Keamanan & izin | M-81 Checkpoint dan cadangan | H, OC | `rollback.py`; `routers/backups.py:1` | = | | | | |
| Keamanan & izin | M-82 Pemeriksaan kesehatan menyeluruh (doctor) | **OCl**, Or | `/health` (`routers/health.py:19`) dan cek kunci (`routers/secrets.py:65-69`) | + | sedang: gangguan sekarang dicari manual satu per satu | M | tidak ada | Baru: 22.6-c, K-15, K-V5 |
| Keamanan & izin | M-83 Pemindai skill dan log audit | H, OCl | `static_scan.py:1`; `catalog_verify.py:132-243`; `audit_log` (`approval_policy.py:7`) | = | | | | |
| Keamanan & izin | M-84 Penjaga alamat privat saat mengambil web | Or | `web_extract.py:5`, `:63`; `favicon.py:72` | = | | | | |
| Keamanan & izin | M-85 Kebijakan organisasi | OC | tidak ada | × | | | | Satu pengguna |
| Penjadwalan & otomasi | M-86 Jadwal dan run terlewat | H, OCl, OC, Or | `scheduler.py:9`, `:165` | = | | | | |
| Penjadwalan & otomasi | M-87 Templat dan saran otomasi | **H** | templat tidak ditemukan di `routers/schedule.py`; `proactive.py:1-11` hanya memberi notifikasi | + | rendah | S | tidak ada | Cadangan; ada pilihan visual |
| Penjadwalan & otomasi | M-88 Prompt berulang, heartbeat, advisor | H, OCl | `proactive.py:1-11`; `goal.py:1` | = | | | | |
| Penjadwalan & otomasi | M-89 Tetap terjaga saat bekerja | Or | `apps/desktop/src/main.mjs:481` | = | | | | |
| UI/UX & onboarding | M-90 Wizard onboarding | H, OCl, OC | tidak ditemukan di `apps/ui/src` | × | | | | Satu pengguna yang sudah terpasang; 22.2-d menutup bagian provider |
| UI/UX & onboarding | M-91 Palet perintah | H, **Or** | Search Ctrl+K hanya percakapan dan memori (`apps/ui/src/lib/app-shell.tsx:27`) | S+ | rendah | S | tidak ada | Cadangan; pilihan visual |
| UI/UX & onboarding | M-92 Tema, maskot, profil, Canvas, logbook tangkapan layar | H, OCl | tidak ada | × | | | | `docs/design/parity.md:30`; logbook merekam layar terus-menerus |
| UI/UX & onboarding | M-93 Panel terminal dan pratinjau | H, Or | tidak ada; Fase 17 | + | sedang | L | tidak ada | Sudah di Fase 17 |
| UI/UX & onboarding | M-94 Artefak | OC, OCl | `artifacts.py` | = | | | | |
| UI/UX & onboarding | M-95 Tinjauan PR, pesan commit otomatis, impor konfigurasi terminal | Or | tidak ada | × | | | | Works bukan IDE |
| Hemat token & gaya keluaran | M-96 Cache prompt | H | `providers/anthropic.py:112`; `providers/openai_compat.py:112` | = | | | | |
| Hemat token & gaya keluaran | M-97 Pemadatan keluaran tool | OCl, **C**, OC, H | `tool_compress.py` mode bayangan; `shell_output.py` | S+ | sedang | S | detail hilang | K-10 (sudah ada). C dipilih karena tiap pemadatan bisa dipulihkan lewat handle |
| Hemat token & gaya keluaran | M-98 Gaya jawaban padat | **C** | `response_length` (`account_memory.py:181-182`) tanpa kontrol di UI | S+ | sedang | S | tidak ada | Sama dengan 22.3-a/c, K-7 |
| Hemat token & gaya keluaran | M-99 Aturan koding minimal | **P** | tidak ada | + | sedang | S | atribusi bila teks disalin | Sama dengan 22.3-b, K-6 |
| Hemat token & gaya keluaran | M-100 Proxy kompresi, TOON, peta repo, pemilih model otomatis | C, P | tidak ada | × | | | | Proxy menaruh pihak ketiga di jalur kunci; hemat belum terbukti (audit C.6) |
| Observabilitas & biaya | M-101 Pemakaian dan biaya | H, OC, Or | `routers/usage.py:48` | = | | | | Biaya per tool call: 14c (AS-38..44) |
| Observabilitas & biaya | M-102 Batas belanja | **OC**, Or | batas bulanan hanya tampilan: `routers/budget.py:1`, `:21` ("belum ditegakkan"); `apps/ui/src/components/settings/usage-section.tsx:173-175` | S+ | sedang: batas yang diisi pemilik tidak menghentikan apa pun | S | provider tanpa laporan token tidak terhitung | Baru: 22.6-d, K-17 |
| Observabilitas & biaya | M-103 Tampilan batas laju langganan | Or | tidak ada | × | | | | Bergantung K-4; bila token tidak lagi disimpan, datanya tidak terjangkau |
| Observabilitas & biaya | M-104 OpenTelemetry, trajektori, laporan tim, telemetri | OCl, H, Or | tidak ada | × | | | | Satu pengguna; `docs/design/parity.md:30` |
| Lainnya | M-105 Ekspor percakapan | H, OC | `apps/ui/src/components/chat-export-dialog.tsx:125` | = | | | | Impor sesi: ditolak, tidak ada sumbernya |
| Lainnya | M-106 Home Assistant, Feishu, Microsoft Graph, geolokasi | H, OCl | tidak ada | × | | | | Bisa lewat MCP bila dibutuhkan |

## Asumsi dan hal yang tidak terverifikasi

- **Tidak ada kode repo luar yang dijalankan.** Status `S` berarti fitur terdaftar di kode, bukan teruji. Tidak ada benchmark yang diulang; angka hemat token tetap klaim.
- **Kedalaman baca tidak merata.** Hermes dan OpenClaw sangat besar (±40 tool, ±200 ekstensi); fitur diambil dari registrasi tool, perintah, dan manifes plugin. Fitur yang hanya hidup di dalam modul tanpa permukaan itu bisa terlewat. Deskripsi ekstensi OpenClaw diambil dari manifesnya sendiri, jadi setara klaim penulis, bukan hasil baca implementasi.
- **Bukti berupa folder.** Banyak baris Opencode dan Orca menunjuk berkas atau folder tanpa nomor baris karena fiturnya tersebar di banyak berkas.
- **"Tidak ada" di Works** berarti pencarian teks di `services/agent`, `apps/ui/src`, dan `apps/desktop/src` tidak menemukan apa pun untuk istilah yang dicoba. Belum terverifikasi lebih jauh: pemicu manual tinjauan memori (M-16), rincian konteks (M-26), pemilihan percakapan dari Telegram (M-73), templat jadwal (M-87), kemampuan Search Ctrl+K menjalankan perintah (M-91), pengaturan tingkat penalaran untuk provider selain Gemini (M-07).
- **Nomor butir 14c** ditulis sebagai rentang AS-38..44 karena pemetaan satu-satu tidak diperiksa ulang.
- **Jumlah "±330 fitur mentah"** adalah perkiraan dari baris lampiran, yang sebagian mewakili kelompok (mis. "26 platform pesan" satu baris).
- **Nilai, ukuran, risiko adalah penilaian** untuk satu pemilik di Windows; berubah bila Works kelak dipakai lebih dari satu orang.
- Paket `latex`, `merman`, `patchmark`, `simulation` (Opencode) dan folder `supabase` (Caveman) tidak dibaca; tidak dinilai.

---

# Lampiran: inventaris mentah per repo

## L.1 Hermes Agent (`458a0046ad6c`)

| Kategori | Fitur | Deskripsi singkat | Bukti | Status |
|---|---|---|---|---|
| Provider & model | 39 paket provider model | anthropic, gemini, openrouter, bedrock, vertex, deepseek, xai, lmstudio, ollama-cloud, dst. sebagai plugin | `hermes-agent/plugins/model-providers/` (39 subfolder) | S |
| Provider & model | Pool kredensial dan fallback | Beberapa kunci per provider, rotasi, cadangan | `agent/credential_pool*.py`, `agent/fallback*.py` | S |
| Provider & model | Login langganan (Codex, Qwen, Nous) | Provider `openai-codex`, `qwen-oauth`, `nous` | `plugins/model-providers/openai-codex`, `qwen-oauth`, `nous` | S |
| Provider & model | `/model`, `/reasoning`, `/fast` | Ganti model, tingkat penalaran, mode cepat per sesi | `hermes_cli/commands.py:191`, `:224`, `:227` | S |
| Provider & model | Mixture of Agents `/moa` | Satu prompt dijalankan lewat preset beberapa model lalu digabung | `hermes_cli/commands.py:168`; `agent/moa*.py` | S |
| Provider & model | Model bantu (auxiliary) per tugas | Model kecil terpisah untuk ringkas, judul, tinjauan | `agent/auxiliary*.py` | S |
| Memori & konteks | MEMORY.md + USER.md beku | Dua berkas kecil, snapshot di prompt sistem | `tools/memory_tool.py:2-5` | S |
| Memori & konteks | Tinjauan latar belajar sendiri | Fork agent menulis memori/skill setelah giliran | `agent/background_review.py:1-6` | S |
| Memori & konteks | `/refine` | Tinjau percakapan sekarang, simpan pelajaran | `hermes_cli/commands.py:158` | S |
| Memori & konteks | `session_search` | Cari percakapan lama | `tools/session_search_tool.py:950` | S |
| Memori & konteks | Penyedia memori pihak ketiga | byterover, retaindb sebagai plugin | `plugins/memory/` | S |
| Memori & konteks | Kompresi konteks `/compress` | Ringkas percakapan, manual atau otomatis | `hermes_cli/commands.py:115`; `agent/context_compressor*.py` | S |
| Memori & konteks | `/rewind`, `/undo`, `/retry`, `/branch` | Kembali ke prompt lama untuk sunting/cabang; cabang sesi | `hermes_cli/commands.py:100`, `:103`, `:105`, `:110` | S |
| Memori & konteks | Berkas konteks proyek | AGENTS.md dan sejenisnya dimuat dan dipindai | `agent/context_file*.py`; `tools/threat_patterns.py:1-9` | S |
| Memori & konteks | Linimasa belajar `/journey` | Graf dan linimasa apa yang dipelajari | `hermes_cli/commands.py:142`; `agent/learning_graph.py` | S |
| Tool/skill/plugin/MCP | Tool berkas, terminal, proses | `read_file`, `write_file`, `patch`, `search_files`, `terminal`, `process_manage` | `tools/file_tools.py:1421-1448`, `terminal_tool.py:1875`, `process_registry.py:2706` | S |
| Tool/skill/plugin/MCP | Web search/extract multi-penyedia | 11 penyedia (tavily, exa, brave, searxng, ddgs, firecrawl, dst.) | `tools/web_tools.py:563-570`; `plugins/web/` | S |
| Tool/skill/plugin/MCP | `execute_code` | Kode Python memanggil tool lewat RPC | `tools/code_execution_tool.py:945` | S |
| Tool/skill/plugin/MCP | Browser | Otomasi browser lokal, CDP, cloud (browserbase), profil asli, brankas | `tools/browser_tool.py`, `browser_cdp_tool.py:503`, `browser_vault_tool.py:737`; `plugins/browser/` | S |
| Tool/skill/plugin/MCP | Computer use | Kendali desktop | `tools/computer_use_tool.py:11` | S |
| Tool/skill/plugin/MCP | Skill: daftar, lihat, kelola, bundel | `skills_list`, `skill_view`, `skill_manage`, `/bundles` | `tools/skills_tool.py:773`, `:805`, `skill_manager_tool.py:943`; `commands.py:269` | S |
| Tool/skill/plugin/MCP | Curator skill | Umur skill 14/30 hari, arsip, konsolidasi opt-in | `agent/curator.py:1-7`, `:30-34` | S (konsolidasi E) |
| Tool/skill/plugin/MCP | Klien MCP lengkap | OAuth (termasuk device flow), sampling, elicitation, cek kesehatan, cache skema | `tools/mcp_oauth_device.py`, `mcp_tool_sampling.py`, `mcp_elicitation_form.py`, `mcp_tool_health.py` | S |
| Tool/skill/plugin/MCP | Cek malware paket MCP (OSV) | Sebelum `npx`/`uvx`, tanya OSV untuk advisori MAL-* | `tools/osv_check.py:1-6` | S |
| Tool/skill/plugin/MCP | Katalog plugin | Indeks plugin yang bisa dipasang | `plugin-catalog/` (tidak dibaca isinya) | S |
| Tool/skill/plugin/MCP | Gambar, video, TTS, vision | `image_generate` (8 penyedia), `video_generate` (4), `text_to_speech`, `vision_analyze`, `video_analyze` | `tools/image_generation_tool.py:1054`, `video_generation_tool.py:367`, `tts_tool.py:687`, `vision_tools.py:1035`, `:1197` | S |
| Tool/skill/plugin/MCP | LSP | Diagnostik bahasa untuk agent | `agent/lsp/` | S |
| Orkestrasi & subagen | `delegate_task` | Subagen, asinkron, bisa dilanjutkan, log langsung | `tools/delegate_tool.py:980`; `tools/async_delegation.py` | S |
| Orkestrasi & subagen | Kanban multi-agent | Papan tugas dengan dispatcher | `tools/kanban_tools.py`; `plugins/kanban/`; `commands.py:292` | S |
| Orkestrasi & subagen | `/goal`, `/subgoal`, `/plan` | Tujuan persisten dengan kriteria tambahan; mode rencana | `commands.py:151`, `:166`, `:170` | S |
| Orkestrasi & subagen | `/steer`, `/queue`, `/busy` | Sisipkan pesan setelah tool call berikut; antre prompt; perilaku saat sibuk | `commands.py:145`, `:149`, `:241` | S |
| Orkestrasi & subagen | `/bg`, `/btw` | Sesi latar; pertanyaan sampingan tanpa mengganggu | `commands.py:136`, `:138` | S |
| Orkestrasi & subagen | `/review` | Subagen independen meninjau pekerjaan | `commands.py:160` | S |
| Orkestrasi & subagen | `/worktree` | Buat, daftar, pangkas git worktree | `commands.py:112` | S |
| Orkestrasi & subagen | Backend eksekusi | local, docker (dengan proxy egress), ssh, modal, daytona, vercel sandbox | `tools/environments/*.py`; `commands.py:174` | S |
| Orkestrasi & subagen | Adapter ACP | Hermes sebagai agent di editor | `acp_adapter/` | S |
| Kanal & akses jarak jauh | 26 platform pesan | telegram, whatsapp, discord, slack, signal, matrix, email, sms, teams, line, ntfy, a2a, dst. | `plugins/platforms/` (26 subfolder) | S |
| Kanal & akses jarak jauh | Server API kompatibel OpenAI | Gateway membuka rute gaya OpenAI, run, cron | `gateway/platforms/api_server_openai_routes.py`, `api_server_runs.py` | S |
| Kanal & akses jarak jauh | Webhook masuk | Ingress, filter, penggabungan, pengiriman | `gateway/platforms/webhook*.py` | S |
| Kanal & akses jarak jauh | `/handoff` | Pindahkan sesi ke platform pesan | `commands.py:108` | S |
| Kanal & akses jarak jauh | Suara: `/voice`, `/wake`, TTS streaming | Mode suara, kata bangun, TTS otomatis di kanal | `commands.py:236`, `:239`; `gateway/platforms/base_streaming_tts.py` | S |
| Keamanan & izin | Persetujuan perintah berlapis | Deteksi pola berbahaya, smart approval, lantai keras, `/yolo` | `tools/approval*.py` (±30 modul); `commands.py:219`, `:221` | S |
| Keamanan & izin | Gerbang persetujuan tulis memori/skill | Mati bawaan | `tools/write_approval.py:4-12` | S |
| Keamanan & izin | Pola ancaman dan pemindai skill | 24 pola; pindai statis skill | `tools/threat_patterns.py`; `tools/skills_guard.py:1-8` | S |
| Keamanan & izin | Penyamaran rahasia | Banyak penyamar (kredensial, telepon, DB, brankas) | `agent/redact*.py` | S |
| Keamanan & izin | Henti darurat global (ESTOP) | `hermes pause`: cron, kanban, dan giliran baru berhenti; yang berjalan tidak dibunuh | `agent/estop.py:1-5` | S |
| Keamanan & izin | Checkpoint dan `/rollback`, `/snapshot` | Pulihkan berkas; snapshot konfigurasi/keadaan | `agent/checkpoints*.py`; `commands.py:117`, `:119` | S |
| Penjadwalan & otomasi | Cron | Job, run terlewat, antrean pengiriman, pin model, pindai prompt | `cron/scheduler.py`, `missed_runs.py`, `prompt_scan.py`; `tools/cronjob_tools.py:1281` | S |
| Penjadwalan & otomasi | Blueprint dan saran otomasi | Templat job; saran otomasi yang bisa diterima/ditolak | `cron/blueprint_catalog.py`; `commands.py:283`, `:286` | S |
| Penjadwalan & otomasi | `/loop`, `/heartbeat` | Ulang prompt berkala di sesi; prompt berulang saat idle | `commands.py:154`, `:162` | S |
| Penjadwalan & otomasi | Hook | Hook verifikasi dan hook masukan manusia | `agent/verify_hooks.py`; `tools/human_input_hooks.py` | S |
| UI/UX & onboarding | Aplikasi desktop, TUI, dasbor web | Electron, TUI, web | `apps/desktop/`, `ui-tui/`, `web/` | S |
| UI/UX & onboarding | Onboarding | Alur pertama kali | `agent/onboarding*.py` | S |
| UI/UX & onboarding | Palet perintah, tema, kepribadian | `/palette`, `/skin`, `set_theme`, `/personality` | `commands.py:197`, `:231`, `:320`; `tools/set_theme_tool.py:90` | S |
| UI/UX & onboarding | Tool GUI desktop | preview, anotasi, tur, tip, fokus panel, baca terminal | `tools/preview_tool.py:72`, `annotate_preview_tool.py:86`, `tour_tool.py:153`, `tip_tool.py:76` | S |
| UI/UX & onboarding | Profil terpisah | Beberapa profil Hermes | `commands.py:180` | S |
| UI/UX & onboarding | Maskot (`/pet`, `/hatch`), pencapaian | Hiasan | `commands.py:271`, `:273`; `plugins/hermes-achievements` | S |
| Hemat token & gaya keluaran | Cache prompt | Prefiks beku dan cakupan cache | `agent/prompt_cache*.py` | S |
| Hemat token & gaya keluaran | Pengusiran gambar lama, penumpahan keluaran hook | Buang gambar lama dari konteks; keluaran panjang ke berkas | `agent/image_eviction.py`; `tools/hook_output_spill.py` | S |
| Observabilitas & biaya | `/usage`, `/insights`, `/status`, `/context` | Pemakaian, analitik, status, isi konteks | `commands.py:172`, `:177`, `:324`, `:331` | S |
| Observabilitas & biaya | Trajektori dan evaluasi | Rekam jejak untuk pelatihan; harness evaluasi | `agent/trajectory*.py`; `evals/` | S |
| Lainnya | Impor/ekspor sesi | `/export`, `/import`, `/save` | `commands.py:98`, `:122`, `:124` | S |
| Lainnya | Integrasi khusus | Home Assistant, Feishu, Discord tool, Microsoft Graph, Google Meet | `tools/feishu_doc_tool.py:67`, `tools/microsoft_graph_client.py`, `plugins/google_meet` | S |

## L.2 OpenClaw (`53278c30303f`)

| Kategori | Fitur | Deskripsi singkat | Bukti | Status |
|---|---|---|---|---|
| Provider & model | ±90 ekstensi provider | anthropic, openai, google, groq, openrouter, ollama, lmstudio, litellm, bedrock, dst. | `openclaw/extensions/<nama>/` | S |
| Provider & model | Katalog model | Daftar model dan kapabilitas | `src/model-catalog/` | S |
| Provider & model | Login langganan | `codex`, `github-copilot`, `copilot-proxy`, `opencode` | `extensions/codex`, `github-copilot`, `copilot-proxy` | S |
| Provider & model | Penyedia rahasia eksternal | 1Password, HashiCorp Vault sebagai SecretRef | `extensions/onepassword`; `extensions/vault/openclaw.plugin.json:5` | S |
| Memori & konteks | Memori inti berbasis berkas | Cari, periksa, indeks ulang berkas memori | `extensions/memory-core/openclaw.plugin.json:24` | S |
| Memori & konteks | Active memory | Recall terbatas sebelum jawaban; "Remember" per agent, hanya percakapan privat | `extensions/active-memory/openclaw.plugin.json:11` | S |
| Memori & konteks | Memori vektor LanceDB | Auto-recall, auto-capture | `extensions/memory-lancedb/openclaw.plugin.json:11` | S |
| Memori & konteks | Memory wiki | Kompilator wiki, ramah Obsidian | `extensions/memory-wiki/openclaw.plugin.json:15` | S |
| Memori & konteks | Knowledge berbukti | Pengetahuan dengan bukti yang bisa diperiksa | `extensions/knowledge/openclaw.plugin.json:8` | S |
| Memori & konteks | Mesin konteks yang bisa diganti | Registri, pengawas kompaksi, batas byte transkrip | `src/context-engine/registry.ts`, `compaction-watchdog.ts` | S |
| Memori & konteks | Instruksi pribadi | Tool untuk instruksi pribadi | `src/agents/tools/personal-instructions-tool.ts` | S |
| Tool/skill/plugin/MCP | SDK plugin + ±200 ekstensi | Manifes `openclaw.plugin.json` | `src/plugin-sdk/`; `extensions/` | S |
| Tool/skill/plugin/MCP | Skill dan Skill Workshop | Pustaka skill; bengkel pembuatan skill | `src/skills/`; `extensions/skill-workshop/package.json:5` | S |
| Tool/skill/plugin/MCP | Code Mode (QuickJS WASM) | Eksekusi JavaScript terkunci | `extensions/code-mode-quickjs/openclaw.plugin.json:4` | S |
| Tool/skill/plugin/MCP | Deep research | Riset terbatas dengan temuan bersumber dan celah eksplisit | `extensions/deep-research/openclaw.plugin.json:4` | S |
| Tool/skill/plugin/MCP | Web fetch/search terjaga | Ambil web dengan atribut dan visibilitas | `src/agents/tools/web-fetch.ts`, `web-guarded-fetch.ts`, `web-search.ts` | S |
| Tool/skill/plugin/MCP | PDF, gambar, video, musik, TTS | Tool media generatif dan analisis | `src/agents/tools/pdf-tool.ts`, `image-generate-tool.ts`, `video-generate-tool.ts`, `music-generate-tool.ts`, `tts-tool.ts` | S |
| Tool/skill/plugin/MCP | Keluaran terstruktur dan tugas LLM JSON | Tool keluaran terstruktur; plugin tugas JSON-saja | `src/agents/tools/structured-output-tool.ts`; `extensions/llm-task/package.json:5` | S |
| Tool/skill/plugin/MCP | Peninjau diff | Penampil diff hanya-baca | `extensions/diffs/package.json:4` | S |
| Tool/skill/plugin/MCP | Transfer berkas antar-node | `file_fetch`, `dir_list`, `dir_fetch`, `file_write` | `extensions/file-transfer/package.json:4` | S |
| Tool/skill/plugin/MCP | Computer, screen, terminal | Kendali komputer, layar, terminal | `src/agents/tools/computer-tool.ts`, `screen-tool.ts`, `terminal-tool.ts` | S |
| Tool/skill/plugin/MCP | MCP + relay/event | Klien MCP; relay dan event | `src/mcp/`; `extensions/mcp-relay`, `mcp-events` | S |
| Tool/skill/plugin/MCP | Impor dari agent lain | Claude Code/Desktop, Hermes | `extensions/migrate-claude/openclaw.plugin.json:8`; `extensions/migrate-hermes` | S |
| Orkestrasi & subagen | Sesi antar-agent | spawn, send, list, history, yield, search | `src/agents/tools/sessions-spawn-tool.ts`, `sessions-send-tool.ts`, `sessions-list-tool.ts` | S |
| Orkestrasi & subagen | Subagen, delegasi, goal | `subagents-tool`, `openclaw-delegate-tool`, `goal-tools` | `src/agents/tools/subagents-tool.ts`, `goal-tools.ts` | S |
| Orkestrasi & subagen | Workboard dan Boards | Kartu kerja dengan dispatch pekerja; papan | `extensions/workboard/openclaw.plugin.json:22`; `src/boards/` | S |
| Orkestrasi & subagen | Lobster | Pipeline bertipe dengan persetujuan yang bisa dilanjutkan | `extensions/lobster/openclaw.plugin.json:8` | S |
| Orkestrasi & subagen | Auto Review | Tinjauan otomatis terikat sandbox | `extensions/autoreview/package.json:5` | S |
| Orkestrasi & subagen | ACP, A2A | Protokol agent-klien dan agent-ke-agent | `src/acp/`; `extensions/a2a`, `acpx` | S |
| Orkestrasi & subagen | Pekerja awan dan sandbox | Crabbox, OpenShell | `extensions/crabbox/package.json:5`; `extensions/openshell/package.json:4` | S |
| Kanal & akses jarak jauh | Gateway berautentikasi 4 mode | token, password, Tailscale, proxy tepercaya | `src/gateway/auth.ts:57-60` | S |
| Kanal & akses jarak jauh | Identitas perangkat Ed25519 + scope | 11 scope operator | `src/infra/device-identity.ts:1`; `src/gateway/operator-scopes.ts:1-11` | S |
| Kanal & akses jarak jauh | Web Push dan push iOS | Notifikasi persetujuan | `src/gateway/approval-web-push.ts:1-2`; `exec-approval-ios-push.ts` | S |
| Kanal & akses jarak jauh | ±25 kanal pesan | telegram, whatsapp, discord, slack, signal, imessage, matrix, msteams, line, sms, irc, nostr, twitch, zalo, dst. | `extensions/<kanal>/` | S |
| Kanal & akses jarak jauh | Aplikasi asli + node host | Android, iOS, macOS, Linux; node menjalankan perintah/kamera/layar | `apps/android`, `apps/ios`, `apps/macos`; `src/node-host/` | S |
| Kanal & akses jarak jauh | Talk, panggilan suara, bot rapat | Mode suara; telepon Twilio/Telnyx/Plivo; Meet/Zoom/Teams | `src/talk/`; `extensions/voice-call/openclaw.plugin.json:9`; `extensions/google-meet`, `zoom-meetings` | S |
| Kanal & akses jarak jauh | Berbagi sesi hanya-baca | Sesi terlihat di gateway berpasangan | `extensions/session-share/package.json:5` | S |
| Kanal & akses jarak jauh | Tool `message` dan polling | Kirim pesan lintas kanal dengan kebijakan sumber; jajak pendapat | `src/agents/tools/message-tool.ts`, `message-tool-source-policy.ts` | S |
| Keamanan & izin | Persetujuan eksekusi | allow-once/always/deny, batas waktu, pemulihan | `src/gateway/exec-approval-manager.ts:81-83`, `:707` | S |
| Keamanan & izin | Doctor | Pemeriksaan kesehatan: konfigurasi, autentikasi gateway, cron, model, kebijakan | `src/flows/doctor-*.ts`; `extensions/policy/package.json:5` | S |
| Keamanan & izin | Audit dan rahasia | Modul audit; pengelolaan rahasia dan tool `secrets` | `src/audit/`; `src/secrets/`; `src/agents/tools/secrets-tool.ts` | S |
| Keamanan & izin | Akses pengunjung | Hibah akses lewat Cloudflare Access | `extensions/visitor-access/package.json:5` | S (internal) |
| Penjadwalan & otomasi | Cron + tool cron | Job, batas pembuat, daftar-sendiri | `src/cron/`; `src/agents/tools/cron-tool.ts` | S |
| Penjadwalan & otomasi | Auto-reply | Balasan otomatis di kanal | `src/auto-reply/` | S |
| Penjadwalan & otomasi | Advisor berkala | Agent penasihat periodik | `extensions/advisor/package.json:5` | S |
| Penjadwalan & otomasi | Saran tugas | Tool saran tugas | `src/agents/tools/task-suggestion-tools.ts` | S |
| Penjadwalan & otomasi | Hook | Hook siklus hidup | `src/hooks/` | S |
| UI/UX & onboarding | Wizard onboarding dan setup kanal | Alur setup interaktif dan non-interaktif | `src/wizard/`; `src/commands/onboard-non-interactive`; `src/flows/channel-setup.ts` | S |
| UI/UX & onboarding | Control UI web, TUI, dasbor | Antarmuka web dan terminal | `ui/`; `src/tui/`; `src/agents/tools/dashboard-tool.ts` | S |
| UI/UX & onboarding | Canvas, kartu progres, kartu sesi, tema | Permukaan visual yang dikendalikan agent | `src/canvas/`; `src/agents/tools/progress-card-tool.ts`, `theme-tool.ts`; `src/session-cards/` | S |
| UI/UX & onboarding | Logbook | Jurnal kerja dari tangkapan layar node berkala | `extensions/logbook/openclaw.plugin.json:10` | S |
| Hemat token & gaya keluaran | tokenjuice | Pemadatan keluaran exec | `extensions/tokenjuice/package.json:4` | S |
| Observabilitas & biaya | OpenTelemetry dan Prometheus | Ekspor metrik, jejak, log | `extensions/diagnostics-otel/openclaw.plugin.json:5`; `extensions/diagnostics-prometheus` | S |
| Observabilitas & biaya | Trajektori, tangkap proxy, status | Rekam jejak; tangkap lalu lintas; status | `src/trajectory/`; `src/proxy-capture/`; `src/status/` | S |
| Observabilitas & biaya | Laporan tim | Laporan harian/mingguan dari GitHub dan Discord | `extensions/team-reports/openclaw.plugin.json:12` | S |
| Lainnya | Tool GitHub | Status identitas dan publikasi | `src/agents/tools/github-publish-tool.ts` | S |
| Lainnya | Geolokasi, FaceTime, Bonjour | Integrasi perangkat | `extensions/geolocation`, `facetime`, `bonjour` | S |

## L.3 Opencode (`a0777f318202`)

| Kategori | Fitur | Deskripsi singkat | Bukti | Status |
|---|---|---|---|---|
| Provider & model | ±38 provider + ±55 protokol | Adapter per provider dan per protokol API | `opencode/packages/ai/src/providers/*.ts`, `packages/ai/src/protocols/` | S |
| Provider & model | Katalog model models.dev | Daftar model, harga, batas; snapshot 8,2 MB ikut dikirim | `packages/core/src/models-dev.ts:19`, `:22-23` | S |
| Provider & model | Provider lewat konfigurasi | Tambah provider tanpa kode | `packages/core/src/config/plugin/provider.ts:27-44` | S |
| Provider & model | `auth login/list/switch/export/import/logout` | Banyak akun per provider, ganti akun, ekspor/impor kredensial | `packages/cli/src/commands/handlers/auth/login.ts:21-28`, `switch.ts`, `export.ts`, `import.ts` | S |
| Provider & model | Login langganan ChatGPT, Copilot, Claude Agent SDK | OAuth langganan sebagai provider | `packages/core/src/plugin/provider/chatgpt.ts:22-31`; `packages/core/src/github-copilot.ts` | S |
| Provider & model | Coba ulang model berbatas | Mundur eksponensial 2–10 dtk, 10 kali; `retry-after` dibatasi | `packages/core/src/model-retry.ts:11`, `:22` | S |
| Provider & model | Varian model | Varian (mis. tingkat penalaran) per model | `packages/core/src/variant.ts` | S |
| Memori & konteks | Penemuan instruksi | AGENTS.md global, proyek terdekat ke terjauh, dan instruksi jarak jauh (URL) | `packages/core/src/instruction-discovery.ts:11`, `:30` | S |
| Memori & konteks | Kompaksi sesi | Ringkas otomatis | `packages/core/src/session/compaction.ts` | S |
| Memori & konteks | Revert dan snapshot | Snapshot pohon berkas beralamat-isi; kembalikan sesi | `packages/core/src/snapshot.ts:45`; `session/revert.ts` | S |
| Memori & konteks | Pindah/transfer sesi | Sesi dipindah antar lokasi | `packages/core/src/session/move.ts`, `transfer.ts` | S |
| Memori & konteks | Referensi repo jarak jauh | Checkout pelacak lokal untuk rujukan Git jarak jauh | `packages/core/src/repository-cache.ts:2` | S |
| Tool/skill/plugin/MCP | Tool bawaan | read, write, edit, patch, glob, grep, shell, webfetch, websearch, todo, question, skill, subagent, artifact, image-generate, file-diff | `packages/core/src/tool/plugin/*.ts` (20 berkas) | S |
| Tool/skill/plugin/MCP | Codemode | Model menulis kode yang memanggil tool; bisa ditangguhkan dan dilanjutkan | `packages/codemode/src/tool.ts`; `packages/core/src/codemode/execution.ts` | S |
| Tool/skill/plugin/MCP | MCP: add/auth/list/logout, resource, event | Klien MCP dengan OAuth, resource, event | `packages/cli/src/commands/handlers/mcp/*.ts`; `packages/core/src/tool/plugin/mcp-resource.ts`, `mcp-events.ts` | S |
| Tool/skill/plugin/MCP | Plugin: add/check/list/update/remove | Sistem plugin dengan inventaris dan pemeriksaan | `packages/cli/src/commands/handlers/plugin/*.ts` | S |
| Tool/skill/plugin/MCP | Skill | Penemuan dan instruksi skill | `packages/core/src/skill/discovery.ts` | S |
| Tool/skill/plugin/MCP | Formatter setelah sunting | Format otomatis berkas yang disunting | `packages/core/src/formatter.ts` | S |
| Tool/skill/plugin/MCP | Formulir bertingkat | Formulir pertanyaan dengan syarat `when` | `packages/core/src/form.ts:264-272` | S |
| Tool/skill/plugin/MCP | Artifact | Artefak tersimpan dan disajikan lewat HTTP | `packages/core/src/artifact.ts:193` | S |
| Tool/skill/plugin/MCP | Web search dengan pendinginan penyedia | Beberapa penyedia, persetujuan, cooldown | `packages/core/src/websearch.ts:161` | S |
| Tool/skill/plugin/MCP | Video generation | Job diterima lalu dipoll server | `packages/core/src/video-generation.ts:24` | S |
| Orkestrasi & subagen | Subagen dengan batas kedalaman | Subagen sebagai job; kedalaman dibatasi | `packages/core/src/session/subagent-job.ts`, `subagent-depth.ts` | S |
| Orkestrasi & subagen | Sesi latar dan inbox | Sesi berjalan di latar; kotak masuk | `packages/core/src/session/background.ts`, `inbox.ts` | S |
| Orkestrasi & subagen | Job dengan pemulihan | Job dipulihkan setelah restart | `packages/core/src/job/recovery.ts` | S |
| Orkestrasi & subagen | Worktree dan workspace | Strategi worktree; driver workspace | `packages/core/src/worktree/strategies.ts`; `workspace/driver.ts` | S |
| Orkestrasi & subagen | PTY persisten | Terminal yang hidup lintas koneksi lewat daemon | `packages/core/src/persistent-pty/daemon.ts` | S |
| Orkestrasi & subagen | ACP | Opencode sebagai agent editor | `packages/cli/src/commands/handlers/acp.ts` | S |
| Kanal & akses jarak jauh | `serve` + `pair` + klien | Server HTTP, pairing klien, SDK | `packages/cli/src/commands/handlers/serve.ts`, `pair.ts`; `packages/server/src/auth.ts` | S |
| Kanal & akses jarak jauh | Layanan sistem | `service start/stop/status/restart` | `packages/cli/src/commands/handlers/service/*.ts` | S |
| Kanal & akses jarak jauh | Suara | Sesi suara real-time lewat provider | `packages/core/src/voice.ts:60-69` | S |
| Kanal & akses jarak jauh | Plugin GUI: ssh, wsl, pairing, browser, terminal, review, Microsoft Office | Plugin antarmuka desktop | `packages/gui-plugins/src/` (subfolder) | S |
| Keamanan & izin | Izin tersimpan | Aturan izin disimpan per lokasi | `packages/core/src/permission/saved.ts` | S |
| Keamanan & izin | Kebijakan terkelola | Pernyataan kebijakan organisasi; yang dimuat lebih awal menang | `packages/core/src/managed-policy.ts:9`, `:28` | S |
| Keamanan & izin | Penyamaran rahasia (debug) | `debug redact` | `packages/cli/src/commands/handlers/debug/redact.ts` | S |
| Penjadwalan & otomasi | Automation | Otomasi dengan pembuat, kode, dan event | `packages/core/src/automation/author.ts`, `code.ts`, `event.ts` | S |
| UI/UX & onboarding | TUI, aplikasi web, desktop | Tiga antarmuka | `packages/tui/src/app.tsx`; `packages/app/src/`; `packages/desktop/src/` | S |
| UI/UX & onboarding | Bunyi perhatian | Bunyi saat agent butuh perhatian | `packages/tui/src/attention-sounds.node.ts` | S |
| UI/UX & onboarding | `mini` | Mode ringkas satu baris | `packages/cli/src/commands/handlers/mini.ts` | S |
| UI/UX & onboarding | Tema, tips | Paket tema; tips di aplikasi | `packages/theme/`; `packages/app/src/tips` | S |
| Hemat token & gaya keluaran | Keluaran tool dipotong ke berkas | Keluaran panjang disimpan, model menerima potongan | `packages/core/src/tool-output.ts` | S |
| Observabilitas & biaya | `stats`, pemakaian sesi | Statistik sesi dan pemakaian | `packages/cli/src/commands/handlers/stats.ts`; `packages/core/src/session/stats.ts`, `usage.ts` | S |
| Observabilitas & biaya | Batas pemakaian (Console) | Anggaran dari OpenCode Console | `packages/core/src/usage-limits.ts:23`, `:75` | S (butuh layanan Console) |
| Lainnya | Ekspor/impor sesi | `session export/import/list/delete` | `packages/cli/src/commands/handlers/session/*.ts` | S |
| Lainnya | Paket khusus | latex, merman (diagram), patchmark, simulation | `packages/latex`, `merman`, `patchmark`, `simulation` (tidak dibaca isinya) | belum terverifikasi |

## L.4 Orca (`37beab43271f`)

| Kategori | Fitur | Deskripsi singkat | Bukti | Status |
|---|---|---|---|---|
| Provider & model | ±30 CLI agent didukung | claude, codex, gemini, cursor, copilot, opencode, hermes, qwen-code, kiro, droid, amp, pi, dst. | `orca/src/main/<agent>/` (satu folder per agent) | S |
| Provider & model | Banyak akun Claude/Codex/Cursor/Grok | Ganti akun per sesi; autentikasi runtime | `src/main/claude-accounts/runtime-auth/environment.ts:8-21`; `src/main/codex-accounts/` | S |
| Provider & model | Deteksi agent terpasang | Preflight mencari CLI yang ada | `src/main/preflight/installed-agent-detection.ts` | S |
| Memori & konteks | AI Vault | Pindai, cari, dan serah-terima sesi lama semua agent | `src/main/ai-vault/session-scanner.ts:44`; `session-handoff-snapshot.ts:22-23`; `src/main/ai-vault-search/` | S |
| Memori & konteks | Lanjutkan sesi agent | Sesi agent dilanjutkan setelah tutup | `src/renderer/src/components/agent-session-continuation/` | S |
| Tool/skill/plugin/MCP | Browser tertanam untuk agent | Panel browser, backend agent-browser, impor cookie dan kata sandi | `src/main/browser/browser-backend.ts`; `src/main/browser-passwords/` | S |
| Tool/skill/plugin/MCP | Computer use | Sidecar kendali komputer | `src/main/computer/computer-sidecar.ts`; `skills/orca-computer-use` | S |
| Tool/skill/plugin/MCP | Emulator Android/iOS | Agent mengendalikan emulator | `src/main/emulator/`; `skills/orca-emulator` | S |
| Tool/skill/plugin/MCP | Skill terbundel dan plugin | Pasang skill ke agent; sistem plugin | `src/main/skills/`; `src/main/plugins/`; `skills/orca-plugin-authoring` | S |
| Tool/skill/plugin/MCP | Integrasi tiket dan forge | GitHub, GitLab, Bitbucket, Gitea, Azure DevOps, Linear, Jira | `src/main/github/`, `gitlab/`, `linear/`, `jira/` | S |
| Tool/skill/plugin/MCP | Notebook | Kernel Python | `src/main/notebook/notebook-kernel.ts` | S |
| Orkestrasi & subagen | Worktree per tugas | Satu workspace = satu worktree; hook setup | `src/main/workspaces/`; `src/main/workspace-hooks/effective-hook-config.ts` | S |
| Orkestrasi & subagen | Orkestrasi lintas agent | dispatch, gate, pesan, pemulihan, run, tugas | `src/cli/orchestration/` (30 modul); `skills/orchestration/SKILL.md:18-22` | S |
| Orkestrasi & subagen | Status agent lewat hook dan OSC 7501 | Tahu agent sedang bekerja, menunggu, atau butuh izin | `src/main/agent-hooks/README.md:1-12` | S |
| Orkestrasi & subagen | Jalur stream-json Claude dan app-server Codex | Menjalankan CLI resmi, membaca keluaran terstruktur | `src/main/claude/claude-stream-json-connection.ts:4-5`; `src/main/codex-cli/codex-read-only-app-server-args.ts:3-9` | S |
| Orkestrasi & subagen | VM sementara, SSH, WSL | Agent di VM sekali pakai, host jarak jauh, WSL | `src/main/ephemeral-vm/`; `src/main/ssh/`; `src/main/wsl/` | S |
| Orkestrasi & subagen | Grup proyek | Workspace multi-repo | `src/main/project-groups/` | S |
| Kanal & akses jarak jauh | Aplikasi seluler | Aplikasi pendamping | `mobile/` | S |
| Kanal & akses jarak jauh | Layanan cloud | Backend cloud, konektor, artefak cloud | `cloud/`; `src/main/connector-cloud/` | S |
| Kanal & akses jarak jauh | Percakapan eksternal | Pesan dari konektor luar ke agent dengan tanda terima | `src/main/external-conversations/external-conversation-delivery-receipts.ts` | S |
| Keamanan & izin | Kepercayaan workspace | Hook setup hanya jalan di worktree tepercaya | `src/main/workspace-hooks/created-worktree-setup-trust.ts` | S |
| Keamanan & izin | Penjaga alamat pratinjau tautan | Cegah SSRF saat mengambil pratinjau | `src/main/link-preview/link-preview-address-guard.ts` | S |
| Penjadwalan & otomasi | Automations | Otomasi yang meluncurkan agent | `src/main/automations/automation-service.ts` | S |
| Penjadwalan & otomasi | Tetap terjaga saat agent bekerja | Cegah tidur selama agent aktif | `src/main/power/agent-awake-service.ts` | S |
| UI/UX & onboarding | Terminal bersekat + editor + panel browser | Workbench per worktree | `src/renderer/src/components/TerminalWorkbenchContainer.tsx` | S |
| UI/UX & onboarding | Quick Open, Cmd-J | Buka cepat berkas/workspace | `src/renderer/src/components/QuickOpen.tsx`; `components/cmd-j/` | S |
| UI/UX & onboarding | Tinjauan PR dan komentar | Halaman PR, komentar ke agent | `src/renderer/src/components/PullRequestPage.tsx`; `src/main/source-control/` | S |
| UI/UX & onboarding | Dikte suara lokal | Model ucapan lokal diunduh; atau transkripsi OpenAI | `src/main/speech/model-manager.ts`; `openai-transcription-client.ts` | S |
| UI/UX & onboarding | Impor konfigurasi terminal dan tema | Ghostty, Kitty, Warp | `src/main/terminal-config-import/`; `src/main/warp-themes/` | S |
| UI/UX & onboarding | Environment doctor | Periksa git, host, setup | `src/main/environment-doctor/environment-doctor-check.ts` | S |
| UI/UX & onboarding | Port dan URL yang diiklankan | Deteksi server dev dari keluaran terminal | `src/main/ports/advertised-url-watcher.ts` | S |
| UI/UX & onboarding | Teks otomatis | Pesan commit dibuat agent | `src/main/text-generation/commit-message-text-generation.ts` | S |
| Observabilitas & biaya | Pemakaian Claude/Codex/opencode | Token tertagih, harga model, atribusi otomasi | `src/main/claude-usage/claude-billable-tokens.ts`, `claude-model-pricing.ts` | S |
| Observabilitas & biaya | Batas laju langganan | Ringkasan bucket rate limit per akun | `src/main/rate-limits/rate-limit-bucket-summary.ts` | S |
| Observabilitas & biaya | Statistik sesi agent | Perekam transisi keadaan | `src/main/stats/agent-session-transition-recorder.ts` | S |
| Observabilitas & biaya | Hang watchdog dan memori | Tangkap macet; pantau memori proses | `src/main/hang-watchdog/`; `src/main/memory/collector.ts` | S |
| Lainnya | Notifikasi sadar-kehadiran | Notifikasi hanya saat pemilik tidak di depan aplikasi | `src/main/notifications/desktop-away-state.ts` | S |
| Lainnya | Telemetri dan pengingat bintang | Telemetri produk; kartu minta bintang | `src/main/telemetry/`; `src/main/star-nag/` | S |

## L.5 Ponytail (`96608e078b2d`)

| Kategori | Fitur | Deskripsi singkat | Bukti | Status |
|---|---|---|---|---|
| Hemat token & gaya keluaran | Skill `ponytail` | Aturan "perubahan terkecil yang tuntas", 52 baris | `ponytail/skills/ponytail/SKILL.md` | S |
| Hemat token & gaya keluaran | Tingkat off/lite/full/ultra/review | Mode disimpan dan disuntik ulang tiap sesi | `hooks/ponytail-config.js:5`, `:17-18`; `hooks/ponytail-mode-tracker.js:66-69` | S |
| Hemat token & gaya keluaran | Suntik aturan ke subagen | Subagen menerima aturan yang sama | `hooks/ponytail-subagent.js` | S |
| Hemat token & gaya keluaran | Peta repo | Peta ringkas repo disuntik ke konteks | `hooks/ponytail-map.js:16` | S |
| Hemat token & gaya keluaran | Angka hemat | Benchmark agentik | `benchmarks/README.md:7-11`; `benchmarks/results/2026-10-07-agentic.md:1-40` | klaim, belum terbukti (tidak diulang) |
| Tool/skill/plugin/MCP | `ponytail-audit`, `-review`, `-debt`, `-gain`, `-help` | Audit repo, tinjau diff, daftar utang, laporan hemat | `skills/ponytail-audit/`, `ponytail-review/`, `ponytail-debt/`, `ponytail-gain/` | S |
| Tool/skill/plugin/MCP | Manifes multi-host | Claude Code, Codex, Cursor, opencode, OpenClaw, Gemini, pi | `.claude-plugin/`, `.codex-plugin/`, `gemini-extension.json` | S |
| UI/UX & onboarding | Statusline dan band | Lencana mode di baris status | `hooks/band/`; skrip statusline | S |

## L.6 Caveman (`9b243662ff98`)

| Kategori | Fitur | Deskripsi singkat | Bukti | Status |
|---|---|---|---|---|
| Hemat token & gaya keluaran | Skill `caveman` (+ ultracave, megacave) | Gaya jawaban padat, 89 baris; tingkat lebih ekstrem | `caveman/skills/caveman/SKILL.md`; `skills/ultracave`, `megacave` | S |
| Hemat token & gaya keluaran | Pelacak mode | Hook menyimpan dan menyuntik ulang mode | `src/hooks/caveman-mode-tracker.js:186`, `:236-237` | S |
| Hemat token & gaya keluaran | Engine kompresi | 12 kompresor: json, log, diff, html, terminal, tabel, hasil pencarian, axtree, kode, dst.; bisa dipulihkan lewat handle | `engine/README.md:5-20`; `engine/` | S |
| Hemat token & gaya keluaran | Proxy | Proxy di depan API provider yang memadatkan permintaan | `proxy/README.md:1-8` | S |
| Hemat token & gaya keluaran | `caveman-shrink` | Memadatkan katalog tool MCP/OpenAI; lossy pada deskripsi | `shrink/README.md:3-9` | S |
| Hemat token & gaya keluaran | `caveman-compress` | Memadatkan berkas memori/instruksi | `skills/caveman-compress/` | S |
| Hemat token & gaya keluaran | Angka hemat 3% / 35% | Angka di README | `README.md:145`; `evals/README.md:9-20` | klaim, belum terbukti (tidak diulang) |
| Hemat token & gaya keluaran | Pemilih model otomatis | Pilih model murah untuk tugas ringan | `README.md:222-230` | klaim, belum terbukti |
| Tool/skill/plugin/MCP | Server MCP kompresi | `caveman_compress`, `_retrieve`, `_stats`, `_toon_encode`, `_toon_decode` | `mcp/README.md:3-7`, `:31-39` | S |
| Tool/skill/plugin/MCP | `caveman-browse` | Server MCP browser; pohon aksesibilitas dipadatkan | `browse/README.md:3-8` | S |
| Tool/skill/plugin/MCP | Skill disiplin kerja | investigate-first, surgical-patch, safe-refactor, verify-and-stop, lean-build, migration | `skills/investigate-first/`, `surgical-patch/`, `verify-and-stop/` | S |
| Tool/skill/plugin/MCP | Skill bantu | commit, review, evidence-review, explore, discover, learn, optimize, stats, setup | `skills/caveman-commit/`, `caveman-review/`, `caveman-stats/` | S |
| Memori & konteks | `cavemem` | Memori SQLite + BM25: remember, recall, supersede, history, forget; teks mentah disimpan dulu | `mem/README.md:3-9`, `:53` | S |
| Orkestrasi & subagen | Cavecrew | Tiga subagen sempit: investigator, builder (maks 2 berkas), reviewer | `agents/`; `skills/cavecrew/SKILL.md` | S |
| Orkestrasi & subagen | Delegasi MCP | Server MCP untuk mendelegasikan ke agent lain | `agents/delegate/caveman-delegate-mcp.mjs` | S |
| Observabilitas & biaya | `subagent-tax` | Mengukur ukuran prefiks (prompt sistem + skema tool) tiap harness, lokal | `packages/subagent-tax/README.md:1-10` | S |
| Observabilitas & biaya | `caveman-stats` | Statistik hemat; semua angka ditandai `inferred` | `src/hooks/caveman-stats.js`; `mcp/README.md:7` | S |
| Kanal & akses jarak jauh | Ekstensi browser | Menambah instruksi caveman ke pesan di ChatGPT/Claude/Gemini | `extension/README.md:3-10` | S |
| Lainnya | Resep integrasi SDK | 12 resep (anthropic, openai, langchain, litellm, dst.) | `integrations/recipes/` | S |
| Lainnya | Backend Supabase | Fungsi dan migrasi (tujuan tidak dibaca) | `supabase/` | belum terverifikasi |
