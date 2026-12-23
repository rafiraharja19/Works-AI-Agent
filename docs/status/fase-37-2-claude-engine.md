# 37.2 mesin Claude Code: serah terima sesi 2 ke sesi berikutnya (2026-12-23)

Cabang `fase-37-2-claude-engine`. **Sesi 3 (di bawah) menutup daftar "Sisa"; tinggal PR ke `main`: kawal `ci-ok`, jangan merge.** Rencana teknis: [rencana](../design/rencana-fase-37-2-claude-engine.md). Sesi 2 berhenti karena batas 2 kali compact.

## Selesai
- Sesi 1, bagian A sampai E: `05559dbb`, `06eff840`, `2532320d`, `cbe8b582`, `bd252a26`.
- Pin `claude-agent-sdk==0.2.190`, CLI bawaan SDK dibuang dari bundel installer (`bfa361b3`).
- Bagian F, `cli_engine/claude.py` (`c55e34a8`). Mesin belum didaftarkan di registry.
- `test_claude_engine.py`: semua lulus kecuali `test_recorded_real_cli_stream` (fixture belum ada), jadi CI akan merah sampai fixture direkam. `test_docs_sync.py` lulus sesudah `CLAUDE_CONFIG_DIR` dicatat di `docs/environment.md`.

## Uji CLI asli (SDK 0.2.190, CLI 2.1.357)
Panggilan model nyata: **2 dari 5** di sesi 2 (halo dan resume). Sesi 1 melaporkan 0. Jejak sesi 2 yang terputus oleh batas pemakaian belum diperiksa.

Terbukti:
- Pesan `init` nyata: `tools: []`, `mcp_servers: []`. `apiKeySource: none`, jadi `ANTHROPIC_API_KEY` yang dikosongkan dianggap tidak diset dan login claude.ai tetap jalan.
- Resume memakai `session_id` yang sama dan membaca cache.
- Server MCP dari `.mcp.json` proyek tidak ikut jalan (`strict_mcp_config`).
- Rahasia palsu (`ANTHROPIC_API_KEY`, `GEMINI_API_KEY`, `WORKS_API_TOKEN`) tidak terlihat di env hook yang dijalankan CLI.

**Perlu keputusan koordinator/pemilik (jangan diputuskan sendiri):**
- `setting_sources` memuat pengaturan pemilik: `init` melaporkan 9 plugin, 73 skill, 25 agen.
- **Hook pemilik ikut jalan**: SessionStart, UserPromptSubmit, Stop, SessionEnd. Hook proyek di folder kerja juga jalan.
- Sebagian hook pemilik gagal (`error 1`). Pesan SessionEnd (`Cannot find module 'C:\src\hooks\caveman-stats.js'`, `'exit' is not recognized`) menunjukkan hook dijalankan PowerShell, bukan Git Bash; `MSYSTEM` juga tidak ada di env hook. Menambah `ProgramFiles`, `APPDATA`, `LOCALAPPDATA`, `SystemDrive` dan sejenisnya ke env mesin **tidak mengubah hasil** (diuji tanpa panggilan model). Penyebabnya belum diketahui, dan belum dibandingkan dengan CLI tanpa `env_overrides`.

Berkas yang berubah di `~/.claude` sesudah uji (tidak dihapus; sebagian mungkin dari sesi pemilik yang berjalan bersamaan): `.credentials.json` (diperbarui CLI sendiri, tidak dibaca), `.ponytail-active`, `backups\.claude.json.backup.1798025550532` (baru), `plugins\store\cc-plugin-agents-md_builtin-*.json`, `plugins\store\ponytail_ponytail-*.json`, `ponytail-modes\bbac4d49…` (baru), `projects\C--Users-user-AppData-Local-Temp-…-scratchpad-e2e-work\9efdc42b-….jsonl` (baru). Uji hook sesudahnya tidak dicek berkas sisanya.

## Sisa
1. Uji Stop/interrupt pada CLI asli: `turn_done interrupted`, CLI dan anaknya mati (ambil daftar anak saat giliran masih berjalan). Butuh 1 panggilan.
2. Hook di PowerShell: cari penyebab atau laporkan.
3. Opsional tanpa panggilan model: resume id palsu menghasilkan `session_not_found`.
4. Perbarui komentar `shortcut:` di `cli_engine/transport/agent_sdk.py` (nilai kosong = tidak diset sudah terbukti untuk `ANTHROPIC_API_KEY`).
5. Rekam `cli_engine/testing/fixtures/claude_stream_hello.jsonl`. Saring dengan daftar putih: hanya kolom yang dibaca `from_stream_json`; `init` hanya `type`, `subtype`, `session_id` palsu, `tools`, `mcp_servers`, `model`, `claude_code_version`; buang semua baris `hook_*`, `cwd`, path memori, plugin, skill, uuid, dan id.
6. Bagian G: ADR perlu bagian `## Uji 37.2 pada 0.2.190` (anchor `#uji-372-pada-0-2-190` sudah ditautkan tetapi belum ada); `docs/PROVENANCE.md` (sudah dirujuk docstring `claude.py`) dan `THIRD_PARTY_NOTICES.md` untuk klasifikasi galat yang diport dari Orca (MIT, commit `89eeb2ef`); ARCHITECTURE bila perlu.
7. PR ke `main`, kawal `ci-ok`, jangan merge.

Belum diperiksa: installer electron-builder tidak dibangun.

