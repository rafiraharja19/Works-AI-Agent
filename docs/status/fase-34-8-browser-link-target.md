# Fase 34.8 — Works Browser as link target (D4, O-6) — status

Branch: `fase-34-8-browser-link-target` (base `origin/main` @ `c09603f2`). State: **implemented; PR open, waiting for owner approval via screenshots (do not merge).**
Scope: UI + one trusted pre-check IPC. No change in `services/agent/**`.

## A. What was built

- **`openLink(url, {source, click})`** (`apps/ui/src/lib/open-link.ts`): the single entry for links from untrusted content. Reads the preference `works.linkTarget` (`works` default | `system`, localStorage, same pattern as `works.uiSize`), picks the destination, and returns `"works" | "system" | null` (null = refused, nothing opened).
- **`SourcesCard`**: the `<a>` no longer has `target="_blank"`; `onClick` / middle-click (`onAuxClick`) call `openLink`. `href` stays for accessibility and hover preview.
- **Settings > Browser & vault**: new card **Links** with "Open links in: Works browser / System browser". Separate from the agent card "Browser to use" (`browserApi` / backend mode); different storage, different card.
- **IPC `browser:check`** (`browser-tab.mjs`, `main.mjs`, `preload.cjs`, `api.ts`): `assertTrusted` + main frame only; validates with `parseBrowserUrl`, rejects Works ports (`shouldBlockRequest` with the same `browserBlockedPorts`), reports the 8-tab limit. Returns `{ok:true}` or `{ok:false, reason: invalid|blocked|limit}`. Creates nothing, never logs the URL. `open` still re-validates (`parseBrowserUrl`, limit) in main, so this is a UX pre-check, not the only gate.
- **Tab creation reuses the existing path**: `openWorkspaceTab({kind:"browser", dormant:false})`. A live browser tab exists -> new tab in that group. None -> `openParallel` (side panel opens; chat and composer stay visible).
- **Focus**: `browser-tab.mjs` `open` returns focus to the Works window after a *new* view loads (`sender.focus()` now and once on `dom-ready`), because the new `WebContentsView` took keyboard focus.

### Rules (3.2)
| Case | Result |
|---|---|
| Default, desktop, valid URL | New tab in Works browser |
| Preference "System browser" | `window.open(_blank)` -> existing `setWindowOpenHandler` -> `shell.openExternal` (old behaviour) |
| Not desktop (`window.works.desktop.browser` missing) | System browser (old behaviour) |
| Ctrl / Cmd click or middle click | System browser, once (quick opt-out) |
| Not `http(s)://`, > 2048 chars, credentials, Works port | **Nothing opens** (no tab, no `openExternal`), one-line toast |
| 8 browser tabs | Toast "Browser tab limit reached (8 tabs)…", no silent fallback |

## B. 34.8 vs 34.9c (ADR note)
The "agent browser navigation" part of the 34.8 ADR is **not** done here. Agent control over a tab is the `tab` mode in **34.9b/34.9c** (BT-1..BT-5); `browser_control.py` / `tools_browser.py` are untouched. What 34.8 leaves ready for 34.9c: one preference (`works.linkTarget`) and one helper (`openLink`) so 34.9c reads the same source of truth.
Candidate callers not switched yet (next slices): chat-file-result, artifact card, Drive picker, OAuth flows (OAuth must stay in the system browser), markdown links in answers.

## C. Threat and mitigation table

