# Fase 34.5 — Terminal tab (`@xterm/xterm`) in the Workspace — status

Branch: `fase-34-5-terminal-tab` (base `origin/main` @ `3411a431`). State: **implemented; PR open, waiting for owner screenshot approval (do not merge).**
SSOT: `docs/ARCHITECTURE.md` §15.2, §15.3, §15.1.B, §15.6. Engine: Fase 34.4 (`node-pty` in Electron main).

## What was built
- `terminal` tab kind is active. The `+` menu lists only detected shells (PowerShell, Command Prompt, Git Bash, WSL) through `useInstalledShells()`. `shellId` is stored in the layout model. Works in split and collage.
- Session registry (`apps/ui/src/lib/terminal/session.ts`) keeps one xterm per `tabId` outside React, so hiding a tab does not kill the shell. A layout reaper kills sessions whose tab is closed or dormant.
- cwd is the conversation work folder (`GET /api/conversations/{id}/work-folder`).
- Restore (O-3): terminal tabs come back dormant with "Session ended · Click to start <shell>". Nothing reruns on its own. Closing a tab or the window kills the PTY.
- Exit shows "Process exited (code N)" plus Restart. The 6-PTY limit (E-2) shows a toast and an inline status bar, and creates no session.
- Addons: only `@xterm/addon-fit` (needed to size cols/rows). No web-links or unicode addon, to stay minimal. Both packages are MIT, pinned exactly, listed in `THIRD_PARTY_NOTICES.md` and guarded by `notices.test.ts`.
- Flow control: renderer counts unwritten bytes (high 512 KiB, low 128 KiB) and calls the new IPC `terminal:flow` (pause/resume `node-pty`). Only the session owner can call it and the argument must be a boolean.
- Theme and font are read from CSS tokens at runtime (no hex in source), re-applied when `data-theme` changes.
- Copy/paste: Ctrl+Shift+C / Ctrl+Shift+V and the right-click `ContextMenu`.

## Keyboard rule (one rule, `lib/terminal/keys.ts`)
All keys go to the shell except Ctrl+Shift+C/V and the app-reserved keys Ctrl+Tab, Ctrl+Shift+Tab, Ctrl+W, Ctrl+\, Ctrl+;, Ctrl+/, Ctrl+Shift+A. Consequence: Ctrl+W and Ctrl+\ do not reach the shell.

## Privacy
Terminal output lives only in xterm's in-memory scrollback. It is never sent to the DB, logs, agent context, localStorage or IndexedDB. A unit test asserts no storage writes.

## Tests
- Vitest (UI): 2371/2371 pass. New: `lib/terminal/{flow,session,notices}.test.ts`; edited tab bar, provider and new-tab-menu tests.
- Desktop: `npm test -w @works/desktop` 116/116 (new `flow` test).
- Real Electron: `apps/desktop/test/fase-34-5-terminal-tab-interaksi.mjs`, 36/36 (one window, real PowerShell): dormant after reload with no new process, start, type and read output, resize through window width, large-output flood without renderer freeze, shell filter in the menu, close tab leaves 0 orphan processes, 2-pane split with chat, 6-PTY limit error, light and dark background follows `--bg`.
- Lint 0 errors; typecheck has no new errors (existing unrelated errors in `side-chat-content.tsx` and `routes/chat.tsx`).

## Screenshots (1280x800, `docs/design/screenshots/fase-34-5-terminal-tab/`)
| | Light | Dark |
|---|---|---|
| (a) PowerShell with output | ![](../design/screenshots/fase-34-5-terminal-tab/a-powershell-keluaran-light.png) | ![](../design/screenshots/fase-34-5-terminal-tab/a-powershell-keluaran-dark.png) |
| (b) `+` menu, shell list | ![](../design/screenshots/fase-34-5-terminal-tab/b-menu-plus-shell-light.png) | ![](../design/screenshots/fase-34-5-terminal-tab/b-menu-plus-shell-dark.png) |
| (c) Dormant tab | ![](../design/screenshots/fase-34-5-terminal-tab/c-dormant-light.png) | ![](../design/screenshots/fase-34-5-terminal-tab/c-dormant-dark.png) |
| (d) 2-pane split with chat | ![](../design/screenshots/fase-34-5-terminal-tab/d-split-2-pane-light.png) | ![](../design/screenshots/fase-34-5-terminal-tab/d-split-2-pane-dark.png) |
| (e) 6-PTY limit | ![](../design/screenshots/fase-34-5-terminal-tab/e-batas-6-pty-light.png) | ![](../design/screenshots/fase-34-5-terminal-tab/e-batas-6-pty-dark.png) |

## Not verified
Real Git Bash and WSL sessions (this machine has PowerShell, cmd and WSL listed, only PowerShell and cmd were started). Hard-kill of Electron (orphans after a crash). Viewport sizes 720x800 and 720x600 were not swept. The vault mockup was not compared side by side. Out of scope: agent status (34.5b), Agent CLI (34.5c), Run code block (34.11), browser tabs.
