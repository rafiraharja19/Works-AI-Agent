# Fase 34.4 🔒 — Terminal engine `node-pty` in the Electron main process (E-1, E-2) — status

Branch: `fase-34-4-terminal-pty` (base `origin/main` @ `73cefee7`). State: **implemented; PR open, waiting for security review (do not merge).**
SSOT: `docs/ARCHITECTURE.md` §15.1.B (E-1, E-2), §15.3 item 2, §15.5 risks 1 and 2, §15.6. No UI in this slice (tab `terminal` + `@xterm/xterm` = 34.5).

## A. Build and packaging spike (gate 1: PASSED)

**Choice: `node-pty@1.1.0` (official, MIT), pinned exactly.** Reasons: it is N-API (`node-addon-api`), so the ABI is stable across Node/Electron versions and
no `electron-rebuild` is needed; the tarball ships signed-by-npm-integrity `prebuilds/win32-x64` (`pty.node`, `conpty.node`, `conpty_console_list.node`,
`winpty-agent.exe`, `winpty.dll`, `conpty/conpty.dll`, `conpty/OpenConsole.exe`). `@homebridge/node-pty-prebuilt-multiarch` (0.15.0) was not needed.

| Proof | Command / result |
|---|---|
| 1. Loads in Electron 44.9.2 main on Windows | `electron.exe <spike dir>` with `require("node-pty")` and `pty.spawn("cmd.exe", ["/c","echo hello-pty"], {useConpty:true})`: output `hello-pty`, exit code 0 (`process.versions.modules` = 149). No compile step. |
| 2. electron-builder NSIS packaging | `npx electron-builder --win nsis --publish never` (temp config without `extraResources`, no UI/agent/python). `app.asar.unpacked/node_modules/node-pty/**` contains lib JS + `prebuilds/win32-x64/**`. Packaged `Works.exe` (`ELECTRON_RUN_AS_NODE=1`) loaded `resources/app.asar/node_modules/node-pty` and opened a PTY: `PACKED true 0`. `latest.yml`/blockmap are produced as before (auto-update unaffected). |
| 3. CI not broken | `python scripts/ci_prepare.py node` (`npm ci --ignore-scripts`) succeeds with the new lockfile; prebuilds are in the tarball so no install script or toolchain is needed. |

Findings that required config changes (`apps/desktop/electron-builder.yml`):
- **`npmRebuild: false`** (new). Without it electron-builder runs `node-gyp rebuild` on `node-pty` and fails on machines without Visual Studio (`Could not find any Visual Studio installation`). Safe because the module is N-API with prebuilds.
- **`asarUnpack: **/node_modules/node-pty/**`**: the native `.node`, `OpenConsole.exe`, `winpty-agent.exe` and the forked agent script must be real files on disk.
- `files` excludes: C++ sources/`deps`/`third_party`/`scripts`/`typings`/`build`, other platform prebuilds, `*.pdb` (~27 MB of symbols), `*.map`, `*.test.js`, and `node-addon-api` (build-time only; `lib/` never requires it).
- `scripts/stage-app.mjs` (portable layout) now copies the same minimal `node-pty` subset into `resources/app/node_modules/node-pty`.

Installer size (app shell only; temp config has no `extraResources`, so absolute size is smaller than a real release, the delta is what matters):

| | Bytes |
|---|---|
| Without `node-pty` | 111,820,242 |
| With `node-pty` (after the excludes above, incl. `node-addon-api` dropped) | 112,806,053 |
| Delta | **+985,811 (+0.88%, about 0.94 MiB)** |

Not verified here: a full `npm run dist` with the Python bundle, the NSIS install and auto-update round trip on the installed app (`test:installed`, `test:update-feed`), and ARM64 Windows (prebuild excluded on purpose; Works builds x64 only).

## B. Implementation

- `apps/desktop/src/terminal-pty.mjs` (new): `createTerminalPty`, `createPtyLeases`, `detectShells`, `sanitizeEnv`. `node-pty` is loaded lazily from `main.mjs` (`createRequire`), only when a terminal is first opened.
- IPC (`main.mjs`, `preload.cjs`, typed in `apps/ui/src/lib/api.ts` as optional `window.works.desktop.terminal`): `terminal:shells`, `terminal:open`, `terminal:write`, `terminal:resize`, `terminal:kill`; events `terminal:data`, `terminal:exit` go only to the owning `webContents`. Web-remote has no `window.works`, so none of it exists there.
- Shell list is fixed: `powershell`, `cmd`, `git-bash`, `wsl`. Binary paths come from constants plus system variables (`SystemRoot`, `ProgramFiles`, `ProgramFiles(x86)`, `LOCALAPPDATA`), never from `PATH` or the renderer; only installed shells are offered. `shells()` returns `{id,label}` only.
- `cwd`: validated with `validatePath(…, "dir")` (absolute, no UNC/device, exists, directory); otherwise the owner's home folder.
- E-1 env filter: drops `WORKS_*`, provider prefixes (`OPENAI_`, `ANTHROPIC_`, `GEMINI_`, `GOOGLE_API`, `GOOGLE_APPLICATION_CREDENTIALS`, `AZURE_OPENAI_`, `OPENROUTER_`, `MISTRAL_`, `COHERE_`, `GROQ_`, `XAI_`, `DEEPSEEK_`, `TOGETHER_`, `PERPLEXITY_`, `REPLICATE_`, `FIREWORKS_`, `CEREBRAS_`, `MOONSHOT_`, `DASHSCOPE_`, `HF_`, `HUGGINGFACE_`, `TELEGRAM_`, `WHATSAPP_`, `SUPABASE_`, `STRIPE_`, AWS secret/session/access keys, `GITHUB_TOKEN`, `GH_TOKEN`, `NPM_TOKEN`) and any name ending in `API_KEY`, `ACCESS_KEY`, `PRIVATE_KEY`, `SECRET[_KEY]`, `TOKEN`, `PASSWORD`, `PASSWD`, `CREDENTIAL(S)` (case-insensitive). `secret_store` secrets are never in the main process env.
- E-2: `createPtyLeases(6)` is a global counter; `acquire()` throws `terlalu banyak terminal (maks 6)` on the 7th and returns an idempotent release function. `main.mjs` exports the instance as `ptyLeases` so the Run code block card (34.11) shares it.
- Cleanup (process tree via `node-pty` kill plus `taskkill /PID <pid> /T /F`): `webContents` `destroyed`, `render-process-gone`, main-frame non-same-document navigation (reload), `before-quit`, and `will-quit` (second net).
- Logging: only `terminal <id> open shell=<id>`, `exit code=<n>`, `killed`. No data, no cwd, no input. Error text returned to the renderer for spawn failure is `terminal gagal dibuka: <code>` (the original message can contain paths).
- CSP (`csp.mjs`) and the renderer are untouched.

