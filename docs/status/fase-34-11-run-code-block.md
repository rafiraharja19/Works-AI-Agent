# Fase 34.11 — Run code block = terminal in the chat card (E-3, E-8) — status

Branch: `fase-34-11-run-code-block`. State: **implemented; PR open, waiting for the security review and the owner's screenshot approval (do not merge).**
SSOT: `docs/ARCHITECTURE.md` §15 (E-1 env filter, E-2 6-PTY limit, E-3 Pyodide removal, E-8 permission card). Runs in parallel with 34.9; no change to `browser-tab.mjs` or browser components.

## A. Owner decisions (2026-12-16, relayed by the coordinator)

1. **Languages:** Python, JavaScript (node), PowerShell, Bash, cmd/bat.
2. **cwd:** the conversation's work folder when it has one, otherwise a per-run temporary folder.
3. **No automatic timeout, only a Stop button.** The 10-minute constant was dropped. E-2 still applies: the limit is 6 concurrent PTYs (shared with terminal tabs) and every PTY is cleaned up when its tab, window or the app closes.
4. **Approval only by a click on Allow or Always allow in the card** (E-8: Always allow is per conversation until Works closes). No auto-approve. Allow and Deny are written to `audit_log` with metadata only (language, interpreter label, SHA-256 of the code), never the code.
5. (E-3, final) Pyodide is removed: `code-run-panel.tsx`, `lib/python-runner.ts`, `lib/python-frame.js`, `lib/python-standalone.ts`, `prepare-pyodide.mjs`, their tests, the `pyodide` dependency, the CSP `unsafe-eval` for the sandbox frame and the jsdelivr `connect-src`. Web-remote loses Run; the PTY exists only in the desktop app.

## B. How it works

- The Run button (Play icon, `data-code-run-button`) shows only in the desktop app, for fence languages that map to a fixed id (`lib/terminal/run-code.ts`).
- Two-step IPC, all in `apps/desktop/src/code-run.mjs`:
  - `terminal:run-prepare {language, code, conversation}` has **no side effects** (no file, no process). It returns a single-use token plus the interpreter label, file name and code hash.
  - `terminal:run-start {token, decision, cwd, cols, rows}` runs only after Allow / Always allow (or `preapproved` when main itself recorded an Always allow for this conversation and language). Only then is the temp file written and the PTY opened through the existing 34.4 engine (`terminal-pty.mjs` `open(event, request, launch)`; the third argument is internal and unreachable from IPC).
  - `terminal:run-deny {token}` discards the token and runs nothing.
- The card (`code-run-card.tsx`) shows "Run <file> with <interpreter>?" with the code, Deny, Always allow and Allow. After Allow it shows an xterm terminal in the card (typing answers `input()`), Stop, exit code and Run again. The card unmounting denies a pending token and kills a live process.
- The renderer sends only a fixed language id, the code text and the conversation id. Interpreter, file name, argv and cwd are decided in the main process.
- Interpreters: `python` (skipping the WindowsApps Store stub) then `py -3`; `node`; PowerShell with `-NoLogo -NoProfile -ExecutionPolicy Bypass -File`; Git Bash; `cmd /d /c`.

## C. Threat / mitigation table (for the security review)

| # | Threat | Mitigation | Evidence |
|---|---|---|---|
| T1 | Code runs without the owner's consent | `prepare` has no side effects. `start` needs a main-held single-use token and decision `allow` / `always`. Deny and closing the card discard the token. | `test/code-run.test.mjs` (prepare, Deny, token single-use) |
| T2 | Renderer (or a page script) forges a start | Token is random, bound to the owning `webContents`, expires after 5 minutes, at most 20 pending. `assertTrusted` main-frame check as for every `terminal:*` call. | `code-run.test.mjs` token/owner/TTL |
| T3 | Renderer picks the executable or arguments | Only a fixed language id crosses IPC. Interpreter, file name, argv and cwd are mapped in main; unknown ids are rejected. | `code-run.test.mjs` validation and `resolveInterpreter` |
| T4 | `preapproved` used to skip the card | Accepted only if main recorded an Always allow for `<conversation>:<language>` (in memory, cleared when Works closes). | `code-run.test.mjs` Always allow scoping |
| T5 | Secrets leak into the program environment | Spawn env passes through the E-1 filter (no `WORKS_*`, API keys or session token). | `code-run.test.mjs` sanitized env |
| T6 | Resource exhaustion | Shares the E-2 limit of 6 PTYs; code size capped at 256 KiB; no auto-timeout by owner decision, so Stop is the control and PTYs die with tab, window or app. | `code-run.test.mjs` 6-PTY limit; Electron run |
| T7 | Temp file left behind or read by others | Written only after Allow in `<dataRoot>/run-code/<uuid>/` with mode 0600; deleted after the process dies (exit, Stop, destroy) and wiped at startup. | `code-run.test.mjs` cleanup; Electron `runDirEntries()` is empty |
| T8 | Code content ends up in logs or the database | Audit stores only language, interpreter label, SHA-256 and result; the API model is `extra="forbid"` and the hash pattern rejects code. Terminal output stays in renderer memory only. | `test_code_run_audit.py` |
| T9 | Deny or Allow not auditable | `POST /api/audit/code-run` writes an `audit_log` row (`code_run`) with a separate result for each path: `allowed` (Allow click), `always_allowed` (Always allow click), `preapproved` (later run covered by an earlier Always allow, no click), `denied` and `failed`; unknown results are rejected with 422. | `test_code_run_audit.py` |
| T10 | Pyodide / jsdelivr remnants widen the CSP | CSP is back to `script-src 'self' 'wasm-unsafe-eval'`, `connect-src 'self' <backend>`, `frame-ancestors 'none'`; no `unsafe-eval`, no sandbox frame, no `/pyodide/` CORS header. | `test/units.test.mjs`, `test_remote_access.py` |
| T11 | Code is dangerous by nature (user runs what the model wrote) | Accepted risk, stated on the card ("runs on your computer with your user permissions. Only allow code you trust") and gated by T1. There is no sandbox. | Owner decision |

## D. Verification

- Backend: `test_code_run_audit`, `test_route_inventory`, `test_docs_sync`, `test_remote_access`.
- Desktop: `node --test test/code-run.test.mjs` (9), `units.test.mjs`, `terminal-pty.test.mjs`.
- UI: `code-run-card.test.tsx` (6), `session.test.ts`, `toolbar-button.test.tsx`, `desktop-section.test.tsx`, tsc and eslint clean.
- Electron: `npm run test:fase-34-11-run-code-block -w @works/desktop` (37 checks: permission card, Deny runs nothing, Allow shows the terminal, `input()` answered, Stop, no auto-kill, no orphan python, no leftover temp files, 720x800 and 720x600 without horizontal scroll, light and dark).
- Screenshots (light and dark) in `docs/design/screenshots/fase-34-11-run-code-block/`: `a-kartu-izin-*` (permission card), `b-berjalan-*` (running terminal), `c-input-dijawab-*` (`input()` answered), `d-deny-*` (Deny result).

## E. Not verified

- PowerShell, Bash, cmd and node launch paths are covered by unit tests with a fake PTY; only Python was run for real in Electron.
- No mockup exists for the Run card (T14 has none in the unified mockup), so the layout is my own following repo tokens; the owner decides on the screenshots.
