# ADR: Claude Code dan Codex sebagai mesin chat Works

Status: **arah disetujui pemilik 2026-11-17; rincian teknis menunggu spike 23-0.** Pelaksanaan: Fase 23 di [rencana-fase-22.md](rencana-fase-22.md). Belum ada implementasi.

## Konteks
Pemilik ingin memilih "Claude Code" atau "Codex" di pemilih model composer (`apps/ui/src/components/model-picker.tsx`), memilih model yang ditawarkan CLI itu, lalu mengobrol lewat CLI tersebut di jendela chat Works, dengan semua kapabilitas Works bisa dipakai CLI. Works menjadi GUI untuk kedua CLI.

Yang ada sekarang: `coding_agent` menjalankan `claude -p --output-format json --restricted` satu-tembak di worktree, MCP dan web dimatikan, token langganan disimpan Works (`services/agent/external_agents.py:1-13`, `:91-93`). Works punya server MCP hanya-baca (`services/agent/mcp_serve.py:1-6`). Rencana 22.5 hanya menambah adapter `codex exec` dengan pola yang sama.

## Keputusan

| ID | Keputusan pemilik |
|---|---|
| K-20 | Semua tool Works tersedia untuk CLI lewat MCP sejak awal; tool tulis lewat kartu izin Works |
| K-21 | Folder kerja dipilih per percakapan dari folder yang diizinkan di Access. Tanpa folder, CLI tetap bisa mengobrol dan memakai tool Works. Folder bisa dipilih atau diganti di tengah sesi, seperti perilaku Works biasa |
| K-22 | 22.5 diganti Fase 23 "Mesin CLI di chat", rilis 1.14.0 setelah 1.13.0. `coding_agent` lama tetap sampai mesin baru stabil, lalu memakai mesin yang sama |
| K-23 | Jadwal, webhook, dan kanal (Telegram, WhatsApp, email) juga boleh memakai CLI |
| K-25 | Disetujui pemilik 2026-11-20: integrasi penuh dengan pola "CLI sebagai otak, Works sebagai penunjang". Selain tool (K-20), CLI memakai skill, server MCP pihak ketiga, plugin, dan subagen Works, ditambah konteks memori. Semuanya lewat Works MCP sesi agar gerbang Works (persetujuan skill, `injection_scan`, pin MCP, cek OSV 22.6-a, `approval_policy`, `audit_log`) tetap berlaku. Fitur di dalam loop CLI (kompaksi, subagen bawaan, memori dan berkas instruksi CLI) tidak digantikan; diterima sebagai batas |
| K-26 | Disetujui pemilik 2026-11-20: CLI boleh memakai subagen bawaannya (Task di Claude Code, subagen Codex) bersama tool `delegate` ke subagen Works. Tool bawaan yang dipanggil subagen CLI (Bash, Edit, Write, WebFetch) tetap lewat kartu izin Works; bila spike 23-0 menunjukkan `--permission-prompt-tool` atau approval app-server tidak mencakup subagen, subagen bawaan CLI dimatikan untuk mesin itu sampai ada jalan keluar |
| K-27 | Disetujui pemilik 2026-11-20: CLI boleh membuat git worktree sendiri, hanya di dalam folder kerja yang diizinkan di Access (termasuk wadah worktree repo itu). Worktree baru terdeteksi Works, tercatat di aktivitas dan `audit_log`, dan tampil sebagai sesi worktree (K-30). Works tidak menghapus worktree buatan CLI secara otomatis; pembersihan ditawarkan ke pemilik dan ditolak bila ada perubahan yang belum di-commit |
| K-28 | Disetujui pemilik 2026-11-20: subagen dan worktree milik CLI tidak dimatikan, melainkan dipantau dan dibatasi. Spike 23-0 butir 8 menjawab cara memantaunya (event apa yang muncul) dan batas apa yang bisa dipasang (jumlah subagen, `--max-turns`, folder) |
| K-29 | Disetujui pemilik 2026-11-20 (UI): subagen yang dijalankan CLI tampil di kartu Subagents pada session rail, sama seperti subagen Works, dengan penanda mesin (Claude Code atau Codex), status, dan aktivitasnya. Bentuk visual pasti mengikuti mockup 23W-0 yang dipilih pemilik |
| K-30 | Disetujui pemilik 2026-11-20 (UI): sesi worktree, baik buatan Works (sub-fase 23W) maupun buatan CLI (K-27), tampil di sidebar riwayat chat di bawah judul sesi induknya, seperti Claude.ai: baris anak berindentasi dengan judul, status, dan nama cabang. Bentuk visual pasti mengikuti mockup 23W-0 yang dipilih pemilik |
| K-24 | `cli_engine/` dibangun netral vendor (kontrak `AgentEngine`, skema event bersama, test kontrak) agar mesin lain, termasuk ACP, cukup satu adapter. Hanya Claude Code dan Codex yang dibangun. Rincian: [arsitektur-mesin-agent.md](arsitektur-mesin-agent.md) |
| K-4, K-5 | Tetap: Works tidak menyimpan token; Claude Code memakai login-nya sendiri, Codex memakai login ChatGPT miliknya |

