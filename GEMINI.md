@./AGENTS.md

# Antigravity / Gemini Runtime Adapter

Load domain contracts from [docs/contracts/CONTEXT.md](docs/contracts/CONTEXT.md). Rules below apply only to Antigravity / Gemini sessions.

## Hybrid Orchestration & Model Pool
- **Coordinator (main chat):** plans, splits slices, writes self-contained briefs, audits results.
- **Parallel build/audit (`swarm`):** use `workspace: "share"` for editing/building workers and `workspace: "inherit"` for read/verify workers. After PR merge and `docs/status/` update, close with `swarm(action="kill")` (never reuse across sub-phases).
- **Lightweight research / single task:** use `invoke_subagent` (`research` / `self`) without swarm overhead.

| Role | Model Pool | Effort & Quota Fallback |
|---|---|---|
| Main chat / coordinator / audit | Gemini 4 Argon, Gemini 4 Neon, Claude Opus 5.5 | Match load; fallback to another pool model on quota limit |
| Implementation / delegated audit worker | Gemini 4 Neon, Gemini 4 Hydrogen, Claude Sonnet 5.5 | `medium` (light–standard) · `high` (Electron, backend/migration, audit). Switch via `swarm(action="model")` on quota limit (never `kill` + `add`) |
| Mechanical worker (inventory, docs, CI) | Gemini 3.8 Flash | `low` or `medium` (max `medium`) |

## Compaction & Owner Questions
- Antigravity compacts context automatically inside the same session (no `/compact` threshold config in Markdown). Persist progress to `docs/status/<slug>.md` at every boundary and re-read if earlier context is summarized.
- Ask every visual or option choice via `ask_question` (multiple-choice, `(Recommended)` first).
- `.agents/hooks.json` runs `node ./hooks/session-start-status.mjs` at session start.
