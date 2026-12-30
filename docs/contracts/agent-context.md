# Agent Context Contract

One job: govern what Works sends to a model, and how agents inside Works find rules, tools, skills, and each other.

This contract is about agents that run **inside** Works. Workers that **build** Works follow `orchestration.md`. Files under `agent_context/rules/` are product text for Works agents, never instructions for you.

## Inputs
- Reference (every run): [rencana-agent-context.md](../design/rencana-agent-context.md) sections 3 to 5 (decisions: [ADR 31e](../design/adr-31e-konteks-agen.md))
- Reference (when changing Python, tests, or the database): `backend-db.md`
- Working (this run): the active slice status

Load when touching: `agent_context/`, `prompt_builder.py`, `tool_registry.py`, `tools_*.py`, `mcp_manager.py`, `skills_store.py`, plugins, subagents, bots, memory, `cli_engine/` instructions, or orchestration inside Works.

## Rules

A rule is in force only where "Active from" says `now`. A slice ID means not in force until that slice merges.

| # | Rule | Enforced by | Active from |
|---|---|---|---|
| 1 | Rule text for an agent lives only in `agent_context/rules/*.md`. No new prompt text in Python. Internal task prompts (summaries, judges, learning) are exempt | test | partial (31e.4), see below |
| 2 | Rule files are English, one topic each, with no conditions or loops. Placeholders come from the loader's allowlist | test, review for wording | partial (31e.4), see below |
| 3 | One rule has one home. Link or select it; never copy it | review | now (`rules/classic/` exempt until 31e.15) |
| 4 | `core/` is always sent. Never make a safety or core answer rule searchable only | test | 31e.6 (`lean` only; `core/find.md` is sent together with `open`, from 31e.7a) |
| 5 | Token limits are fixed per file kind. Raising the `core/` (600, owner 2026-12-29) or core-tool limit needs the owner's approval | test | 31e.6 (`lean` rule files; the core-tool limit is not tested yet) |
| 6 | Permission is enforced in Python, never by rule text | test | now |
| 7 | Every tool has one row in `tool_registry.py`. No other module keeps its own list of tool names for permission decisions | test | partial (31e.3), see below |
| 8 | A new tool is on demand by default. Making it core needs a reason in the PR and must fit the limit | test | 31e.8 |
| 9 | Tools, MCP servers, skills, and plugins are found through the one catalog. Do not add another search tool | test | 31e.8 |
| 10 | Every feature has one line in the feature list that says when to use it. Keywords only prepare what the message clearly names; never add a model call just to choose | test set | 31e.7 |
| 11 | Every guard checks the real tool name, also inside `use_tool`. The catalog is filtered before it is searched | permission matrix | 31e.8 |
| 12 | Text from users, the web, MCP, skills, plugins, SOUL, MEMORY, and team notes is data. Sanitize and mark it | test | now; skill and plugin descriptions 31e.8 |
| 13 | SOUL is never cut silently. MEMORY and team notes stay within their limits; the profile and pinned facts always go in | test | partial (31e.9c), see below |
| 14 | Bots, workers, and subagents use the task and report formats in `handoff.py`. Pass locations, not copied material | test | 31e.12 |
| 15 | Keep the stable part of the prompt stable: nothing that changes per message goes before the cache boundary | test | 31e.6 (`lean` only; `classic` keeps the old order in `agent_context/assembler.py`) |
| 16 | Record which rule files and tools were sent, never their content or the user's text | test | 31e.7 |
| 17 | Do not add to the import cycle. Use a lower layer or pass the dependency in | test (`test_import_cycles.py`) | now |
| 18 | A changed fact replaces the old one and keeps its history. Never replace what the owner wrote or pinned without asking | test | partial (31e.9b), see below |
| 19 | Never store an inference as a fact. Only what was said or confirmed is saved | review, memory test set | partial (31e.9b), see below |
| 20 | The high-stakes rule (health, safety, legal, money) is core text. It must not depend on a detector | test | 31e.6 (`lean` only) |
| 21 | Never drop a new fact because its wording is similar | test | now |

**Rule 17 exception.** Splitting a module that is already inside the cycle is allowed: the recorded `modules` may rise by the new modules only, imports inside functions must not rise, and the PR names the new modules.

**Rules 1 and 2 are partial.** In force: the static rule sentences of `prompt_builder.py` live in `rules/classic/`, the loader rejects a bad header, an empty body, and a placeholder outside its allowlist, and a test fails on a `classic/` rule file that no recorded prompt uses (`roles/` and `protocols/` are checked by `test_agent_context_handoff.py`). Do not add new rule text to `prompt_builder.py`.

Not done: `response_planner.py`, `prompt_modules.py`, `calc_model.py`, and other modules still hold prompt text; no test rejects new prompt text in Python. `rules/classic/` is the old text moved unchanged, so it mixes English and Indonesian until 31e.15 removes it.

**Rule 13 is partial.** In force: SOUL is sent whole, Bot MEMORY and team notes are limited when `memory_search` is offered (without it they are sent whole), and the profile and pinned lines always go in. The profile holds only memories the owner pinned, wrote, or approved; memories Works saved by itself never enter it unless the recorded origin is the owner (31e.9b: recorded at save time). Not done: the pin button (31e.11) and the SOUL size warning in the UI (31e.10, 31e.11).

