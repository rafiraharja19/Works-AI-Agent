# Fase 31.3b — Updater Codex / Ollama / LM Studio (C4) backend

Cabang `fase-31-3b-updater-agen-lain`. Status: kode + test selesai, PR terbuka. Melengkapi 31.3 (#920); UI di 31.4.

- `external_agents.py`: tabel `SPECS` (sumber rilis, parser, argumen update, `update_command`, `download_url`) hardcode per agen; `UPDATABLE_AGENTS` terpisah dari `AGENTS` (agen penjalan tugas tetap hanya claude).
- Sumber versi: claude + codex = registry npm; Ollama = `api.github.com/repos/ollama/ollama/releases/latest` (tag semver ketat, bukan draft/prarilis); LM Studio = tidak ada API rilis resmi tanpa autentikasi, jadi `check_unavailable` (tanpa URL karangan). Batas respons 256 KB.
- Biner: claude/codex dari PATH (pola 15.12); Ollama/LM Studio lewat `local_runtime.locate` (lokasi pasang terpin, PATH tidak dibaca). Semua diterima hanya bila path absolut, berkas biasa, bukan link, nama dasar cocok.
- `can_update`: hanya claude (`claude update`). Codex (npm global), Ollama dan LM Studio (installer GUI) tidak dijalankan; respons memuat `update_command` / `download_url` untuk Copy/Buka dan `POST .../update` menolak 400 `update_unsupported`.
- Endpoint baru: `GET /api/external-agents/versions`, `POST /api/external-agents/update-all`; `{agent}/version|update` menerima codex/ollama/lmstudio. Kunci tunggal bersama; update-all berurutan, hasil per agen. Semua tidak masuk daftar putih `remote_access`.
- Hash route inventory + `services/agent/docs/api-endpoints.md` diperbarui. Skema DB tidak berubah.
