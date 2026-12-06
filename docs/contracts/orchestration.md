# Orchestration, Code Search & Skill Catalog Contract

One job: govern multi-agent slicing, parallelism, decision gates, code graph queries, and registered local skills across all coordinators.

## Inputs
- Reference (every run): `../PLAN.md`
- Reference (every run): `git-ci-release.md`
- Reference (every run): `../../scripts/status-kerja.sh`
- Working (this run): `../status/` (active flows)

Do NOT load: `docs/history/`, full `docs/PLAN.md` history sections, or domain contracts irrelevant to coordination.

## Multi-Agent Coordination Rules
1. **Slice before dispatch:** Break large phases into small self-contained slices (target files, `Baca` docs, done criteria, stop at PR). If a slice proves too large, stop and split again.
2. **Parallelism & shared files:** Dispatch workers in parallel only when code files do not overlap; shared code files run sequentially. Shared index files (`docs/PLAN.md`, `docs/design/works-design.md` Lampiran A §11, `services/agent/docs/code-map.md`, `services/agent/docs/api-endpoints.md`, `services/agent/test_route_inventory.py`) do not block parallelism (resolve via `git merge origin/main`). Hard cap: at most **3 concurrent Electron test sessions** across all workers.
3. **Immediate processing & wave boundary:** Audit and process each worker's output immediately on completion without waiting for unrelated workers. Start the next wave only after all PRs in the current wave are green, merged, main is synced (`pull --ff-only`), and the owner gives the go-ahead.
4. **Decision Gates (must stop and ask owner):** Before launching a new wave/plan; on scope drift > ±30% or `docs/PLAN.md` §0.5 triggers; on visual/mockup choices (multiple-choice, `(Recommended)` first); on architecture, DB schema, or security decisions; and before every PR merge.
5. **Runtime adapters:** Follow the runtime-specific adapter for your active harness only — [CLAUDE.md](../../CLAUDE.md) (Claude Code), [GEMINI.md](../../GEMINI.md) (Antigravity), or [docs/design/orca-workflow.md](../design/orca-workflow.md) + [docs/design/orca-bot-profiles.md](../design/orca-bot-profiles.md) (Orca).

## Code Search (`graphify` & `zvec-grep`)
1. **Structure queries first:** Before raw grep or reading source files for codebase architecture/callers, run `graphify query "<question>"`, `graphify path "<A>" "<B>"`, or `graphify explain "<concept>"`. Inside worktrees (which intentionally skip graph rebuilds), pass `--graph D:/VSCode/Works-AI-Agent/graphify-out/graph.json`, then verify newly edited branch code with `rg`/Read.
2. **Search routing:** Conceptual/cross-doc queries → `zvec_grep_search` (when MCP is active); exact strings → `rg`; broad architecture overview only → `graphify-out/GRAPH_REPORT.md`. Never run `/graphify` (uses LLM); rebuild AST locally via `graphify update .`. `PONYTAIL_MAP=0` is set in `.claude/settings.json`.
3. **Subagent briefs:** Every brief that explores code must include rule 1 above and point only to the domain contract needed.

## Registered Local Skills
- **`icm-architect`** (canonical: `~/.agents/skills/icm-architect`, junctioned to `~/.claude/skills/`, `~/.gemini/skills/`, `~/.gemini/config/skills/`, `~/.codex/skills/`, `~/.config/opencode/skills/`): ICM workspace design, contract auditing, and link validation (`scripts/links.py`, `scripts/index.py`).
- **Forbidden skills in Works:** Never invoke `supabase` / `supabase-postgres-best-practices` (Works uses local SQLite, not Supabase/Postgres) or speculative/lazy shortcuts that skip verification gates.

## Outputs
- Self-contained worker briefs, recorded Decision Gates, and updated `docs/status/<slug>.md`.

## Check
Every dispatched brief names exact target files, its single domain contract, and stop-at-PR condition; zero unapproved merges or overlapping code-file workers.
