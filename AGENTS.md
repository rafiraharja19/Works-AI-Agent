# Works — Agent Root Catalog

Personal desktop agent (Electron + React + FastAPI + local SQLite; single user, no login).

## Session Orientation
1. **Board:** If the SessionStart hook output is missing, run `D:\Git\bin\bash.exe scripts/status-kerja.sh` (Git Bash, never WSL `bash`).
2. **Active flow:** Read `docs/status/<slug>.md`, then only the docs listed in the active phase's `Baca` row in [docs/PLAN.md](docs/PLAN.md). Design rationale lives in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).
3. **Archive:** Never use `docs/history/` as instructions.

## Cross-Domain Fatal Invariants
- **Live DB isolation:** Never write or migrate `%APPDATA%\Works\works.db`. Any manual script/REPL/dev launch touching backend DB must pass `WORKS_DATA_DIR=<worktree>\.tmp-works-data` and `NO_PROXY=127.0.0.1,localhost` (test runners & `python -c` are guarded in `services/agent/store/db.py`). Read live DB only via SQLite `mode=ro` or local GET API.
- **Hard territory boundaries:** Never touch `D:\VSCode\TaskuBuddyWebDevelopment`, never use Supabase MCP (bound to TasKU production), and never touch `D:\actions-runner\...`.
- **Crash-proof worktrees:** One sub-phase = one isolated worktree (`D:\Works-AI-Agent\<slug>`, branch `fase-N-M-slug` or `fix-<slug>`). Persist plans (`docs/design/rencana-<slug>.md`) and progress (`docs/status/<slug>.md`) via commits; re-read after compaction. Main checkout (`D:\VSCode\Works-AI-Agent`) is read-only except `git pull --ff-only` and `graphify update .`.
- **Code-enforced rules (do not duplicate):** UI tokens/components (`apps/ui/eslint.config.js`), backend doc/route sync (`test_docs_sync.py`, `test_route_inventory.py`), Python LF & cross-project guards (`.gitattributes`, `.githooks/pre-commit`, `test_repo_hygiene.py`), main-push block (`.githooks/pre-push`).

## Contract Routing (Load Only What Your Task Needs)

| If your task touches | Load contract | Key verification command |
|---|---|---|
| UI, styling, mockups, Electron (`apps/ui/`, `apps/desktop/`) | [docs/contracts/ui-design.md](docs/contracts/ui-design.md) | `npm run typecheck -w @works/ui` · `npm run lint -w @works/ui` |
| Backend, SQLite, API (`services/agent/`) | [docs/contracts/backend-db.md](docs/contracts/backend-db.md) | `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` |
| Worktrees, commits, PRs, CI, R2 releases | [docs/contracts/git-ci-release.md](docs/contracts/git-ci-release.md) | `rtk gh pr checks <PR>` (`ci-ok` green) |
| Agent context inside Works (prompts, tools, skills, memory, subagents, bots) | [docs/contracts/agent-context.md](docs/contracts/agent-context.md) | `cd services/agent && .venv/Scripts/python.exe -m unittest test_repo_hygiene` |
| Multi-agent slicing, `graphify`, skills | [docs/contracts/orchestration.md](docs/contracts/orchestration.md) | [docs/contracts/CONTEXT.md](docs/contracts/CONTEXT.md) |

UI work: read the latest mockups via the vault pointers in [docs/design/mockup-acuan.md](docs/design/mockup-acuan.md) (vault wins over old copies in `docs/design/`).

Do NOT load unrelated domain contracts (keep step context < 8,000 tokens).

## Runtime Adapters & Local Skills
- **Harness adapters (runtime-only deltas):** [CLAUDE.md](CLAUDE.md) (Claude Code) · [GEMINI.md](GEMINI.md) (Antigravity/Gemini) · [docs/design/orca-workflow.md](docs/design/orca-workflow.md) & [docs/design/orca-bot-profiles.md](docs/design/orca-bot-profiles.md) (Orca) · [orca.yaml](orca.yaml).
- **Local skill `icm-architect`:** `~/.agents/skills/icm-architect` (junctioned to `.claude`, `.gemini`, `.gemini/config`, `.codex`, `.config/opencode`). Validate links with `test_repo_hygiene.py` or `python -I ~/.agents/skills/icm-architect/scripts/links.py docs/contracts`.
