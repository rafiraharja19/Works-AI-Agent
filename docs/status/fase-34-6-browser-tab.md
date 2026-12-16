# Fase 34.6 🔒 — Isolated `WebContentsView` browser tab (E-4, E-6, E-7) — status

Branch: `fase-34-6-browser-tab` (base `origin/main` @ `48999283`). State: **implemented; PR open, waiting for owner approval via screenshots and security review (do not merge).**
SSOT: `docs/ARCHITECTURE.md` §15.1 (E-4, E-6, E-7), §15.3 item 3, §15.5 risks 2, 3, 4, 9. Out of scope (later slices): new-tab page, Suggested Web, ⋯ menu (34.7), SourcesCard/browser_control (34.8), Grab/Draw (34.9), bookmark import (34.10), Drive picker (34.12), cookie import (34.13/34.14).

## A. What was built

- `apps/desktop/src/browser-tab.mjs` (new, dependency-injected so it is unit-testable): URL validation, request blocking, session lock-down, download handling, and `createBrowserTabs` (the tab controller).
- Page isolation: each tab is a `WebContentsView` on the shared persistent partition `persist:works-browser` with `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`, `webviewTag: false`, `devTools: false`, `nodeIntegrationInSubFrames: false`, `webSecurity: true`, and **no preload**. The page therefore has no `window.works`, no IPC and no Node.
- Navigation: only `http:`/`https:` without credentials and at most 2048 characters. Checked in main on `loadURL`, `will-navigate`, `will-redirect`, and `setWindowOpenHandler`; sub-frame navigation to anything except http(s)/about:blank/data/blob is cancelled. `window.open` to an allowed URL becomes a new **Works browser tab** (`browser:popup` to the owner window); there is never a new `BrowserWindow`.
- Permissions: `setPermissionRequestHandler` and `setPermissionCheckHandler` deny everything; device permission and display-media handlers deny as well.
- Request blocking (decision): `session.webRequest.onBeforeRequest` cancels any request to a **port** used by Works (backend origin, agent hook server from 34.5b, dev UI) for **any host name**. Blocking by port, not by host, defeats DNS rebinding (a public name that resolves to 127.0.0.1). Other loopback ports stay reachable so users can open local dev servers. Side effect: a real site that happens to use the same random port as Works is blocked too (very rare). Sub-resource schemes other than http/https/ws/wss/data/blob are cancelled. The port set is recomputed on every request because backend and hook ports can change.
- IPC `browser:open|navigate|back|forward|reload|stop|setBounds|setVisible|close|state`: every call runs `assertTrusted` (Works window, main frame only), arguments are validated (tab id pattern, URL, bounds), and each tab belongs to the `webContents` that opened it (other senders get "tab not found"). State events (`browser:state`, `browser:popup`, `browser:download`) go only to the owner. At most **8** concurrent browser tabs (`tab-limit:8`). Owner `destroyed` or a main-frame navigation of the Works window destroys all its views; `before-quit` disposes all.
- Logging: only `browser tab <id> host=<hostname>`. No path, query, title or page content is logged, stored in SQLite, or passed to agent context.
- History: only the last URL per tab is persisted (in the workspace layout). A main-process in-memory history (max 500, http(s) only, no credentials) is prepared for 34.7 and has no UI and no consumer.
- Keyboard rule: all keys belong to the page except the Works shortcuts Ctrl+Tab, Ctrl+Shift+Tab, Ctrl+W, Ctrl+\, Ctrl+;, Ctrl+/, Ctrl+Shift+A, Ctrl+B, Ctrl+N, Ctrl+K, Ctrl+, and Ctrl+1..4. They are intercepted in `before-input-event` and re-sent to the Works window.
- Downloads (E-6): `will-download` redirects the file to a private temp `.part` file, shows the Windows save dialog (`dialog.showSaveDialog` in main) with a sanitized default name (path parts, control/bidi/illegal characters, Windows reserved names such as CON/NUL, trailing dots/spaces, double extensions before runnable types, max 120 characters), then moves the file to the chosen path. Cancel deletes the temp file. Files are never opened automatically and there is no silent download folder.
- Mark-of-the-Web: see section D.
- Cookie encryption (E-7): `electronFuses: { enableCookieEncryption: true }` in `apps/desktop/electron-builder.yml`. See section E.
- UI: `browser` tab kind is active (`+` menu entry "Works browser", badge "Browser"). `BrowserTabPane` has Back, Forward, Reload/Stop, a lock/warning indicator, and an address field. Input without a scheme becomes `https://`; text that is not a URL shows an inline error and is **never sent to a search engine**; other schemes show an error. Buttons are 32 px with aria-labels. Tab title follows the page title (React text only); the favicon is not fetched (default tab icon).
- Dormant on restore (O-3): a restored browser tab shows its last URL, "Pages do not load automatically after a restart." and a "Click to load" button; no view is created until the click.
- Bounds sync: the pane measures its host element with `requestAnimationFrame`, sends `setBounds` on change (split, collage, resize, tab switch) and hides the native view (`setVisible(false)`) while any menu, dialog, alert dialog, listbox or popper wrapper (not tooltips) is in the DOM. Only the active tab has a pane, so inactive tabs are hidden on unmount.
- Test hook: `WORKS_TEST_SAVE_DIALOG` (a directory means auto-choose a file there, empty means cancel) replaces the save dialog **only when the app is not packaged**.

