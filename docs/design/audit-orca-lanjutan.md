# Audit lanjutan: kode Orca, kode Works, dan adaptasi yang cocok dengan arsitektur

Tanggal: 2026-10-25. Melengkapi [audit-orca.md](audit-orca.md) (tinjauan fitur). Kali ini yang dibaca: kode dan dokumen Orca (`stablyai/orca`, rilis v1.4.240 tanggal 2026-10-25) dan kode Works di cabang `fase-15-5-otomasi` (HEAD `189ec1d`, 15.4 sudah di `main`).

**Batas klaim.** Dari Orca saya membaca README, `AGENTS.md`, `agent-hooks/README.md`, isi tipikal `automations/`, `acp/`, `skills/`, `plugins/`, `native-chat/`, `ai-vault/`, `text-generation/`, `orcad/`, daftar dokumen situs, dan skill resmi. Repo ini berisi ribuan berkas, jadi tidak semua modul dibaca; penilaian per fitur berasal dari berkas yang disebut. Dari Works saya membaca `ARCHITECTURE.md`, `run_manager.py`, `channels.py`, `notifier.py`, `scheduler.py`, `process_manager.py`, `plugin_store.py`, `executor.py`, `remote_server.py`, dan bagian `tools_local.py`/`stream_response.py` yang relevan, ditambah pengalaman menambah tool dan blok prompt di 15.4. Bukan audit penuh 73 ribu baris.

## 1. Temuan penting dulu: celah nyata di Works

**T1. `search_files` mengikuti junction Windows keluar dari folder yang diizinkan (terbukti).** Di `tools_local.py:429` `os.walk(root)` menelusuri semua subfolder, dan satu-satunya penjagaan (`os.path.islink(full)`) hanya menangkap *berkas* symlink. Junction adalah folder dan `islink` bernilai False; berkas di bawahnya bukan symlink, jadi lolos. Uji saya (skrip di scratchpad, folder sementara, tidak mengubah kode): junction `pintasan` di dalam folder diizinkan menuju folder lain, lalu `_search_files({"query": "ISI-RAHASIA"})` mengembalikan isi `rahasia.txt` dari **luar** folder yang diizinkan. Ini jenis celah yang sama dengan yang ditemukan audit 15.4 pada `/learn`, tetapi di tool yang sudah dirilis. Dampak: agent (atau injeksi prompt lewat web/berkas) dapat membaca isi berkas di luar batas izin bila pengguna atau program lain membuat junction di dalam folder izin. Syaratnya junction sudah ada di dalam folder; Works sendiri tidak membuatnya. Perbaikan kecil: pakai pemeriksaan `_stays_inside` (sudah ada di `learn.py`) pada setiap `dirnames` dan berkas. **Belum saya perbaiki** karena sesi utama sedang memakai working tree; sebaiknya jadi irisan `fix-` tersendiri. `list_dir`/`read_file` melewati `resolve_path` yang menormalkan `realpath`, jadi tidak terdampak (tidak saya uji satu per satu).

**T2. Menambah satu tool menyentuh 4+ tempat.** Saat menambah `session_search` dan `about_me_update`, nama tool harus didaftarkan di `tools_memory.MEMORY_TOOL_NAMES`, `subagents.STATIC_TOOLS`/`NOT_SELECTABLE`, `skill_format.WORKS_TOOLS`, dan daftar di `supervisor/pipeline.py` (14 acuan nama-nama itu di kode). Lupa satu = tool tidak tersedia untuk subagent/skill atau test gagal. Ini hambatan arsitektur nyata bagi hampir semua ide di bawah (tiap fitur baru = tool baru). Satu registri tool (nama, tingkat izin, boleh untuk subagent/skill, deskripsi) sudah searah dengan 15.8-b.

**T3. Prompt dirangkai dengan sambung-string berurutan.** Di `stream_response.py` blok `personal`, `project`, `memory`, `skills`, side chat, dan perbaikan diagram ditempel satu per satu ke `system_instruction`. Tiap blok baru menambah baris `dataclasses.replace(...)`, dan tidak ada aturan mana yang stabil (cache) dan mana yang berubah per giliran; penanda `CACHE_BOUNDARY` hanya dipasang di `prompt_builder`. Blok yang saya tambah di 15.4 (personal, project) bersifat stabil tetapi jatuh *setelah* batas cache, jadi tidak ikut dicache. Daftar "bagian prompt" terurut dengan label stabil/dinamis akan memperbaiki biaya dan mencegah blok saling lupa.

