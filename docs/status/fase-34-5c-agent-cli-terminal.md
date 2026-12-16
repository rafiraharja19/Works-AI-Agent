# Fase 34.5c — Agent CLI di tab terminal + chip status (KO-2, KO-17) — status

Branch: `fase-34-5c-agent-cli-terminal` (base `origin/main` @ `d4706e30`, after PR #979 / 34.5b). State: **implemented; PR open, waiting for the owner's screenshot approval (do not merge).**
SSOT: `docs/ARCHITECTURE.md` §15.3 (items 2, 3), §15.1 (E-1, E-2). No change to `services/agent/**`, the owner's global config, or any 34.4/34.5b guarantee.

## A. What was built

- `apps/desktop/src/agent-catalog.mjs` (new): the catalog as data (`AGENTS`), `getAgent` (unknown id throws), `resolveExecutable`, `detectAgents`, `buildAgentLaunch`.
- IPC `terminal:agents(refresh)` returns only `{id, label, resume}` for installed agents. Result is cached 15 s; `refresh=true` re-detects. `assertTrusted` and main-frame checks apply as for every other `terminal:*` call.
- `terminal:open` accepts `{agent, resume, cwd, cols, rows}` as an alternative to `{shell}`. The renderer sends **only the catalog id and a boolean**; there is no free argument list. Both fields together, `resume` with a shell, or an unknown id are rejected before any lease or spawn.
- Launch uses the same 34.4 engine: 6-PTY lease, cwd = the conversation work folder, E-1 filtered env, per-`webContents` ownership. Claude gets `--settings <file>` from `agentHooks.claudeLaunchArgs(id)` (34.5b); the file is removed on PTY exit, kill, spawn failure and app quit.
- UI: `+` menu section "Agent (terminal)" lists only installed agents with logos. The tab is a terminal tab (`shellId: "agent-cli"`, `agentCliId`) with the agent name as title and its logo. After a restore it is dormant (O-3) and never starts by itself; the dormant view offers **Resume** (catalog resume args; no stored session id) and **New session**. The 6-PTY limit shows "Terminal limit reached" and creates no session; a missing CLI shows "This CLI is not installed."
- Status chip (`agent-status-chip.tsx`) in the tab pill (icon only) and in the session rail card "Background tasks" (icon + text, opens by itself when an agent tab is live). Driven by the 34.5b `terminal:agent-status` event; `unknown` until a signal arrives; cleared on PTY exit and tab close. Source (CLI hook, terminal signal, terminal title) is in the tooltip. Tokens only, light and dark, `aria-label` "Terminal agent status: …", touch target ≥ 32 px. Non-agent tabs get no chip.
- KO-2 boundary: permission prompts are handled by the agent's own TUI. Works has no permission card; hooks only report status.

## B. Catalog: complete vs pure data

| Tier | Agents | What exists |
|---|---|---|
| Complete (executable, resume argv checked against the real `--help`, logo) | Claude Code (`--continue`, `--settings`), Codex (`resume --last`), Antigravity (`agy`, `--continue`), Gemini CLI (`--resume latest`) | launch + resume + status chip |
| Pure data (id, label, executable; no resume, no special args) | ~40 entries copied in shape from Orca's agent list (MIT, already in `THIRD_PARTY_NOTICES.md`), e.g. Hermes, OpenCode, Copilot, Goose, Aider | shows in the menu only if the executable is found on PATH; generic or existing logo; status stays `unknown` unless the CLI itself emits OSC 7501 |

A guard test (`agent-catalog.test.mjs`) fails on any argument matching skip-permission, trust or yolo style flags.

## C. Behaviour to know about (owner)

- **E-1 strips `ANTHROPIC_*`, `OPENAI_*` and similar variables from the agent's env.** If the owner logs into Claude Code or Codex through such variables, the agent started from Works will not see them and will ask to log in (or fail). Login stored by the CLI itself (OAuth in its own config folder, e.g. `claude login`) keeps working. Fix is to use the CLI login, not to loosen E-1 (any change to E-1 needs approval).
- 34.5b limits that show up in the chip: a `Notification` hook can turn `done` into `waiting`; `error` has **no hook source** (only OSC 7501 or an agent that emits it), so a Claude failure normally shows `idle`/`done`, not `error`. `unknown` is shown honestly when there is no signal (Codex and Antigravity have no hook adapter yet; they rely on OSC/title).
- Resume for a CLI is "most recent session in that folder" (`--continue` and equivalents). Works stores no session id.

## D. Self security audit of the launch path

| Threat | Control | Evidence |
|---|---|---|
| Command injection through renderer input | Renderer sends only `agentId` + boolean. Main maps id to executable and argv from the catalog; no free args; unknown id throws. `.cmd`/`.bat` run through PowerShell with each argument single-quoted (quotes doubled); paths containing NUL, CR, LF or `"` are rejected. | `agent-catalog.test.mjs`, `terminal-pty.test.mjs` (rejections spawn nothing, take no lease) |
| PATH hijack (cwd or relative PATH entry) | Only absolute PATH entries; the cwd is never searched; extension order `.exe`, `.com`, `.cmd`, `.bat`. | catalog test "resolveExecutable" |
| Detection runs code | Detection only stats files; it never executes a binary and never calls `--version`. | catalog test (no spawn dependency used) |
| Env leak | E-1 filter unchanged; hook vars (`WORKS_PANE_KEY`, port, token) injected after the filter as in 34.5b. The Claude settings file holds no token. | `terminal-pty.test.mjs` env assertions |
| Permission bypass flags | None in the catalog; guard test; no `--dangerously-*`, `--yolo`, trust or bypass flags anywhere. | `agent-catalog.test.mjs` |
| Orphan processes and leftover temp files | Tab close, exit, kill and spawn failure all detach the hook session and delete the settings file; the 6-PTY lease is released. | unit tests + Electron run: 0 orphan processes, 0 files left in `<data>/agent-hooks` |
| Another window drives the PTY | Per-`webContents` ownership and `assertTrusted` unchanged; status and data events go only to the owner. | `terminal-pty.test.mjs` |
| Output stored or logged | Nothing persisted; logs carry only `terminal <id> open agent=<id> resume=<bool>` and status lines. | test "no output in logs" |

Residual risks: an agent installed in a user-writable PATH folder can be replaced by whoever can write there (same trust as running it from any shell); a catalog id is trusted as data, so adding entries is a code change that needs review.

## E. Test evidence

- `npm run typecheck -w @works/ui`: clean.
- ESLint in `apps/ui`: 0 errors (74 warnings, same kind as before this slice).
- Vitest, full UI suite (`--maxWorkers=2`): 297 files, 2382 tests passed.
- `npm run test -w @works/desktop`: 143 tests, 0 failed (new: `agent-catalog.test.mjs`, 6 agent tests in `terminal-pty.test.mjs`).
- Backend guards: `test_repo_hygiene` + `test_docs_sync` OK (13 tests); `links.py docs/contracts`: 0 broken. Run with `WORKS_DATA_DIR` set to a temp folder; the live DB was not touched.
- Electron: `npm run test:fase-34-5c-agent-cli-terminal -w @works/desktop` (`test/fase-34-5c-agent-cli-terminal-interaksi.mjs`), **58/58 OK**, light and dark, 1280x800. It puts fake `claude.cmd`/`codex.cmd` (→ `test/fixtures/fake-agent.mjs`) first on PATH and proves: menu lists only installed agents with icons; launch through the menu; `--settings` file exists during the session and is seen by the agent; chip goes working → waiting → idle → error from OSC 7501; chip in the rail; closing the tab leaves 0 orphan processes and 0 settings files; dormant after reload with Resume (`resume --last`) and New session (no args); not-installed error; 6-PTY error; no `console.error`.
- Real launch through the menu (one run, no prompt sent, no quota used): claude, codex and antigravity each started, showed their own TUI, and closed cleanly with 0 orphan processes. Claude's chip stayed `unknown` in the first 4 s (its trust prompt had not fired a hook yet).

Screenshots (1280x800, light and dark) in [docs/design/screenshots/fase-34-5c-agent-cli-terminal/](../design/screenshots/fase-34-5c-agent-cli-terminal/):
a) `a-menu-agent-{light,dark}.png` · b) `b-agent-berjalan-waiting-{light,dark}.png` · c) `c-dormant-resume-{light,dark}.png` · d) `d-chip-rail-{light,dark}.png` · e) `e-batas-6-pty-{light,dark}.png`, `e-agent-tidak-terpasang-{light,dark}.png`.

## F. Not verified (belum terverifikasi)

- Real hook-driven chip for Claude during an actual prompt (would spend quota). Hook mapping is covered by 34.5b tests and the OSC path by the fake agent.
- Real `Resume` for claude, codex and antigravity (needs an existing session in the folder). Resume argv was only checked against `--help`.
- Gemini CLI and the pure-data agents were not launched.
- Launch of `.cmd` shims on machines other than this one (codex here is `codex.cmd`, so that path is exercised; `gemini.cmd` is the same code path).
- Screenshots at 720 px widths were not captured for this slice.