## B. Threat and mitigation table

| Threat | Mitigation | Evidence |
|---|---|---|
| XSS in a web page reaching Works IPC | No preload, sandbox, context isolation; page has no bridge. Works IPC only from the trusted Works main frame; per-`webContents` ownership | Unit tests (trust, ownership, webPreferences); Electron: `window.works`/`require`/`process`/`module`/`electron`/`Buffer` all `undefined` |
| Page calls the Works backend or hook server (SSRF to loopback) | Port-based `onBeforeRequest` block for any host | Electron: fetch, XHR and WebSocket to the backend port rejected, also via `localhost`; control: another loopback port reachable. Hook port: unit test only |
| Dangerous scheme navigation or redirect | Allow-list http/https in main for navigate, redirect, popup, sub-frame; `loadURL` input validated | Unit tests incl. `file:`, `javascript:`, `data:`, `chrome:`, `devtools:`; Electron: `file:`, `chrome:`, `devtools:` navigation, a 302 redirect to `file:`, and `window.open(file:/javascript:)` rejected |
| Popup spam or new windows | `window.open` denied; allowed URL becomes a Works tab; tab cap 8 | Electron: no extra `BrowserWindow` target, popup opens a Works tab; 9th tab rejected |
| Device permissions | All permission/check/device/display-media handlers deny | Electron: geolocation `denied:1`, notification `denied`, camera and clipboard `NotAllowedError` |
| Malicious download / MotW | Save dialog only, sanitized name, never auto-open, MotW ADS | Unit tests; Electron: `..\invoice.pdf.exe` saved as `_invoice_pdf.exe`, `CON.txt` as `_CON.txt`, no `.part` left, ADS read back |
| Title or favicon as an XSS vector into the Works DOM | Title is sliced to 200 characters and rendered only as React text; no favicon fetched | Code review of `session.ts` / pane (no `dangerouslySetInnerHTML`) |
| Orphan processes | `close`/owner destroy call `webContents.close`; reload of the Works window destroys views | Electron: renderer process count back to baseline after closing 8 tabs |
| Cookie theft from disk | Fuse `EnableCookieEncryption` | Section E |
| Log or DB leak of browsing data | Logs host only; history in memory only | Unit test on log content |

## C. Tests and evidence