## Tests

- `apps/desktop/test/terminal-pty.test.mjs` (18 tests, `node-pty` mocked; part of `npm test -w @works/desktop`, 115 tests pass): shell id validation, E-1 filter, 6-PTY limit and slot release, cleanup on destroyed/render-gone/reload/dispose, ownership per `webContents`, `cwd` fallback, cols/rows and write limits, `assertTrusted` + non-main frame rejection on every IPC, no content in logs.
- `apps/desktop/test/terminal-pty-interaksi.mjs` (+ `terminal-pty-harness/`, `npm run test:terminal-pty-interaksi -w @works/desktop`, also in `scripts/test-all.mjs` as `desktop terminal-pty-interaksi`, one Electron process): the real preload, real `terminal-pty.mjs`, real `node-pty` over real IPC without backend/UI. Verified: shells listed without paths, free-form shell ids rejected, `echo` output read back, resize to 100 columns confirmed by `mode con`, 7th PTY refused, `kill` removes shell and its `ping` child and frees the slot, killed id rejected, reload clears all PTYs, destroying the window leaves no `cmd`/`ping` orphan (checked against the process list by pid).
- Checks run: `tsc --noEmit` (ui) clean, ESLint 0 errors (74 warnings, unchanged class), `vitest` 2359/2359, `@works/desktop test` 115/115, `test_repo_hygiene`, `test_docs_sync`, `test_logging_privacy` pass (offline runner `-k`), `npm ci --ignore-scripts` ok. Not run here: full backend offline suite, the other Electron interaction suites (need a UI build and backend venv; CI runs them).

## Security audit of the diff (self-audit)

| Area | Result |
|---|---|
| Command injection via shell id / cwd / args | Renderer sends only an id from a fixed list; file and args are constants; `cwd` goes to `spawn` options (no shell string); unknown ids, paths and `cmd.exe` are rejected (unit and Electron tests). Shell binaries are resolved from system variables, not `PATH`. Residual: the Git Bash path under `%LOCALAPPDATA%\Programs\Git` is user-writable; an attacker who can write there already runs as the user. |
| Env / secret leak into PTY | Deny-list E-1 tested for `WORKS_*`, provider keys, suffix rules. Residual: a deny-list cannot know every secret name (for example `DATABASE_URL`, custom `MYSVC_KEY`); this is the owner decision E-1 (user env minus Works/provider keys). Dropping `ANTHROPIC_*`/`OPENAI_*` also hides those keys from agent CLIs started in the terminal; revisit with 34.5b/34.5c if needed. |
| IPC from untrusted frame/window | Every handler calls `assertTrusted` (URL of `senderFrame`) and rejects frames with a parent. Sessions belong to one `webContents`; other windows cannot write/resize/kill (tested). Residual (ADR §15.5 risk 2): XSS in the Works renderer still means shell access; CSP unchanged, no IPC runs arbitrary commands outside a PTY. |
| Orphan processes | Verified in real Electron for kill, reload and window destroy. Not verified: hard kill of the main process, `app.exit()` paths that skip `before-quit`. Console close by ConPTY normally ends the shell, but this was not tested. Note: `node-pty`'s own `kill()` forks a console-list agent that prints `AttachConsole failed` to stderr when the shell was already ended by our `taskkill`; harmless (no GUI console), no effect on cleanup. |
| Terminal output to logs / DB / agent | Output only flows `node-pty` to the owning renderer. The main process never stores it; logging contains ids and exit codes only (tested with a log spy); nothing is sent to the backend. |
| Resource abuse | Max 6 PTYs, 64 KiB per `write`, cols 2–500, rows 1–200. Residual: no flow control from PTY to renderer (a command like `yes` can flood the renderer); address in 34.5 with `xterm` write callbacks. |
| New dependency `node-pty@1.1.0` | MIT; only runtime dependency `node-addon-api` (MIT, build-time, excluded from the package). `npm audit` reports no advisory for it. Ships prebuilt binaries, including Microsoft `OpenConsole.exe` and `conpty.dll`, which are protected by the lockfile integrity hash only (no independent provenance check done). Install script (`prebuild.js || node-gyp rebuild`) is skipped by `--ignore-scripts` in CI and exits 0 locally because prebuilds exist. Attribution added to `THIRD_PARTY_NOTICES.md`. |

## Open items for later slices

- 34.5: xterm flow control, shell picker UI, passing the conversation work folder as `cwd`.
- 34.11: acquire slots from `ptyLeases` for Run cards.
- 34.5b: `WORKS_PANE_KEY`/hook variables are removed by the E-1 filter by design; the hook server injects them explicitly after the filter.
