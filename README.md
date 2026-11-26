# Works

AI agent desktop pribadi yang berjalan lokal: chat, file lokal, terminal, otomatisasi browser, MCP, memori, dan belajar skill.

| Folder | Isi |
|---|---|
| `apps/ui` | Renderer React (UI chat) |
| `apps/desktop` | Shell Electron (Fase 8) |
| `services/agent` | Backend FastAPI lokal |
| `docs/PLAN.md` | Rencana, status, dan tugas per fase (arsitektur: `docs/ARCHITECTURE.md`) |
| `docs/PROVENANCE.md` | Asal setiap salinan kode |

## Desain UI
Aturan desain ada di satu tempat: [docs/design/works-design.md](docs/design/works-design.md) (acuan desain Works; bagian Apple HIG yang masih berlaku ada di Lampiran A). Bila rencana di `docs/PLAN.md` bertentangan dengan acuan desain, acuan desain yang menang. Asal aturan lama: [docs/design/audit-ui-ux-apple.md](docs/design/audit-ui-ux-apple.md). Agent mengikutinya otomatis lewat `CLAUDE.md`, `apps/ui/CLAUDE.md`, `apps/ui/GEMINI.md`, dan `AGENTS.md`.

## Alur kerja agent
Main chat (Opus) merencanakan dan mengorkestrasi; audit dan implementasi dikerjakan sesi worktree dengan model dan effort sesuai tugas (Sonnet `medium`/`high`, Haiku maksimal `medium`; main chat Opus `medium`), satu worktree per sub-fase kecil (fase besar dipecah Opus lebih dulu). Tabel lengkap, aturan brief, dan pengaturan auto-compact (`autoCompactWindow` 500000 di `.claude/settings.json`) ada di `CLAUDE.md`. Setelah pekerjaan paralel selesai, main chat menghapus worktree yang tidak terpakai dan aman dihapus (syaratnya di `CLAUDE.md`).

## Menjalankan test backend

```bash
cd services/agent
uv venv --python 3.14 .venv
uv pip install --python .venv -r requirements.lock
.venv/Scripts/python.exe run_offline_tests.py            # suite penuh
.venv/Scripts/python.exe run_offline_tests.py --shard 1/2  # separuh suite (CI menjalankan 1/2 dan 2/2)
```