**T4. Berkas besar yang jadi titik panas.** `tools_local.py` 1.173 baris, `stream_response.py` 1.070 baris, `resume_response.py` 478, `telegram_gateway.py` 494. Menambah tool eksekusi (agent eksternal, worktree) ke berkas yang sama akan memperparah. Pecah per kelompok tool sebelum menambah.

**T5. Folder `services/agent/` datar dengan ±190 modul.** `code-map.md` dan `test_docs_sync` menjaganya, jadi aman, tetapi navigasi dan batas modul kabur. Pengelompokan paket (mis. `memory/`, `learning/`, `tools/`) bisa bertahap; bukan prioritas.

Yang baik dan perlu dipertahankan: log event tahan restart (`agent_tasks`/`agent_events`), channel layer yang membuat kanal baru tidak menyentuh inti, tidak ada kode plugin berjalan di proses agent, persetujuan + audit di satu jalur, uji gerbang (route inventory, docs sync, pemindai UI) yang sudah menangkap banyak regresi.

## 2. Apa yang ditemukan di kode Orca (di luar daftar fitur)

| Temuan | Bukti | Arti |
|---|---|---|
| **ACP (Agent Client Protocol)**: Orca berbicara JSON-RPC lewat stdio dengan agent (Grok, OpenCode, OMP, Antigravity), lengkap dengan "dialek" per agent, katalog model, izin, kompaksi, dan buka-ulang sesi | `src/main/acp/*` (±30 modul), `jsonl-rpc/` | Cara terstruktur mengendalikan agent CLI tanpa menyalin layar terminal |
| **Status agent dua jalur**: hook terkelola per vendor yang POST ke server loopback, ditambah protokol status dalam aliran terminal (OSC 7501) sebagai cadangan; aturan prioritas jelas | `agent-hooks/README.md` | Pola "satu skema status, banyak produsen" |
| **Automations dengan precheck**: sebelum prompt dijalankan, skrip pemeriksa berjalan (lokal/SSH, keluaran dibatasi); gagal = run dilewati. Pesan penolakan baku agar run yang dilewati bisa digabung | `automations/precheck-runner.ts`, `dispatch-refusal.ts`, `schedule-drift-report.ts` | Hemat panggilan model untuk jadwal yang tidak perlu |
| **Skill di mana-mana**: menemukan skill dari folder skill banyak agent dan plugin Claude, bundel skill, instal dari cloud; stub tipis yang memuat panduan dari biner (`orca skills get`) agar tidak basi | `skills/*`, `skill-skills/`, docs `cli/skills` | Panduan yang versinya selalu cocok dengan program |
| **Sistem plugin dengan proses host sendiri**: registri perintah, audit log, integritas konten (hash), lockfile, proses host terpisah | `plugins/*` (puluhan modul) | Lebih besar dari `plugin_store.py` Works (375 baris) |
| **Pembuatan teks oleh agent**: pesan commit, deskripsi PR, nama percakapan, ringkasan issue Jira lewat agent yang dipilih | `text-generation/*` | Pekerjaan kecil yang sering |
| **AI vault**: memindai transkrip sesi semua CLI agent di disk (Claude, Codex, OpenClaw, Antigravity, ...), termasuk host jauh, untuk cari dan lanjutkan | `ai-vault/*` | Pencarian lintas percakapan sumber luar |
| **Disiplin rekayasa**: tulis-berkas tahan crash (`durable-file-write`), pelindung berkas kredensial, watchdog hang, laporan crash, trust workspace per agent, dokumen keamanan relay dan penyimpanan rahasia headless | `src/main/*`, `docs/reference/*`, `cloud/docs` | Beberapa bisa ditiru murah |
| **Orkestrasi**: Run, Task dengan dependensi, Dispatch, pesan kotak masuk (`worker_done`, `escalation`, `question`, `heartbeat`), decision gate; masih ditandai eksperimental | docs `cli/orchestration` | Model data yang bagus untuk workflow 15.5-g |
| **Mobile**: aplikasi native (Expo) + relay awan (relay, push, fence-broker) | `mobile/`, `cloud/` | Beban operasional besar; ada alternatif lebih murah (lihat B3) |

Catatan: sebagian besar kompleksitas Orca (ratusan modul per vendor, hook per versi CLI, SSH, WSL, VM) ada karena ia harus meniru banyak agent pihak ketiga. Works tidak punya masalah itu, jadi ukuran Orca bukan ukuran yang perlu dikejar.

