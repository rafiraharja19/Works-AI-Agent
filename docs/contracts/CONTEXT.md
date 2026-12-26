# Works Contracts — Domain Context Router

One job: route each agent or worker to the single domain contract it needs without loading unrelated domains.

## Contracts

| Domain | Contract | Load when touching |
|---|---|---|
| UI & Desktop | [ui-design.md](ui-design.md) | `apps/ui/`, `apps/desktop/` (menu, window, tray, Electron, mockups) |
| Backend & SQLite | [backend-db.md](backend-db.md) | `services/agent/`, SQLite migrations, API routes, backend docs |
| Agent Context | [agent-context.md](agent-context.md) | what Works sends to a model: prompts, `tool_registry.py`, `tools_*.py`, MCP, skills, plugins, memory, subagents, bots |
| Git, CI & Release | [git-ci-release.md](git-ci-release.md) | worktrees, commits, PRs, merge, CI checks, R2 releases |
| Multi-Agent & Search | [orchestration.md](orchestration.md) | splitting phases, dispatching workers, `graphify`, skill catalog |

## Isolation rule

Load only the contract matching your task (plus [git-ci-release.md](git-ci-release.md) when opening a PR or releasing). Do NOT load `backend-db.md` for pure UI work or `ui-design.md` for pure backend work.

## Check

Run `python -m unittest test_repo_hygiene` from `services/agent` (via `.venv/Scripts/python.exe`) or `python -I ~/.agents/skills/icm-architect/scripts/links.py docs/contracts`.
