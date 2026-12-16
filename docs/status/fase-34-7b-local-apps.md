# Fase 34.7b — Local apps on the new-tab page (port scanner, attribution, probe, Stop, audit, setting) — status

Branch: `fase-34-7b-local-apps` (base `origin/main` @ `7b6d5e1c`). State: **implemented; PR open, waiting for owner approval via screenshots (do not merge).**

Scope is the core slice only. The Orca-style restyle of the new-tab page and of the toolbar/⋯ menu was moved out of this PR by the owner (34.7c new-tab page, 34.7d toolbar and menu); nothing of it is in this diff.

## A. Summary

- New-tab page gets a "local apps" section under *This workspace*: apps whose dev-server URL was printed in one of this window's Works terminals (label + title + `localhost:PORT` + **Stop**), and a collapsed "N running in other workspaces" line (process name + port when expanded).
- Main process (Windows only) scans listening TCP sockets, maps PID → process name, taps PTY output read-only for loopback URLs, probes the page title, and owns the Stop flow. The renderer only ever sees opaque entry ids issued by main, never PIDs.
- Every Stop attempt is written to `audit_log` through a new, narrow endpoint (decision A below).
- Setting "Show local apps on the new tab page" (Settings > Browser & vault, default ON, `localStorage` key `works.localApps`). Off = no scanning, no PTY tap, section hidden.
- Non-Windows: scanner returns an empty list; the section is hidden.

Files: `apps/desktop/src/local-ports.mjs`, `local-probe.mjs`, `local-apps.mjs` (new); `terminal-pty.mjs` (tap hook + `sessionList()`), `main.mjs`, `preload.cjs`; UI `components/browser/local-apps-section.tsx`, `new-tab-page.tsx`, `settings/browser-section.tsx`, `lib/local-apps.ts`, `lib/api.ts`, `main.tsx`; backend `routers/admin.py` (+ route inventory, remote-access blocklist, API docs).

## B. PID → process mechanism, and a deviation from the brief

Chosen: `netstat.exe -ano -p tcp` and `-p tcpv6` (a listening row is the one whose remote port is 0, so it does not depend on the localized state word) plus `tasklist.exe /FO CSV /NH` for the PID → name/session table. At Stop time, `tasklist /V /FO CSV /NH /FI "PID eq N"` adds the owning user. All through `execFile` with fixed argv: no shell, no PowerShell, no string from a process ever reaches a command line. `wmic` is not used (removed from current Windows 11).

**Deviation:** the brief asked for attribution by "child of a terminal tab" and "cwd in the workspace folder", plus a same-start-time check before Stop. None of these is available without PowerShell/WMI:

- cwd and command line: not exposed by `tasklist`/`netstat`. Consequence (also a benefit): **no command line or cwd is ever read**, so none can leak.
- Parent PID and start time: I first tried `typeperf` counters (`\Process(*)\Creating Process ID`, `\Elapsed Time`). They are **unreliable**: `typeperf -sc 1` with wildcard instances returns `name#N` instances that misalign across the three counters when processes start or exit during the sample. Measured on this machine: a test child that was 4 s old reported an elapsed time of 25 081 s, and parents were wrong. Trusting that data would make attribution and the PID-swap check give wrong answers, so it was removed entirely (code, tests and parser deleted).

What attribution is now: an app is "in this workspace" only if a loopback URL for that port was printed in a terminal owned by the requesting window **and** the PID listening on that port is the one seen when the label was bound. The label is dropped if the port is later held by another PID or the process disappears. A server that prints no URL (or is started outside Works) lands in "other workspaces". "Workspace" is approximated as "terminals of the requesting window" (there is no per-folder workspace id in main).

PID-swap defense at Stop (replaces the start-time check): same PID, same process name (`inspect`), still the listening holder of the same port, user equals the current user, not a service/system session, not a Works PID, not a Works-blocked port; all re-verified **again after the confirm dialog and immediately before the kill**. Residual risk: a PID being freed and reused by a process with the same image name that also listens on the same port, inside the window between the second check and `process.kill` (microseconds; see section F).

## C. Audit decision A and the forgery risk

Coordinator decision A: `POST /api/audit/desktop-action`, fixed tool `local_app:stop`, actor `user`, body limited to `process` (1–64 chars, no control characters), `port` (1–65535) and `result` (`stopped`/`refused`/`failed`), `extra=forbid`. No command line, no title, no new schema. Same bearer auth as every other route; the route is **not** in the remote-access `ALLOWED` list (default-deny; test added) and not exposed as an agent tool.

Forgery risk: any local process that holds the backend token can write a fake "Stop" entry (and can already call the other admin routes). The token is held by Works main and its renderer; a process that can read it is already inside the trust boundary. The entry's content is whitelisted so it cannot carry free text. The audit log states what the *user's desktop reported*, not a cryptographic proof.

## D. Threat / mitigation table