## 3. Adaptasi yang cocok dengan arsitektur sekarang (tanpa ubah struktur)

Urut dari nilai/biaya terbaik. Semuanya patuh pada aturan Works (persetujuan, audit, UI bahasa Inggris, token desain).

| # | Fitur | Dasar di Orca | Cara di Works | Perkiraan |
|---|---|---|---|---|
| A1 | **Precheck untuk jadwal** | `precheck-runner.ts` | Kolom `precheck` (perintah) di `scheduled_jobs`; dijalankan lewat `executor` host di folder izin, keluaran dipotong, kode keluar != 0 = run dicatat `skipped` (`precheck`) tanpa memanggil model. Pembuatan jadwal dengan precheck butuh kartu persetujuan (eksekusi). Cocok dengan `scheduler.py` yang sudah punya `skipped`/`catch_up`. Masuk 15.5 | 1 irisan kecil |
| A2 | **Satu skema status run + feed aktivitas** | hook status, feed Agents | Normalkan status `running / needs_approval / question / done / failed` (+ pesan satu baris) di `agent_events`; layar "Activity" mengelompokkan menurut status; badge belum dibaca. Pakai `run_manager`, `notifier`, inbox yang ada | 1-2 irisan |
| A3 | **Anotasi diff -> pesan tindak lanjut** | Annotate AI Diff | `chat-diff-view` dan checkpoint diff (15.1-e) sudah ada; tambah komentar per baris yang dikumpulkan menjadi satu pesan | 1 irisan UI |
| A4 | **Indeks transkrip agent lain** | AI vault | Opsional, per folder: baca `~/.claude/projects`, `~/.codex` ke `session_search` dengan izin eksplisit dan penyamaran rahasia. Hanya bila pemilik memakai CLI itu | 1-2 irisan, privasi: butuh persetujuan pemilik |
| A5 | **Temukan skill dari folder agent lain** | `skills/discovery` | Perluas 15.8-d/15.9: pindai folder skill Claude/Codex dan masukkan ke antrean usulan, tidak aktif langsung. Bergabung dengan katalog 15.9 | di dalam 15.9 |
| A6 | **Pembuatan teks kecil** (judul percakapan sudah ada; pesan commit/PR bila ada alat git) | `text-generation` | Pakai role `light` | kecil, hanya bila ada kebutuhan |
| A7 | **Tulis berkas tahan crash + watchdog** | `durable-file-write`, `hang-watchdog` | Untuk file status JSON desktop dan backup; uji `test_event_loop_responsiveness` sudah ada sebagai dasar | kecil |
| A8 | **Anotasi asal baris (AI vs manusia)** | Attribution | Checkpoint sudah mencatat perubahan yang dibuat agent; tampilkan penanda di diff | kecil-menengah |
| A9 | **Panduan versi-cocok** | `orca skills get` | Untuk skill `works-cli` kelak: stub tipis + panduan dimuat dari backend agar tidak basi | ikut B4 |

## 4. Adaptasi yang butuh perubahan arsitektur kecil-sedang

