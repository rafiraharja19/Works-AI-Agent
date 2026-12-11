@AGENTS.md

# Claude Code Runtime Adapter

Load domain contracts from [docs/contracts/CONTEXT.md](docs/contracts/CONTEXT.md). Rules below apply only to Claude Code sessions.

## Session Split (`start_session` fresh worktrees)
Main chat plans, slices, writes self-contained briefs, and audits results; audit and implementation run in isolated worktree sessions (`main chat -> worktree -> main chat`).

| Role | Model | Effort |
|---|---|---|
| Main chat (planning, slicing, review) | Opus | `medium` (always) |
| Worktree (audit, build, fixes, review) | Sonnet | `medium` (light–standard) · `high` (Electron, edge cases, backend/migration, audit) |
| Worktree (mechanical: inventory, docs, CI) | Haiku | `low` or `medium` (max `medium`) |

- Opus in a worktree only when requested by the owner; worktree `model`/`effort` never exceeds main chat.
- Close worktree sessions once PR merges and `docs/status/` updates; never reuse a session across sub-phases.
- For Orca-dispatched sessions instead of `start_session`, follow [docs/design/orca-workflow.md](docs/design/orca-workflow.md).

## Compaction & UI Screenshots
- `.claude/settings.json` sets `autoCompactWindow: 200000`, `PONYTAIL_MAP: "0"`, `GRAPHIFY_BACKEND: "off"`, and hooks (`scripts/compact-guard.sh`, `graphify hook-guard`).
- Stop a worktree session after 2 compactions (tracked by `scripts/compact-guard.sh`) or ~400 tool calls: write status to `docs/status/<slug>.md`, commit + push, and ask main chat to split remaining work.
- Send UI screenshots (generated via Playwright/Electron script to `docs/design/screenshots/<slug>/`) to the owner with `SendUserFile` and wait for approval before merge.
