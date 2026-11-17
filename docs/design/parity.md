# Matriks kesetaraan Works terhadap Hermes dan OpenClaw

Pelaksanaan: Fase 15 (dan Fase 17 untuk item besar) di [../PLAN.md](../PLAN.md). Kasus uji tiap baris: [../uji-kapabilitas.md](../uji-kapabilitas.md) *(baru, 13.2-e)*.

**Sumber audit:** dokumen resmi hermes-agent.nousresearch.com dan docs.openclaw.ai, daftar tool dari pemilik, dan pengecekan kode Works 1.1.3 per fitur.
**Definisi "setara":** setiap kemampuan di matriks bisa dilakukan di Works (Windows, satu pengguna) dengan hasil setara, walau caranya berbeda. Ini bukan soal jumlah tool. Klaim pembanding yang tidak terverifikasi di dokumen resmi tidak dijadikan target.

Status Works: ✅ selesai, ❌ belum ada, 🟡 sebagian. Kolom terakhir adalah sub-fase yang menutup baris itu (bukti: §8 di [../PLAN.md](../PLAN.md)). Baris 1–16 selesai di Fase 15; baris 17 masih Fase 17.

| # | Kemampuan unggulan (H = Hermes, O = OpenClaw) | Status Works | Sub-fase |
|---|---|---|---|
| 1 | Checkpoint dan rollback berkas per turn (H) | ✅ selesai | 15.1 |
| 2 | Mode persetujuan: blocklist keras, aturan regex, izinkan per sesi, smart approval, timeout = tolak (H, O) | ✅ selesai | 15.1 |
| 3 | Tool berkas dan terminal: baca dengan paginasi, edit/patch dengan diff, cari berkas, proses latar, sembunyikan rahasia, ringkas output (H, O) | ✅ selesai | 15.1 |
| 4 | Browser bisa melihat (H) | ✅ selesai | 15.2 |
| 5 | `web_extract`/`web_fetch`, `view_image`, role `vision`, audio/video, tool TTS, edit gambar (H, O) | ✅ selesai | 15.2 |
| 6 | Prompt caching, kompaksi dengan flush memori, `/compact` (H, O) | ✅ selesai | 15.3 |
| 7 | `/model` per percakapan, pool kunci dengan rotasi, dasbor `/usage` (H, O) | ✅ selesai | 15.3 |
| 8 | Skill belajar sendiri: review latar, Curator, `/learn` (H, O) | ✅ selesai | 15.4 |
| 9 | Model pengguna USER.md, persona SOUL, AGENTS.md dengan pindai injeksi (H, O) | ✅ selesai | 15.4 |
| 10 | Konsolidasi memori ("dreaming"), nudge, tool `session_search` (H, O) | ✅ selesai | 15.4 |
| 11 | `/goal` persisten, todo dan kartu progres (H, O) | ✅ selesai | 15.5 |
| 12 | Proactive check, webhook masuk, `/bg`, delegate asinkron, kelola jadwal dari chat, workflow yang bisa dilanjutkan (H, O) | ✅ selesai | 15.5 |
| 13 | Hooks pre/post tool (H, O) | ✅ selesai | 15.5 |
| 14 | Telegram voice note, foto, dokumen; tool `send_message` (H, O) | ✅ selesai | 15.6 |
| 15 | Browser asli lewat CDP dan brankas kredensial (H, O) | ✅ selesai | 15.7 |
| 16 | Works sebagai server MCP, katalog tool malas, `execute_code` RPC, katalog skill, import-agent, plugin `commands/` dan `hooks/`, `plugins_list` (H, O) | ✅ selesai | 15.8 |
| 17 | Computer use, wake word dan talk mode, workspace/worktree, kanban multi-agent, panel terminal/preview, `set_theme` | ❌ belum ada | **Fase 17** |

**⏭ Tidak dikejar:** nodes HP, Canvas, RL/trajectory, generasi musik/video, `x_search`, Feishu/Yuanbao/Discord/Gmail, profil terpisah, Tool Gateway berbayar, ACP/IDE, CDP mentah.