**Bentuk:** CLI adalah mesin agent untuk percakapan yang memilihnya; Works adalah GUI dan penyedia tool. CLI **tidak** dipakai sebagai "model mentah" di bawah loop agent Works, karena itu mendekati larangan Anthropic memakai kredensial langganan untuk produk sendiri dan membuang loop agent CLI yang justru diinginkan.

## Kemampuan CLI yang dipakai (dokumentasi resmi, diakses 2026-11-17)

| Kebutuhan | Claude Code (`code.claude.com/docs/en/cli-reference`) | Codex (`learn.chatgpt.com/docs/app-server`) |
|---|---|---|
| Sesi hidup | `-p --input-format stream-json --output-format stream-json --verbose`; `--include-partial-messages` untuk teks mengalir | `codex app-server`, JSON-RPC lewat stdio (JSON per baris); `initialize` lalu `initialized` |
| Giliran | satu pesan `user` per baris di stdin | `thread/start`, `turn/start`; `turn/steer` menambah masukan; `turn/interrupt` membatalkan |
| Event | pesan `assistant` (teks, `tool_use`), `user` (`tool_result`), `result` | `item/started`, `item/completed`, `item/agentMessage/delta`, `turn/completed` |
| Model | `--model` (alias `sonnet`/`opus`/`haiku`/`fable` atau nama penuh); tidak ada perintah daftar model | `model/list` (model, tingkat penalaran, bawaan); `model` di `thread/start`/`turn/start` |
| Lanjut, cabang | `--resume <id atau path .jsonl>`, `--session-id <uuid>`, `--fork-session` | `thread/resume`, `thread/fork` |
| Tool dari Works | `--mcp-config` + `--strict-mcp-config` (hanya server yang diberikan) | server MCP di konfigurasi; `mcpServerStatus/list`, `config/mcpServer/reload` |
| Izin | `--permission-prompt-tool mcp__<server>__<tool>`; `--permission-mode default\|plan\|acceptEdits\|auto\|dontAsk\|bypassPermissions` | permintaan dari server ke klien, mis. `item/permissions/requestApproval`, `tool/requestUserInput`, `mcpServer/elicitation/request` |
| Batas | `--max-turns`, `--max-budget-usd` (perkiraan klien) | — |
| Instruksi tambahan | `--append-system-prompt` | belum diperiksa |