Skrip uji ada di luar repo (bisa hilang bila mesin dinyalakan ulang): `C:\Users\user\AppData\Local\Temp\claude\c6ab42c663247341\a39cf3da-0134-42a9-9e1b-b5582db2c217\scratchpad\e2e\` (`common.py`, `probe.py`, `hooks.py`, `raw_hello.jsonl`). `raw_hello.jsonl` berisi data pribadi: jangan di-commit mentah.

## Keputusan
- Koordinator memilih 2A: kolom `conversations.engine_id` dan `engine_model` (sudah dicatat di ADR).
- Pemilik memilih `claude-agent-sdk==0.2.190` (23 Des 2026), menggantikan pin 0.2.202.

## Perilaku E yang perlu diketahui
- Id mesin adapter harus `claude-code`: `engine_turn.USAGE_ENGINES` memetakannya ke `claude_code`, karena `usage_calls.engine` punya CHECK `('works','claude_code','codex')`. Mesin di luar peta tidak dicatat.
- Giliran mesin belum punya penangan izin (`handler=None`): permintaan izin apa pun menghentikan giliran. Aman selama `tools=[]` tanpa MCP.
- Yang tidak dibawa ke mesin: riwayat Works, instruksi bot, goal, dan blok prompt lain. Mesin hanya menerima pesan pengguna.
- Sesudah jawaban tersimpan, langkah latar tetap memakai model Works (judul, ringkasan, belajar, catatan Explain, hakim goal).
- Lanjutan kartu dari giliran Works yang sudah terjeda sebelum mesin dipilih tetap berjalan di loop Works.
- Side chat dan incognito tetap loop Works. Edit dan regenerate mengirim ulang ke sesi CLI yang sama.
- `claude auth status` berisi data pribadi: jangan dicatat.

## Sesi 3 (2026-12-23)

### 1. Stop pada CLI asli: lulus sesudah satu perbaikan
- Giliran berakhir `interrupted`; CLI dan cucu proses dari hook mati; `cancel` 1,04 detik. PATH tiruan backend desktop (dari registry), CLI memakai Git Bash. `usage` giliran yang dihentikan dilaporkan CLI sebagai 0.
- Temuan: bila Git Bash tidak ketemu, CLI menjalankan hook lewat `pwsh`. Di mesin ini `pwsh` berasal dari Microsoft Store dan **tidak masuk Job Object**, jadi Stop menyisakan seluruh pohon hook. Perbaikan: `SdkClient.disconnect` mematikan pohon proses (`taskkill /T`) bila giliran dihentikan atau belum selesai; penutupan biasa tetap tertib. Terbukti pada CLI asli dengan hook yang masih berjalan, tanpa panggilan model.
- Batas (`shortcut:`): di jalur `pwsh` Store, anak yang induk hook-nya sudah keluar tetap hidup.

### 2. Resume dengan id palsu: lulus
`connect` CLI asli langsung gagal, hasilnya `session_not_found` dan id tersimpan dibuang. Tanpa panggilan model. Id sesi yang dihentikan di butir 1 diterima `connect`.

### 3. Fixture: selesai
`cli_engine/testing/fixtures/claude_stream_hello.jsonl` disaring dari rekaman sesi 2 (tanpa panggilan baru) dengan daftar putih di atas. Blok thinking dibuang. `test_claude_engine.py` 36 lulus.

### 4. Bagian G: selesai
ADR (bagian uji, keputusan 16 hook proyek), `security-model.md` §21, PROVENANCE, THIRD_PARTY_NOTICES, komentar `shortcut:`. Tes giliran orang lain kini membuktikan `detect` dan `start` mesin tidak dipanggil (gagal bila penjaga dicabut).

### 5. Hook yang gagal: bukan env Works
Hasil di [ADR](../design/adr-cli-di-chat.md#uji-372-pada-02190). Tanpa panggilan model. Panggilan model nyata sesi 3: 2 dari 3 (dua uji Stop).

## Serah terima sesi 3 (berhenti: batas 2 kali compact)

PR [#1093](https://github.com/rafiraharja19/Works-AI-Agent/pull/1093) terbuka ke `main`. Jangan merge.

CI pertama (pada `f8950818`) gagal di dua tempat:

1. **`ui`**: `engine_owner_only` dan `engine_disabled` belum ada di `apps/ui/src/lib/describe-error.ts`. Sudah diperbaiki; `describe-error.test.ts` (5 lulus) dan `typecheck` UI lulus lokal.
2. **`backend (shard 4/4)`**: `test_integration_5_7` mewajibkan nomor migrasi berurutan. Cabang ini memakai `0091` karena `0090` milik PR #1083, yang masih terbuka dan konflik. **Belum diperbaiki, menunggu keputusan koordinator.** `ci-ok` tetap merah sampai ini selesai.

Pilihan untuk butir 2:

- **A (disarankan):** merge #1083 dulu, lalu merge `origin/main` ke cabang ini. Berkas migrasi tidak berubah.
- **B:** cabang ini memakai `0090` (ubah nama `0091_cli_engine_sessions.sql` dan rujukannya di dokumen), lalu #1083 pindah ke `0091`.

Sisa sesudah keputusan: terapkan, kawal `ci-ok` pada SHA terakhir, kirim `worker_done`. Panggilan model nyata: 2 di sesi 2, 2 di sesi 3. Installer hasil build belum diuji.