- `npm test -w @works/desktop` includes `test/browser-tab.test.mjs` (18 tests): URL/scheme rejection, `shouldBlockRequest`, filename sanitization, Zone.Identifier content, shortcut matcher, bounds validation, IPC trust and ownership, webPreferences, tab limit, destroy on close and owner destroy, log content, download flow including cancel.
- UI: `src/lib/browser/address.test.ts` and the updated dormant text in `workspace-tab-bar.test.tsx`; typecheck and eslint on changed files are clean.
- Real Electron: `npm run test:fase-34-6-browser-tab -w @works/desktop` (`test/fase-34-6-browser-tab-interaksi.mjs`), isolated `WORKS_DATA_DIR`, `NO_PROXY=127.0.0.1,localhost`, local test pages served by the script. Last run: **73/73 checks pass** in light and dark (probes, scheme/redirect/popup blocking, permissions, address bar behaviour, overlay hide/show, bounds in split and on resize, inactive tab hidden, tab limit, renderer processes back to baseline, download and MotW).
- Screenshots (light + dark, whole window including the native view, captured by the script from the screen with the window made topmost; the window is about 1.25x device pixels): [`docs/design/screenshots/fase-34-6-browser-tab/`](../design/screenshots/fase-34-6-browser-tab/)
  - a: browser tab with address bar and test page — `a-browser-tab-light.png`, `a-browser-tab-dark.png`
  - b / d: `+` menu with the "Works browser" entry open over the browser pane (native view hidden, menu not covered) — `b-menu-plus-*.png`
  - c: split with a chat pane — `c-split-2-pane-*.png`
  - e: dormant "Click to load" — `e-dormant-*.png`
  - f: invalid text / scheme error — `f-error-skema-*.png`; tab limit error — `f-batas-8-tab-*.png`
  - g (save dialog): not captured; the system dialog cannot be driven through CDP, so the script uses the test stub.

## D. Mark-of-the-Web result

A probe app (Electron 44.9.2, `setSavePath` to a normal folder, download from a local server) shows that Chromium **adds the ADS itself**: `[ZoneTransfer] ZoneId=3` plus `HostUrl=...`, without `ReferrerUrl`. Works still writes the stream explicitly after moving the file (`ZoneId=3`, `ReferrerUrl`, `HostUrl`, http/https only, credentials stripped), because the file goes through a temp folder and a cross-drive move falls back to copy, which drops the ADS. The Electron test reads the stream back: `ZoneId=3`, `ReferrerUrl=http://127.0.0.1:<port>/`, `HostUrl=http://127.0.0.1:<port>/dl`.

## E. Fuse `EnableCookieEncryption` (E-7) — result: enabled

Test on a **copy** of the real profile (`%APPDATA%\Works\desktop` copied read-only to a scratch folder; the real profile has no cookie database and `works.db` was not touched). Probe app plus a copy of the Electron binary with the fuse flipped:

1. Unfused: wrote cookie `c_old`.
2. Fused: `c_old` (old plaintext) still readable; wrote `c_new`.
3. Fused again: both readable.
4. Rolled back to unfused: **all cookies empty (old and new lost)**.

Conclusion: enabling is safe for existing installs (nothing is lost) and the current real profile has no cookies at all. **Recovery plan:** never disable the fuse in a later release without warning; if it ever must be disabled, the browser partition sessions are lost and the user logs in again. Decision: enabled via electron-builder `electronFuses`. **Not verified:** a packaged build (`electron-builder --dir` or an installer) was not produced in this session, so the fuse in the final binary and the installed-app upgrade path are unverified; check it in the release pipeline.

## F. Unverified or known limits

- Packaged-build fuse state (see E) and the real Windows save dialog (only the stub was exercised).
- Hook-server port blocking is covered by a unit test, not by an Electron run (the hook server only starts with a terminal tab).
- Forwarding of Ctrl+W/Ctrl+B etc. from a focused page view to the Works window is implemented and unit-tested at the matcher level, but not exercised end to end in Electron.
- The tab menu label stays "Works browser" (existing product naming) with the badge "Browser".
- Bounds assume zoom factor 1; toasts are not treated as overlays.
- The Works web search is intentionally absent: non-URL text is an error, not a search.
- `handleDownload` has no internal try/catch; the caller in `main.mjs` cancels the item and logs on failure.

## G. Self-audit of the diff

- No file under `services/agent/**` changed; no new dependency; no new third-party asset (no logo or notices change).
- Web pages cannot reach IPC: the `WebContentsView` has no preload and every channel runs `assertTrusted` plus main-frame and ownership checks.
- All URL entry points (IPC `open`/`navigate`, `will-navigate`, `will-redirect`, popup, sub-frame) go through the same http(s) allow-list in main; the renderer-side check is only for nicer errors.
- Page title is length-limited; URL and title are rendered only as React text.
- Test-only environment variable `WORKS_TEST_SAVE_DIALOG` is ignored in packaged builds.
- Live data: Electron tests ran with a temporary `WORKS_DATA_DIR`; the real `works.db` and profile were not written.