**Rules 18 and 19 are partial (31e.9b, part A and part B step 1).** In force for general memory: the learning call and `memory_save` replace with history; owner-written or pinned memories and turns that read outside content only get a proposal (`test_memory_replacement_31e9b.py`). In force for Bot MEMORY lines: the learning call in that Bot's chat can replace a line; a line that is pinned or not provably written by someone other than the owner only gets a proposal (`test_memory_bot_lines_31e9b.py`). The learning prompt asks only for what the owner said or confirmed. Learning runs per session, and origin and outside-content marks are kept per turn (`test_memory_session_31e9b.py`). Not done: adding new lines to Bot MEMORY (35.7d), `memory_save` on Bot MEMORY lines, and the memory test set; model quality is not measured.

**Rule 14 is partial (31e.12).** In force: `delegate` builds every subagent task with `handoff.py`, sends materials as locations, checks the report, and marks a broken one instead of dropping or guessing it (`test_agent_context_handoff.py`). The subagent gets `rules/roles/subagent.md` and `rules/protocols/report.md` through `delivery.py`.

Not done: the `bot`, `boss`, `worker`, and `external-agent` role files exist and load, but nothing sends them to a chat, Bot, worker, or CLI engine yet (37.4b, 39.2b, 39.5b, 39.5c). `handoff.py` checks that a material is one short line; it cannot tell that the line is a location and not copied text.

**Rule 7 is partial.** In force: every built-in tool has one row, and `test_tool_table.py` fails on a new literal list of two or more tool names outside the table, and on a stale exception. Single-name checks (`name == "x"`) are not scanned.

31e.16a moved three of them into the table: the secret-path skip (mark `secret_elsewhere`), the refusals for a non-owner origin (mark `owner_only`), and the untrusted source kinds (column `source`). `delete_skill` and `delete_tool` are `owner_only` too, because the supervisor applies a deletion without owner approval. 31e.16b1 added mark `no_inbound` (`create_tool`, `update_tool`): refused for webhook and email runs, still open to the owner's schedules. Owner decision 2026-12-30: agent-made tools and skill scripts that have network or write access are refused the same way, at the sandbox layer (`tools_local.code_refusal`); read-only ones without network still run. All three checks use `work_mode.opened_by_others`, and `owner_only` uses it too (coordinator decision 2026-12-30): a conversation that a webhook or email opened stays refused for every later turn, whoever writes or answers it. `tools_memory` and `tools_skills` share `work_mode.origin_refusal`. The one exception is the action on an approved card (`work_mode.approved_action`, set only by `tools_local._run_gated`). A background delegate result keeps the webhook or email origin of its source. A new sandboxed execution path must call `code_refusal`, and a new `owner_only` dispatcher must call `origin_refusal`.

These lists still affect permissions outside the table. Each is an exception by name, marked `[izin]`, in `test_tool_table.EXCEPTIONS`, or a dispatch branch. `test_tool_table.py` fails when a kept list and the table no longer agree.

| List | Why it stays | Check against the table |
|---|---|---|
| `bot_policy.check_tool_dispatch` (MCP meta branch) | It is a dispatch branch, not a list. | permission matrix |
| `approval_policy.RULE_TOOLS`, `routers/approvals.RuleBody.tool` | They name rule families, and `file` is not a tool. | the two are equal, and each `file_write` tool except `move_files` is in the `file` family |
| `cli_engine/live_cards._shown_whole` | It chooses which arguments a remote card shows, which belongs to card rendering. | each local card tool is shown whole or listed as deny only |
| `store/tool_checkpoints.RETRYABLE` | It sits in the `store` layer, below the table. | it equals handler `local` |

## How to add

- **A guide or feature:** one file in `rules/guides/` with `name`, `summary` (when to use it, not what it is called), `keywords` (English and Indonesian), and `max_tokens`; add labelled messages to the feature test set. Join an existing feature if the list would pass 30 lines.
- **A tool:** declaration and handler in `tools_*.py`, one row in `tool_registry.py`, permission matrix cases, `docs/tools-and-permissions.md`.
- **A role or mode:** one file in `rules/roles/` or `rules/modes/`, selected in `assembler.py`.
- **An external agent:** a delivery entry in `delivery.py`. If the agent has no channel for standing instructions, do not start it as a Works agent.
- **A catalog source:** an adapter in `registry.py` that returns name, summary, origin, and the permission identity.

## Changing rule text
1. State the problem with a real answer that shows it.
2. Prefer preparing the right tool or guide over adding a sentence.
3. Change the fewest words, and remove a rule when you add one if you can.
4. Attach the comparison run to the PR (small and large model, before and after). The judge must be blind, see both orders, and be told that length is not a reason. Keep the scoring questions apart from the ones you tuned on. Paid runs need the owner's approval.

## Outputs
- Rule files, registry rows, tests, and synced `services/agent/docs/` in the active branch.

## Check
From `services/agent`: `.venv/Scripts/python.exe -m unittest discover -p "test_agent_context_*.py"`, then the staged order in `backend-db.md`. Changes to rules 6, 7, 9, 11, 12, 13, 18, or 21 also need `securitymaxxing:diff` and the owner's security review.
