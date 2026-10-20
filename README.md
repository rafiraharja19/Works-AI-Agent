# Works

AI agent desktop pribadi yang berjalan lokal: chat, file lokal, terminal, otomatisasi browser, MCP, memori, dan belajar skill.

| Folder | Isi |
|---|---|
| `apps/ui` | Renderer React (UI chat) |
| `apps/desktop` | Shell Electron (Fase 8) |
| `services/agent` | Backend FastAPI lokal |
| `docs/PLAN.md` | Rencana, status, dan tugas per fase (arsitektur: `docs/ARCHITECTURE.md`) |
| `docs/PROVENANCE.md` | Asal setiap salinan kode |

## Menjalankan test backend

```bash
cd services/agent
uv venv --python 3.14 .venv
uv pip install --python .venv -r requirements.lock
.venv/Scripts/python.exe run_offline_tests.py
```