| # | Fitur | Perubahan yang diperlukan | Risiko |
|---|---|---|---|
| B1 | **Delegasi ke agent coding eksternal** (Claude Code, Codex, OpenCode milik pemilik) sebagai tool `coding_agent` | (1) `worktrees.py`: buat/hapus git worktree di folder izin `readwrite`. (2) jenis run baru `external_agent` dengan tabel `agent_runs` (prompt, folder, status, ringkasan, diff). (3) jalankan CLI headless (`claude -p`, `codex exec`) lewat `process_manager` + `executor` host; batas `MAX_CONCURRENT` dinaikkan terpisah. (4) selalu kartu persetujuan (eksekusi + kredensial CLI milik pemilik), hasil kembali sebagai ringkasan + diff, bukan menerima keluaran mentah sebagai perintah. ACP (Orca) bisa menyusul bila CLI headless tidak cukup; mulai dari headless | Menengah-tinggi: agent eksternal punya izin sendiri. Mulai dengan satu agent, worktree wajib, tanpa jaringan tambahan |
| B2 | **Orkestrasi workflow (Run/Task/DAG/gate)** | Model data Orca (Run, Task dengan dependensi, Dispatch, decision gate) menjadi skema untuk workflow 15.5-g: tabel `workflow_tasks` + `workflow_edges`, status bisa dilanjutkan setelah restart. Subagent yang ada menjadi "worker" | Menengah; jangan membangun penjadwal baru, pakai `agent_tasks` |
| B3 | **Pendamping mobile tanpa relay awan** | UI web sudah dilayani listener remote (rute `pair` ada). Jadikan PWA: `manifest`, service worker, **Web Push** dari backend ke langganan browser (kunci VAPID di `secret_store`, tabel `push_subscriptions`). Jalur data tetap Tailscale HTTPS. Orca butuh relay karena memakai push native iOS/Android; PWA menghindarinya. **Perlu diverifikasi**: dukungan Web Push iOS hanya untuk PWA yang dipasang ke layar utama, dan push tetap melewati layanan push Apple/Google (isi pesan perlu dienkripsi payload standar, hanya judul singkat) | Menengah; menambah permukaan serangan, perlu tinjauan keamanan pemilik |
| B4 | **CLI `works` + skill `works-cli`** | Backend sekarang memakai port acak dan token per sesi (aman, tetapi tidak bisa ditemukan CLI). Tambah berkas endpoint di folder data dengan izin hanya pengguna (seperti `endpoint.env` Orca) atau pakai MCP 15.8-a saja. Saya sarankan MCP lebih dulu; CLI hanya bila ada kebutuhan di luar MCP | Rendah-menengah; token di disk perlu ACL ketat |
| B5 | **Registri tool tunggal** (lihat T2) | Satu modul `tool_registry` menjadi sumber untuk nama, tingkat izin, boleh-subagent, boleh-skill; berkas lain membaca darinya. Prasyarat sehat untuk B1, 15.8-b, 15.9 | Rendah, refactor mekanis dengan test yang ada |
| B6 | **Bagian prompt terurut** (lihat T3) | `PromptSection(name, stable, text)` dikumpulkan lalu dirakit; bagian stabil di depan `CACHE_BOUNDARY`. Menghemat biaya dan merapikan 15.4-e/f | Rendah-menengah; ada test cache dan prompt yang harus tetap byte-identik bila diaktifkan bertahap |
| B7 | **Panel log proses latar** | UI membaca buffer `process_manager` (sudah ada, 1 MB per proses) dengan xterm.js hanya-baca; PTY interaktif butuh ConPTY dan ditunda | Rendah (hanya-baca) |
| B8 | **Computer use lewat MCP katalog 15.9, bukan biner native** | Orca membuat tiga biner native per OS. Untuk Works lebih aman memakai server MCP computer-use terkurasi yang tampil dengan tanda berbahaya dan selalu kartu | Tinggi; tinjauan keamanan pemilik |

## 5. Yang tidak cocok atau tidak perlu
Banyak agent CLI sekaligus dengan terminal split, editor Monaco, integrasi GitHub/Linear/Jira native (gunakan MCP), hibernasi PTY, relay awan sendiri, SSH/WSL/VM ephemeral (Works lokal, satu pengguna), telemetri produk, dialek ACP per agent (hanya bila B1 terbukti butuh).

## 6. Urutan yang saya sarankan
1. **Sekarang, terpisah dari fase:** perbaiki T1 (`search_files` dan junction) sebagai `fix-` kecil dengan test regresi; cek juga jalur lain yang memakai `os.walk`/`rglob` pada folder izin.
2. **Sebelum menambah tool baru:** B5 (registri tool) dan pemecahan `tools_local.py`; ini mengurangi risiko semua fase 15.5-15.10.
3. **Di 15.5:** A1 (precheck jadwal) dan A2 (status run + feed aktivitas) menambah nilai besar untuk biaya kecil; B2 menjadi dasar 15.5-g.
4. **Putusan pemilik:** B3 (PWA + Web Push) dan B1 (delegasi agent eksternal). Keduanya menambah kemampuan besar tetapi juga permukaan serangan.
5. **Setelah 15.9:** A3, A4/A5, B6.
6. Tunda B4 dan B8 sampai ada kebutuhan konkret.

## 7. Risiko dan hal yang belum diverifikasi
- Orca berubah harian; fitur eksperimental (orkestrasi, Chat UI, hibernasi, remote server) belum stabil.
- Klaim Web Push iOS/Android pada B3 berasal dari pengetahuan umum saya, bukan dari uji; harus dicek sebelum diputuskan.
- Perkiraan ukuran irisan adalah penilaian kasar, bukan estimasi tim.
- Uji T1 memakai junction sungguhan di Windows; perilaku di Windows lain/OneDrive-reparse tidak diuji.