## Syarat layanan (diakses 2026-11-17)
- **Anthropic**, `code.claude.com/docs/en/legal-and-compliance`: aturan larangan "does not ... prevent an end user from signing in to the unmodified Claude Code binary with their own Claude subscription". Dilarang bagi pengembang: menawarkan login Claude.ai di aplikasinya, merutekan permintaan lewat kredensial paket atas nama penggunanya, dan "collect, store, or intermediate Claude.ai credentials or session tokens". Biner harus tidak dimodifikasi. Batas paket mengasumsikan "ordinary, individual usage of Claude Code and the Agent SDK". Nama Claude Code boleh disebut sebagai teks biasa, tidak sebagai nama fitur atau logo.
- **OpenAI**: app-server adalah antarmuka untuk "embed Codex in your own product"; untuk otomasi/CI halaman itu merujuk Codex SDK, dan halaman Authentication menyarankan kunci API untuk "programmatic Codex CLI workflows".
- Works memenuhi syarat Anthropic selama: satu pemilik, biner resmi tanpa modifikasi, login lewat alur CLI sendiri, Works tidak menyimpan atau meneruskan token (K-4).

## Arsitektur

Kerangka netral vendor (lapisan, kontrak, invarian): [arsitektur-mesin-agent.md](arsitektur-mesin-agent.md).

1. **Adapter sesi CLI** (`cli_engine/` *baru* di `services/agent`). Satu proses per percakapan aktif, dimulai saat giliran pertama, berhenti setelah diam N menit dan dilanjutkan dengan `--resume`/`thread/resume`. Id sesi CLI disimpan per percakapan. Lingkungan anak = `executor.minimal_env` tanpa kunci Works, tanpa `ANTHROPIC_API_KEY`, tanpa token tersimpan. Proses dikelola `process_manager` (Job Object Windows).
2. **Penerjemah event**: event CLI → `kind` activity stream K12 yang sudah ada (Shell, Read, Edit, Search, MCP, generik, error) dan teks jawaban mengalir. Teks tampil tetap dibuat klien (K6).
3. **Works MCP sesi**: perluasan `mcp_serve.py` menjadi server per sesi (127.0.0.1, token acak per proses CLI) yang memberi semua tool Works (K-20). Setiap panggilan tool masuk ke jalur eksekusi tool Works yang sama dengan chat biasa, sehingga `approval_policy`, mode kerja, `audit_log`, penyamaran rahasia, dan penandaan `untrusted` tetap berlaku. **Tidak boleh ada tool Works yang dijalankan dari MCP tanpa lewat `approval_policy`.**
4. **Izin satu pintu**: izin tool bawaan CLI (Bash, Edit, Write, WebFetch) diarahkan ke kartu izin Works (K2): Claude lewat `--permission-prompt-tool` yang menunjuk tool `approve` di Works MCP; Codex lewat permintaan approval app-server. Mode Works → mode CLI: Manual → `default`, Plan → `plan`, Auto → `acceptEdits` (bukan `bypassPermissions`).
5. **Folder kerja (K-21)**: tanpa folder, CLI berjalan di folder kosong milik Works dan tool berkas bawaannya dimatikan. Memilih atau mengganti folder di tengah sesi = proses CLI dihentikan lalu dimulai lagi di folder baru dengan resume sesi yang sama. Folder harus ada di daftar Access.
6. **Pemilih model**: grup "Claude Code" dan "Codex" di bawah Auto dan provider, hanya tampil bila CLI terpasang dan sudah masuk. Model Codex dari `model/list`; model Claude dari daftar alias resmi.
7. **Otomasi dan kanal (K-23)**: jadwal, webhook, dan kanal boleh memilih mesin CLI, **mati bawaan per jadwal dan per kanal**, dengan batas jumlah run otomatis per hari, dan ikut berhenti oleh henti darurat 22.6-b.

## Fitur Works yang tidak berlaku saat percakapan memakai CLI
Ditampilkan sekali di UI saat mesin CLI dipilih ("Some Works features are not used with Claude Code").

