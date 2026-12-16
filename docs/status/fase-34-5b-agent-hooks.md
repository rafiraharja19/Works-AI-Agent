# Fase 34.5b 🔒 — Server hook loopback & status agent di terminal (KO-2, KO-17) — status

Branch: `fase-34-5b-agent-hooks` (base `origin/main` @ `1b645ef0`). State: **implemented; PR open, waiting for security review (do not merge).**
SSOT: `docs/ARCHITECTURE.md` §15.3 item 2, §15.5 risk 5, §15.1 (E-1, E-2); audit Orca KO-2, KO-17, T-6. No UI in this slice (chip and launch menu = 34.5c).

## A. What was built

- `apps/desktop/src/agent-hooks.mjs` (new): `createAgentHooks`, provider registry `PROVIDERS` (only `claude`), `claudeSettings`, OSC/title scanner.
- Loopback HTTP server: `127.0.0.1` only, port 0, one per Works process, started lazily by `terminal:open` (`await agentHooks.ensure()` after `assertTrusted`), closed in `before-quit`/`will-quit`.
- Per-session token: `randomBytes(24)` (192 bit), kept in memory only, compared with `timingSafeEqual` over SHA-256 digests, sent in header `X-Works-Token` (never query string).
- **The event name travels in the URL path** (`POST /hook/claude/<Event>`); the hook sends no stdin/payload (`-d "{}"`). The server discards any body without parsing it, so prompts, tool arguments and file contents never reach Works at all (T-6/KO-2). Response is always `{}` with HTTP 200, hooks never decide permissions.
- Uniform hard rejection (403, empty body): method not POST, `Host` != `127.0.0.1:<port>`, `Content-Type` not JSON, bad/missing token, unknown/malformed pane key (must be an active PTY), unknown provider/event, > 30 events/s per pane, body > 64 KiB (connection destroyed), `maxHeaderSize` 8 KiB, header/request timeout 5 s.
- Env injected **after** the E-1 filter in `terminal-pty.mjs`: `WORKS_PANE_KEY` (= PTY session id), `WORKS_AGENT_HOOK_PORT`, `WORKS_AGENT_HOOK_TOKEN`. Other `WORKS_*` and provider keys are still dropped (verified in real Electron: `WORKS_DATA_DIR`, `ANTHROPIC_API_KEY` absent).
- Claude launch: `agentHooks.claudeLaunchArgs(paneId)` writes `<WORKS data dir>/agent-hooks/<paneId>.claude.json` (mode 0600; no token, port or pane id inside) and returns `["--settings", file]` for 34.5c. Deleted when the PTY ends (`forget`), on `dispose`, and swept at server start (leftovers of a hard kill).
- Hook command (PowerShell, via `"shell": "powershell"`, `"async": true`): `curl.exe -s -m 2 -o NUL -X POST ... -H "X-Works-Token: $env:WORKS_AGENT_HOOK_TOKEN" ... ; exit 0`. Reasons: `curl.exe` ships with Windows 10+, no extra dependency; Claude's default hook shell is Git Bash, which is **not found** on this machine's Claude (`requires bash but Git Bash was not found`), so a bash command would silently not run, while PowerShell always exists. Fail-open: `-m 2`, `exit 0`, hook `timeout 5`, output discarded. Values only come from env in double quotes; pane key = UUID, port = number, token = hex, event names are constants, so there is no injection path. Latency measured: `powershell` + `curl.exe` about 0.3 s per call; `async: true` keeps it off Claude's critical path (a real run with async hooks finished normally). `ELECTRON_RUN_AS_NODE` script was not chosen (needs the Electron path and an env override in the command, and Works.exe cold start is slower than curl).
- Statuses: `idle | working | waiting | done | error | unknown` (`AgentStatus` in `apps/ui/src/lib/api.ts`). Claude mapping: `SessionStart`→idle, `UserPromptSubmit`/`PreToolUse`/`PostToolUse`→working, `PermissionRequest`/`Notification`→waiting, `Stop`→done, `SessionEnd`→hook cleared. `error` is only reachable via OSC 7501 for now.
- Priority hook > OSC 7501 > title glyph. `working`/`waiting` entries older than 10 min count as stale and fall to the next source (15 s refresh timer, `unref`). OSC format defined by Works: `ESC ] 7501 ; <status> BEL`. Title: any braille glyph = working, `✳ ✱ ✴ ✻` = idle (Claude Code's title spinner; Codex/Antigravity use the same fallback). **The exact OSC 7501 wording and glyph set were not compared with Orca's source in this slice; unverified.**
- The scanner runs on the PTY data stream in main, keeps only an unfinished OSC sequence (≤ 256 chars) and drops everything else; terminal output is never stored or logged.
- Event `terminal:agent-status (id, status, source)` goes only to the owning `webContents` (`preload.cjs` `terminal.onAgentStatus`, typed optional in `window.works.desktop.terminal`). Status is cleared when the PTY exits/is killed/owner is destroyed (`detach`).
- Logging: `agent-hook pane=<id> event=<Name>` and `agent-status pane=<id> status=<s> source=<s>` only.

## B. Codex & Antigravity investigation (ADR risk 5) — result: no per-launch mechanism; OSC/title fallback

| Agent | Finding (this machine) | Decision |
|---|---|---|
| Codex (`codex-cli` 0.177.4) | Hooks exist (`codex features list`: `hooks` stable) but live in `config.toml`/`hooks.json` under `CODEX_HOME` or project `.codex/`, and need persisted hook trust; `--dangerously-bypass-hook-trust` is flagged DANGEROUS. `-c key=value` is marked deprecated; `-p <profile>` reads `$CODEX_HOME/<name>.config.toml` (global dir). A temp `CODEX_HOME` would lose auth/config. A project `.codex/` would modify the owner's workspace. | Nothing installed. Fallback OSC/title. Re-evaluate if Codex adds a per-launch hook flag. |
| Antigravity (`agy`) | `--help` lists no hook/settings flag. | Nothing installed. Fallback OSC/title. |

No global config (`~/.claude/settings.json`, `~/.codex/**`, `agy` hooks) was read for writing or changed. The ADR risk 5 text was updated.

## C. Threat table

| Threat | Mitigation | Residual |
|---|---|---|
| Other local process posts fake status | 192-bit token, header only, `timingSafeEqual`, pane key must be an active PTY | Same-user process can read the PTY env or command line of `curl` (token visible in the process list for ~ms). Impact: only a fake status chip, no data or permission. Same-user malware already owns the machine. |
| Web page / `WebContentsView` (34.6) calls the server | Token never reaches any renderer (only in main memory and PTY env); `Host` must be `127.0.0.1:<port>`; JSON content type forces a CORS preflight, and no CORS headers are ever sent; custom headers also force preflight; no GET endpoints | A page that learns the token (cannot: not in any renderer) could still only change a status. |
| DNS rebinding | Exact `Host` check | none known |
| Prompt/tool/file content leakage | Event in URL, body discarded unparsed, only id/event/status logged (log-spy test with secret body) | The hook payload transits loopback if a custom client sends it; it is dropped. |
| Hook influences agent (T-6) | Always `{}`/200, no decision fields; hook output discarded by `-o NUL` and `exit 0` | none |
| Resource abuse | 64 KiB body cap, 8 KiB headers, 5 s timeouts, 30 events/s/pane, 6 PTY lease | local flood still costs CPU |
| Token/settings on disk | Token never written; settings file has no token/port/pane | Settings dir holds a file of non-secret command text; file removed on PTY end/quit/next start |
| Shell injection | env values only, constants for event names, hex/UUID/number formats | Env var values come from main, never from renderer |
| Renderer spoofing status | Renderer has no write path to status (`onAgentStatus` is receive-only) | none |
| Orphan hook server / port | Closed in `before-quit`+`will-quit`; test shows connection refused after dispose | hard kill of Electron frees the port with the process |
| Hook filtered by E-1 | Intended: injected after the filter, other `WORKS_*` still removed | `ANTHROPIC_*` is still dropped for agent CLIs (34.4 open item) |

## D. Evidence

- `apps/desktop/test/agent-hooks.test.mjs` (12 tests; part of `npm test -w @works/desktop`): valid token, bad/missing token, wrong `Host`, method, content type, unknown pane/event, token in query string, oversize body, rate limit and window recovery, secret payload absent from logs/status/events, `127.0.0.1` bind and close on `dispose`, token 192 bit/not on disk, settings file without token and deleted on detach/dispose, priority hook > OSC > title and stale fallback, OSC scanner (split chunks, ST, overlong), integration with `createTerminalPty` (env after E-1, other `WORKS_*` dropped, status cleared on PTY exit, event only to owner).
- `apps/desktop/test/agent-hooks-interaksi.mjs` (+ `agent-hooks-harness/`, `npm run test:agent-hooks-interaksi -w @works/desktop`, in `scripts/test-all.mjs`, one Electron process): real preload, `terminal-pty.mjs`, `agent-hooks.mjs`, `node-pty`. 11 checks OK: env present in PTY; `WORKS_DATA_DIR`/`ANTHROPIC_API_KEY` dropped; `curl.exe` from inside the shell with token from env → 200 `{}` and status `working` via hook; POST without token → 403 and no status change; `Stop` → `done`; OSC 7501 does not override a fresh hook; temp settings file created then removed on tab kill; 0 orphan `cmd/curl`; window destroy leaves 0 settings files and 0 orphans; log has no token; server refuses connections after `dispose`.
- **Real agent (Claude Code 2.1.346):** two short `claude -p` launches with `--settings <temp>` and the env of an attached pane (Haiku, 1–3 turns): events `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PostToolUse`, `Stop`, `SessionEnd` arrived at the server and produced statuses idle → working → done → hook cleared; the temp file was removed on dispose. Claude ran normally (output `ok`/`hello`).
- Checks: `tsc --noEmit` (ui) clean, ESLint 0 errors (74 warnings, unchanged), `@works/desktop test` 128/128 (incl. 12 new), `vitest` 2371/2371, `test_docs_sync`, `test_repo_hygiene`, `test_logging_privacy` pass (offline runner `-k`). Not run here: full backend offline suite and other Electron suites (CI).

## E. Not verified

- `PermissionRequest` and `Notification` hooks were wired by name but not triggered in a live run (headless `-p` has no permission prompt); `error` has no hook source yet. `Notification` also fires for idle prompts, so it can turn `done` into `waiting`.
- OSC 7501 wording/glyph table versus Orca's implementation; real Codex/Antigravity title glyphs (no live run).
- Behavior with Claude launched on a machine where Git Bash exists (the hooks use `shell: powershell`, which Claude supports on any Windows; not retested with Git Bash present).
- Hard kill of the main process leaves the settings file until the next start (swept then); not exercised.
- UI chip and launch menu (34.5c), full backend offline suite and other Electron suites (CI).