| Threat | Mitigation |
|---|---|
| URL from untrusted content (web source titles/URLs, agent output) | Validated in the UI (`^https?://`, length) and again in main (`parseBrowserUrl` in `check` and `open`). Page gets the sandboxed view with no preload. |
| Dangerous scheme reaches `shell.openExternal` | UI refuses before choosing a destination, so `javascript:`, `file:`, `data:` never reach `window.open` either. Main's `setWindowOpenHandler` is unchanged and still http/https only. Test: `javascript:` and `file:` rows give a toast and zero tabs/zero `window.open`. |
| Focus theft | Side panel keeps composer visible; main returns focus to Works after a new view loads. Test: view page `document.hasFocus()` is false after open. |
| Tab limit | Pre-check in main (authoritative count) + `open` guard. Clear message, no fallback to the system browser. |
| Works ports (SSRF-like to backend/hook) | `check` rejects; request-level block from 34.6 still applies to every navigation. Test: `apiBase` URL -> `blocked`. |
| Preference mixed with agent mode | Different key (`works.linkTarget`, localStorage) vs backend `browser.mode`; different card. Test covers both. |
| Page gets Works IPC | Unchanged view `webPreferences` (sandbox, no preload). Test: opened page has no `window.works` / `window.require`. |
| URL in logs/history | `check` logs nothing; history keeps dropping query/fragment (34.7, untouched). |

### Self-audit of the diff
- No new trust: `check` follows `assertTrusted` + main-frame rule of the other `browser:*` handlers; it returns only an enum, no URL echo.
- `check` is advisory (TOCTOU): `open` repeats parse + limit; blocked ports are enforced per request anyway.
- Relaxations of 34.6/34.7 isolation: **none** (no change to sandbox, preload, port block, owner check, history, DevTools). The only main change besides `check` is `sender.focus()` after a new view.
- Residual: a site on a port equal to a random Works port is refused (same 34.6 caveat).

## D. Evidence
- Vitest: `open-link.test.ts` (15: default Works, new group vs existing group, System pref, not desktop, Ctrl/Cmd/middle, bad schemes, main refusals, IPC error), `sources-card.test.tsx` (click -> helper, no `target`), `browser-section.test.tsx` (default Works, saved, separate from agent mode). Full UI suite 2415 passed; `tsc` clean; eslint 0 errors on touched files.
- Desktop `npm test`: 172 pass, includes `check` (invalid, blocked, limit, untrusted window, creates nothing).
- Electron `test/fase-34-8-browser-link-target-interaksi.mjs` (`npm run test:fase-34-8-browser-link-target -w @works/desktop`): 32/32 in light + dark: click opens tab with the right URL, no `target=_blank`, composer visible, page not focused, no `window.works` in page, Ctrl+click -> system, `javascript:`/`file:` refused, Works-port and credentials refused, tab limit message, Settings default Works, System persists and creates no tab.
- Screenshots (`docs/design/screenshots/fase-34-8-browser-link-target/`, light + dark; DOM shots are 1280x800):
  - (a) Sources: [light](../design/screenshots/fase-34-8-browser-link-target/a-sources-light.png) · [dark](../design/screenshots/fase-34-8-browser-link-target/a-sources-dark.png)
  - (b) Tab after click (native capture of the window incl. `WebContentsView`, larger than 1280x800): [light](../design/screenshots/fase-34-8-browser-link-target/b-tab-browser-light.png) · [dark](../design/screenshots/fase-34-8-browser-link-target/b-tab-browser-dark.png)
  - (c) Settings: [light](../design/screenshots/fase-34-8-browser-link-target/c-settings-light.png) · [dark](../design/screenshots/fase-34-8-browser-link-target/c-settings-dark.png)
  - (d) Refused URL: [light](../design/screenshots/fase-34-8-browser-link-target/d-ditolak-light.png) · [dark](../design/screenshots/fase-34-8-browser-link-target/d-ditolak-dark.png); tab limit: [light](../design/screenshots/fase-34-8-browser-link-target/d-tab-penuh-light.png) · [dark](../design/screenshots/fase-34-8-browser-link-target/d-tab-penuh-dark.png)

## E. Not verified
- Mockup parity: the vault mockup was not checked for a "Links" card; the card layout reuses the Settings `Row` + `SegmentedControl` pattern. Owner to confirm the placement and label.
- Only 1280x800 was captured; 720x800 / 720x600 not re-run for the new card.
- Real `shell.openExternal` is not exercised in Electron (the test stubs `window.open`); that path is unchanged old behaviour.
- Focus is proven for the view page, not by typing into the composer after open.