| Threat | Mitigation |
|---|---|
| Wrong-process kill / PID swap | Entry ids are issued by main and map to (pid, port, name); Stop re-scans, requires same PID + same name + still the port's listener, then asks for native confirmation naming process and port, then re-verifies and only then kills that single PID (`process.kill(pid)`, no process tree). |
| TOCTOU between click, dialog and kill | Verification runs twice: before the dialog and after it (unit test: owner changes while the dialog is open → refused, nothing killed). |
| Killing system/service/other-user processes | Refused when session number is 0, name is in a system-process list, the user differs or cannot be read, or the PID is a Works process (backend, Electron, PTYs). Refusal is audited as `refused`. |
| Shell injection via process name | No shell. `execFile` with constant argv; the only interpolated value is a validated positive integer in `PID eq N`. Names are control/format-character stripped and capped at 64. |
| Probe to non-loopback / SSRF / redirect | Probe host must be a loopback literal or resolve (all addresses) to loopback; other hosts return no title. One GET, short timeout, body cap, redirects followed only same-origin, no cookies or credentials. Self-signed TLS is accepted only inside the probe's own request options. |
| Page title as markup | Title is control/bidi-stripped, collapsed, ≤120 chars, rendered as React text. Electron check: a page title `<script>alert(1)</script>` shows literally, no script element. Title never goes to the model, agent, log or audit. |
| Command-line leak | Never read (see B). Audit body has no command line; backend schema forbids extra fields. |
| PTY output leak | The tap only extracts loopback `http(s)` URLs, from a bounded tail buffer with ANSI stripped; it is read-only, errors are swallowed, and PTY output to the renderer is unchanged (test). Nothing is written to a file, DB or agent context; labels live in memory and die with the session. |
| Scanning while not visible / setting off | Renderer polls only while the page is visible (5 s, doubling to 60 s on no change). Main does not scan or tap when disabled (test). |
| Works' own ports shown or opened | Backend, hook (34.5b) and dev UI ports and all Works PIDs are filtered out of the list; click goes through the existing `browser:open` path, where Works ports stay blocked. |
| Untrusted caller of the IPC | `assertTrusted` + main-frame-only on `localApps:*`; arguments schema-checked (string id, boolean flag); renderer cannot pass a PID (test rejects `{ pid }`). |

## E. Test evidence

- `npm test -w @works/desktop`: **190 pass, 0 fail** (18 in `local-apps.test.mjs`: parsers EN/DE/IPv4/IPv6/garbage, argv/no-shell, platform fallback, tap, PTY unchanged, probe sanitization/redirect/size/timeout/non-loopback, attribution, label drop on PID change, setting off, IPC trust, Stop success/cancel/refusals/TOCTOU/kill failure).
- `apps/ui`: `tsc --noEmit` clean; `eslint` 0 errors; Vitest browser + settings + design tokens: 48 files, **595 pass** (7 new in `local-apps-section.test.tsx`).
- Backend: `unittest test_docs_sync test_route_inventory test_repo_hygiene test_remote_access test_desktop_action_audit`: 57 OK. `links.py docs/contracts`: 0 broken.
- Electron, real app: `npm run test:fase-34-7b-local-apps -w @works/desktop` — **37/37** (light + dark): row for a real server started in a Works terminal, title shown as text (XSS payload inert), second server (other workspace) not in *This workspace* but in the others list, click opens a Works browser tab, setting off stops scanning, Stop kills only that server (the other survives), audit entry readable through `/api/audit?tool=local_app:stop` without command line/title, empty state. `--dialog` mode (native confirm shown, cancelled): **12/12**.

## F. Not verified / limits

- Windows only; macOS/Linux scanning is not implemented (empty list by design) and was not run.
- Process names in the other-workspaces list include services owned by other users/sessions (names + ports only, see screenshot b); they cannot be stopped from Works.
- "Workspace" = terminals of the requesting window; two windows each see only their own terminals' apps. A server started outside Works never shows as "this workspace".
- Main defaults to enabled until the renderer syncs the stored setting after a restart (a few ms); a user with the setting off could get one scan in that gap.
- PID reuse inside the final check→kill gap is not eliminated (no process start time available, see B).
- The native-dialog screenshot (c) uses a desktop screenshot of the foreground window; it was checked by eye to contain only the Works window and the dialog. Non-English Windows was not run (the parsers are tested with German netstat text; `tasklist` columns are positional).
- Scanning cost: `tasklist` takes ~5 s on this loaded machine; the three commands run in parallel with an 8 s timeout each.

## G. Screenshots (1280×800, light + dark) — `docs/design/screenshots/fase-34-7b-local-apps/`

- a. This workspace with a local app: `a-this-workspace-light.png`, `a-this-workspace-dark.png`
- b. N running in other workspaces (expanded): `b-other-workspaces-light.png`, `b-other-workspaces-dark.png`
- c. Stop confirm dialog (native): `c-stop-confirm-light.png`, `c-stop-confirm-dark.png`
- d. After Stop: `d-after-stop-light.png`, `d-after-stop-dark.png`
- e. Settings with the setting: `e-settings-light.png`, `e-settings-dark.png`
- f. Empty state: `f-empty-light.png`, `f-empty-dark.png`

## H. Self security audit of the diff

- Renderer → main: only entry ids and a boolean cross the boundary; PIDs, ports to kill and command lines never come from the renderer. IPC handlers all start with `assertTrusted` and main-frame checks; no handler accepts a URL to fetch (the probe URL is built in main from a label the tap extracted and restricted to loopback).
- Kill path: one `process.kill(pid)`, no tree, only after two ownership verifications and a native confirmation; refusals, cancellations (not audited, no action taken) and failures are distinguished; failure is audited as `failed`.
- Network: the only outbound request is the loopback probe; no credentials; TLS verification is relaxed only for that request. DNS names are accepted only if every resolved address is loopback.
- Privacy: no command line, cwd, title or PTY text persisted; audit rows carry process name, port and result only.
- Backend: one new POST route, strict Pydantic model (`extra=forbid`, literals, bounded lengths), default-deny for remote devices, no schema change, route inventory hash and docs updated; no live DB touched (tests run against temp data dirs; Electron runs used `WORKS_DATA_DIR` under a tmp dir).
- Accepted risks: token-holder forgery of audit entries (C), PID-reuse micro-window (B/F).
