# Fase 34.7 — New-tab page, Suggested web, ⋯ menu for the browser tab (D3, E-5) — status

Branch: `fase-34-7-browser-new-tab` (base `origin/main` @ `0561faef`). State: **implemented; PR open, waiting for owner approval via screenshots (do not merge).**
Out of scope: SourcesCard / `browser_control.py` (34.8), Grab/Draw (34.9), bookmark import (34.10), Drive picker (34.12), cookie import (34.13/34.14). No change in `services/agent/**`.

## A. What was built

- **New-tab page** (`apps/ui/src/components/browser/new-tab-page.tsx`): DOM only, no `WebContentsView` until a URL is opened. Sections: "This workspace" (work folder, terminal and side-chat counts), "Suggested web" (history + links mentioned in the chat + open browser tabs, with a status dot; click opens via `browser:open`), "Clear browsing data" (history / cookies and site data / cache, "Clear" button, short confirmation, no extra dialog), "Import browser data" (disabled button, "Soon (Phase 34.10)", no import code), and a helper line that the browser tab runs separately from Works data. The title is "Suggested web" (not "Suggested Web") because the text-sweep rule X-02 enforces sentence case.
- **History** (`apps/desktop/src/browser-history.mjs`): `<userData>/browser/history.json`, max 500 entries, only http/https without credentials, **query and fragment are dropped**, titles truncated, atomic write (temp file + rename, mode 0600), corrupt or missing file means empty. IPC `browser:history` (list / remove / clear) is trusted-main-frame only and bounded. History is never written to logs (logs keep tab id and host only), the DB or agent context.
- **History panel** (Ctrl+H or menu): per-day list, search, click opens, delete one or all.
- **⋯ menu** (`browser/browser-menu.tsx`, only for tabs with a view): Find (Ctrl+F), Zoom 25%–500% with reset, Viewport (Responsive/Desktop/Tablet/Mobile via device emulation, native bounds unchanged), Appearance (system/light/dark), Hard reload (Ctrl+Shift+R), Open DevTools (F12), Open in default browser, History; disabled "ADR 34.13" items: Import cookies, Profile, Extensions, Browser settings.
- **Main IPC** (`browser-tab.mjs`, `main.mjs`, `preload.cjs`, `api.ts`): `find, stopFind, zoom, viewport, appearance, hardReload, devtools, openExternal, history, clearData`, plus `browser:find` result events. All run `trusted(event)` and per-`webContents` ownership (`history` and `clearData` are trusted-only, not tab-bound).
- **Clear** touches only the injected `persist:works-browser` session (`clearStorageData`, `clearCache`) and the history file. It never touches the Works session or Works localStorage.
- **Overlays**: menu, dialog and find bar work with the 34.6 hide-native-view mechanism (the menu hides the view; verified in Electron).
- **Zoom**: Chromium keeps zoom per origin; the factor is re-applied from tab state on every `did-navigate`, so a previous session's zoom no longer leaks into a new tab (found by the Electron script).

## B. Decisions to review

1. **`webContents.debugger` for Appearance.** Emulating `prefers-color-scheme` needs CDP `Emulation.setEmulatedMedia`. The emulation is lost when the debugger detaches, so the debugger stays attached while the mode is not "system". Only one fixed command is ever sent and the mode comes from a closed list (`APPEARANCES`); nothing from the page or the renderer is forwarded. This **deviates from "detach immediately"**. The debugger is detached on "system" and on tab destroy.
2. **DevTools.** 34.6 had `devTools: false`; it is now `true` for the web view only. DevTools opens only through trusted IPC `browser:devtools` or a real F12 `before-input-event` on the view (`isDevToolsShortcut`); Ctrl+Shift+I/J/C are swallowed. Mode `detach`. Never for the Works renderer. A page-synthesised `KeyboardEvent` does not open it (Electron script). The DevTools target has no `window.works`.
3. **History drops query and fragment** so tokens and session IDs in URLs are never stored.
4. **Non-URL text is never sent to a search engine** (unchanged from 34.6).

## C. Threat and mitigation table

| Threat | Mitigation |
|---|---|
| History is sensitive data | Local file only, mode 0600, max 500, no query/fragment, never in logs/DB/agent context, Clear empties it, IPC trusted-only. |
| DevTools on an untrusted view | User action only (trusted IPC or real F12), detached window, web view only, no `window.works` there, page cannot trigger it, test-proven. |
| `debugger` | One fixed command, closed-list input, detached when mode is system or tab closes; see B1. |
| Clear touching wrong data | Operates only on the injected partition session and the history file; unit test with a fake Works session; Electron test shows Works localStorage intact. |
| Token in URL query | Query and fragment stripped before storage; logs keep host only. |
| XSS via title/URL into the Works DOM | History titles/URLs are rendered as React text (no `dangerouslySetInnerHTML`); only http/https stored; opening goes through `browser:open` scheme validation in main. |
| Open in default browser | URL taken from the view in main, revalidated http/https, no URL from the renderer. |

## D. Test evidence

- `npm test -w @works/desktop`: 171 pass, 0 fail (28 tests in `browser-tab.test.mjs`, including history, new IPC, trust, shortcuts).
- `apps/ui`: `npx tsc --noEmit` clean; `eslint .` 0 errors; `vitest run --maxWorkers=2`: 300 files pass (new: `suggest.test.ts`, `new-tab-page.test.tsx`; `controls-gate` allow-list updated for the Clear form checkboxes).
- Electron: `npm run test:fase-34-7-browser-new-tab -w @works/desktop` — **54/54** (light + dark): new-tab sections, disabled import, real address input visit, history file without query/fragment and surviving a Works reload, menu hides the native view, zoom, Mobile viewport `innerWidth === 390`, Dark appearance, Ctrl+F find count, hard reload vs normal reload, F12 / IPC DevTools only, synthetic F12 from page ignored, DevTools has no `window.works`, Clear removes cookie and history but keeps Works localStorage, Ctrl+H history panel, 0 orphan renderers, no runtime errors.
- Screenshots (light + dark, 1280x800): `docs/design/screenshots/fase-34-7-browser-new-tab/` — `a-new-tab`, `b-menu`, `c-find`, `d-history`, `e-clear`, `f-zoom-viewport`.

## E. Not verified

- `shell.openExternal` is unit-tested only (not exercised in Electron).
- Suggested web "mentioned in chat" source is covered by unit tests, not by an Electron scenario.
- Windows only; no packaged-build run.
- The vault mockup only draws a minimal Suggested Web card; layout follows the spec text.

## F. Self-audit of the diff

- No change in `services/agent/**`, no change in 34.6 isolation (sandbox, no preload, Works port blocking, permissions denied, scheme validation, `assertTrusted`, per-tab ownership); `devTools` is the single relaxation, see B2.
- No hex colors, no raw `<button>`, no `alert/confirm`; design tokens and Phase-29 primitives only.
- No search engine added; no import code behind disabled items.
