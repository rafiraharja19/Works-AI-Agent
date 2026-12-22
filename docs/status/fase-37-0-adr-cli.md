# Status 37.0 — ADR mesin CLI (serah terima, 2026-12-22)

Sesi worker berhenti: batas 2 compact. PR #1073, cabang `fase-37-0-adr-cli`, HEAD kerja `5de5e3d5` + berkas ini. Jangan merge.

## Selesai (dispatch pertama)

ADR `docs/design/adr-cli-di-chat.md`, tab "Engine modes" di `docs/design/mockup-fase-22.html`, 31 tangkapan layar. Tidak ada cek CI di PR dokumen.

## Tugas berjalan (dispatch kedua)

Pemilik belum menyetujui ADR: "Tiru perilaku Orca" untuk masuk ke Claude Code, dan "pelajari perilaku dan kode Orca" dulu. Teks tugas lengkap dipegang koordinator (`task_bf31e5cd1018`). Intinya: pelajari `stablyai/orca`, jawab 7 butir untuk Claude Code, Codex, Antigravity, lalu tambah tabel per keputusan 1–10 (perilaku Orca, rekomendasi lama, baru, alasan), rancang keputusan 1 "seperti Orca", catat kode layak salin + lisensi, catat bahwa sisa `works_spike` sudah dihapus atas izin pemilik (paragraf "Efek samping" di ADR masih lama). Dokumen saja; jangan panggil Claude/Codex/agy; jangan baca token; jangan tulis ke konfigurasi global CLI. ADR **belum** diubah.

## Sumber Orca

Commit `89eeb2ef8f542d3bdc1219fc737ceb898e4d9c7a` (2026-12-22), versi 1.4.214, MIT "Copyright (c) 2026 Lovecast Inc.". Clone dangkal di luar repo; di Windows perlu `-c core.longpaths=true`. Jangan jalankan skripnya. Audit lama mengutip `d2a80c2`.

## Temuan sejauh ini (dibaca di kode, tidak diuji; path relatif `src/`)

- Chat baru bawaan `full-access`: `shared/settings/default-native-chat-settings.ts:23`. Lebih longgar dari Works, jadi keputusan pemilik.
- `shared/agent-launch/permissions/agent-chat-permission-mode.ts` (~60–83): izin ketikan agen menang atas pengaturan chat; cadangan `ask`.
- Argumen lewati izin: `shared/agent-launch/permissions/tui-agent-permissions.ts` (~16–21). `DEFAULT_TUI_AGENT_ARGS` disebut "legacy text only"; bawaan terminal saat ini belum dipastikan.
- Codex: `permissions/codex-permission-policy.ts` — full `never`/`danger-full-access`; ask `on-request`/`read-only`; auto `on-request`/`workspace-write`. Persetujuan di `main/codex/structured/prompts/` (`codex-prompt-registry.ts:27-28`, `codex-server-request-disposition.ts:17`); read-only menjawab `decline`.
- Claude: Agent SDK + biner `claude` pengguna (`main/claude/claude-stream-json-connection.ts:39,123`); `settingSources = ['user','project','local']` (`claude/structured/launch/claude-discovery-options.ts:6`), jadi hook/plugin/CLAUDE.md pengguna ikut.
- `canUseTool`: `claude/structured/permissions/claude-structured-inbound-control.ts` — read-only menolak; full-access langsung `allow` kecuali alat yang butuh jawaban pengguna; selain itu kartu.
- Akun Claude: "System default" = login CLI yang ada; akun kelola = `CLAUDE_CONFIG_DIR` per akun, masuk lewat `claude auth login --claudeai`; hanya `CLAUDE_CODE_OAUTH_TOKEN` warisan yang dibuang (`claude-accounts/runtime-auth/environment.ts:92-105`).
- Orca **membaca berkas kredensial** untuk status masuk (`claude-accounts/selection/claude-system-default-sign-in.ts` ~100–215) dan memakai token OAuth ke `api.anthropic.com/api/oauth/usage` (`main/rate-limits/providers/claude/claude-oauth-usage-request.ts:25,92`). Jangan ditiru: bentrok dengan K-4.
- Orca menulis hook ke konfigurasi pengguna: agy `~/.gemini/config/hooks.json` (`main/antigravity/hook-command.ts:11`), Claude `settings.json` (`main/claude/hooks/hook-settings.ts:63`); Codex `hooks.json` di runtime home, dan sesi terstruktur mematikan hook Orca (`codexOrcaHooksOffArgs`, `codex-structured-launch-resolution.ts:292`). Jalur mana yang aktif kapan: belum dibaca.
- Antigravity: `main/antigravity/` punya deteksi auth, penyimpanan kunci API (`antigravity-chat-api-key-store.ts`), grup kuota; belum dibaca.

## Belum dibaca

Terminal PTY vs chat; perilaku Codex saat penangan hilang/metode tak dikenal; galat `canUseTool`; folder tepercaya agy; kuota agy sebagai teks; lanjut/batal/ganti mesin; pembersihan proses; automations/worker latar; UI pemilih mesin dan model.

## Arah awal keputusan 1 (dugaan)

Biner `claude` asli lewat Agent SDK dengan login CLI yang ada, Works tidak menyimpan atau membaca token, masuk lewat `claude auth login`. Tanpa baca kredensial, endpoint usage, atau multi-akun. Risiko terhadap aturan Anthropic praktis sama dengan rekomendasi lama; perilaku Orca bukan bukti izin penyedia.