| Fitur | Perlakuan |
|---|---|
| Rute peran dan Auto | Tidak dipakai; model dipilih di pemilih |
| Penilai supervisor, quality gate | Tidak dipakai untuk jawaban CLI |
| Kompaksi Works | CLI memakai kompaksinya sendiri |
| Pergantian mesin di tengah percakapan | Boleh kapan saja (KM-2); konteks lewat paket serah-terima (KM-3), sesi asli tiap mesin dilanjutkan saat kembali |
| Answer length, Terse, Coding rules | Diteruskan lewat `--append-system-prompt` (Claude); Codex diperiksa di spike |
| Biaya USD di Usage, batas belanja 22.6-d | Pemakaian ditagih ke paket langganan; Usage menampilkan jumlah giliran, bukan USD |
| Edit dan regenerate bercabang | Lewat `--fork-session` / `thread/fork` |
| Incognito | Tidak tersedia: CLI selalu menulis transkripnya sendiri di disk |
| Belajar memori latar | Tetap jalan dari transkrip Works, dengan gerbang asal 22.1-a |

## Risiko
- **K-23** paling jauh dari "ordinary, individual usage" dan dari saran OpenAI untuk otomasi. Kuota langganan bisa habis oleh jadwal; akun bisa dibatasi penyedia. Risiko diterima pemilik; mitigasi di butir 7.
- **K-20**: tool tulis Works (kirim pesan, jadwal, browser) bisa dipicu CLI, termasuk dari isi web yang dibaca CLI. Pagarnya hanya kartu izin Works dan penandaan `untrusted`.
- CLI menjalankan Bash tanpa sandbox di folder kerja (sama dengan `coding_agent` sekarang).
- Format stream-json dan protokol app-server berubah antar versi; perlu versi minimum dan test kontrak dengan rekaman event.
- Kuota habis di tengah giliran harus tampil sebagai galat K9 yang jelas.

## Belum terverifikasi (tugas spike 23-0)
1. Resume lintas folder (Claude: `--resume` dengan path `.jsonl` setelah ganti `cwd`; Codex: apakah `turn/start` menerima `cwd`).
2. Nama metode approval perintah dan perubahan berkas Codex (bagian halaman app-server yang belum terbaca).
3. Apakah `--permission-prompt-tool` dipanggil untuk semua tool bawaan dan bagaimana bentuk balasannya.
4. Cara penilai supervisor (citra Docker) mengautentikasi setelah token tidak disimpan.
5. Instruksi tambahan untuk Codex (padanan `--append-system-prompt`).
6. Skill Works untuk CLI (K-25): tool `list_skills`/`load_skill` di Works MCP, atau teks skill lewat instruksi tambahan; pastikan skill bawaan CLI tidak membayangi skill Works.
7. Server MCP pihak ketiga dan plugin Works (K-25): diproksi lewat Works MCP sesi (bukan diteruskan langsung ke `--mcp-config`), termasuk batas jumlah tool dan nama tool yang bentrok.
8. Subagen dan worktree (K-25, K-26, K-27, K-28): tool `delegate` menjalankan profil subagen Works. Untuk subagen bawaan CLI (Task di Claude Code, subagen Codex): event apa yang menandai mulai, aktivitas, dan selesai (untuk kartu rail K-29); apakah izin tool subagen lewat `--permission-prompt-tool` atau approval app-server; batas yang bisa dipasang. Untuk worktree buatan CLI: cara mendeteksinya (event CLI atau `git worktree list` sebelum dan sesudah giliran) dan memastikan path-nya di dalam folder Access.
9. Suntikan memori (K-25): ringkasan memori relevan lewat instruksi tambahan tiap giliran, atau hanya lewat tool; ukuran maksimal dan pengaruh pada cache prompt CLI.
10. Agen eksternal (KX-1 sampai KX-4, sub-fase 23X): dikerjakan terpisah di ADR 23X-0 (`adr-agen-eksternal.md`); 23-0 hanya memastikan kontrak `AgentEngine` 23-a0 cukup untuk adapter ACP (giliran, aliran, izin opsional, resume).
11. Mode mesin dan serah-terima (KM-1 sampai KM-6, sub-fase 23M): padanan `--append-system-prompt` di Codex (butir 5) juga dipakai untuk paket serah-terima; pastikan `--resume`/`thread/resume` tetap jalan setelah percakapan berganti ke mesin lain lalu kembali.
