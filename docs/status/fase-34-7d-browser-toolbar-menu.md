# Fase 34.7d — Browser tab address toolbar and ⋯ menu, Orca layout — status

Branch: `fase-34-7d-browser-toolbar-menu` (base `origin/main` @ `7b6d5e1c`). State: **implemented; PR open, waiting for owner approval via screenshots (do not merge).**
UI restyle only: no new data, network or process feature, no change in `apps/desktop/**` (no new IPC), `services/agent/**`, 34.6–34.8 isolation, workspace tab bar, new-tab page, Settings, import dialog, Grab/Draw.

Screenshots (light + dark, 1280x800 window): [`docs/design/screenshots/fase-34-7d-browser-toolbar-menu/`](../design/screenshots/fase-34-7d-browser-toolbar-menu/)
`a1` toolbar normal · `a2` loading (Stop) · `a3` no page (disabled) · `a4` address focus · `b` ⋯ menu open over a web page · `c1` Viewport size submenu · `c2` Appearance submenu · `d` disabled item hover · `e-before-34-7` before (34.7 menu, reused from the 34.7 evidence).

## A. What changed

- `components/browser-tab-pane.tsx` (toolbar part): ghost icon buttons 28 px (Back, Forward, Reload/Stop), address field 32 px, rounded, with leading Globe (no page), Lock (https) or warning (http); focus ring on the field (`focus-within:border-accent`); disabled **Grab page element** icon button (Phase 34.9, no handler); ⋯ button always visible (before: only with a page). Behavior unchanged: `normalizeAddress` validation, navigation, Stop while loading.
- `components/browser/browser-menu.tsx`: Orca order and separators, shortcut labels, new Zoom row (− 100% + reset icon), disabled items labeled with their origin phase, new `settings` action. `hasView=false` disables the items that need a page; History and Browser settings stay active.
- `Browser settings…` navigates to Settings > Browser & vault (`/settings?section=browser`) through the router, no IPC.
- Tests: `browser-menu.test.tsx` (order, separators, disabled items labeled and inert, handlers, shortcuts, zoom, no-page state), `browser-tab-pane.test.tsx` (normal, loading, no-page toolbar), Electron `apps/desktop/test/fase-34-7d-browser-toolbar-menu-interaksi.mjs`.

## B. Layer analysis: Orca → Works → decision

Orca source (stablyai/orca, `src/renderer/src/components/browser-pane/assemble-chrome/`): `address-bar/BrowserAddressBar.tsx`, `toolbar/browser-navigation-control-row.tsx`, `toolbar/browser-toolbar-menu-dropdown.tsx`, `toolbar/BrowserToolbarMenu.tsx`. Layout reference: owner screenshots 5.png and 6.png.

### (a) Tab strip and favicon (analysis only, not changed)

| Orca layer | Works counterpart | Decision |
|---|---|---|
| Browser tab with globe/favicon, title, close `×`, `+` in the shared tab strip | `WorkspaceTabBar` (Phase 33), browser tab kind with title from the view | Not used in this slice: strip is Phase 33 territory. Gap to track for a follow-up: Works shows a generic icon plus title, Orca shows the page favicon when loaded. Needs a favicon IPC event from the main process (new IPC), so it is a separate slice. |

### (b) Address toolbar

| Orca layer | Works counterpart | Decision |
|---|---|---|
| Back / Forward / Reload ghost buttons, `icon-xs` (24 px), 14 px icons, `gap-1 px-2 py-1` | `IconButton variant="plain"` | **Adapt**: 28 px (kit `ControlSize` 24/28/32; 28 keeps the Works minimum hit target for pointer use) with kit icon size; spacing `gap-1 px-2 py-1` kept. Disabled state via `disabled` (kit dims it). |
| Reload becomes Stop (X) while loading | same, `data-browser-loading` on Stop | **Copy** (behavior already existed). Load progress bar of Orca (`browser-load-progress`) not used: no equivalent in tokens, Stop button is the loading cue. |
| "Search or enter URL" pill with Globe, muted field background | form with `bg-background`, hairline border, `rounded-lg`, Globe/Lock/warning icon | **Adapt**: layout and Globe copied. Placeholder stays **"Enter a web address"** because Works has no search from the address field; "Search or enter URL" would promise a feature that does not exist. Lock/warning replace Globe when a page is loaded (security cue Orca shows elsewhere). Focus: accent border (token), no raw ring. |
| Host emphasised / rest muted when unfocused; suggestion popover; inline completion; edit-session hooks (≈20 hook files) | plain input, select-all on focus | **Not used**: not a restyle, new behavior (suggestions need history IPC in the toolbar, outside the 34.7d scope). |
| Annotate/Grab tool button between field and ⋯ | disabled `IconButton` MousePointer2, label "Grab page element (Phase 34.9)" | **Adapt**: shown, disabled, no handler; 34.9 will wire it. Tool-fold hook (collapses tools in narrow widths) not used: only one tool. |
| ⋯ trigger `icon-xs`, muted field icon, always present | `IconButton` 28 px, `aria-label` "Page tools", `data-browser-menu` | **Adapt**: now always present (before: hidden without a page). Focus ring comes from the kit. |

### (c) ⋯ menu

| Orca item (order) | Works | Decision |
|---|---|---|
| Import browser data… | disabled, "ADR 34.13" | Not active: waits for ADR 34.13 and 34.10. No import code. |
| Profile › (value "Default") | disabled submenu, "Phase 34.13" | Not active. |
| separator | separator | copy |
| Grab page element (Ctrl+C in screenshot) | disabled, "Phase 34.9" | Not active; shortcut label omitted until 34.9 (Works plan is Ctrl+Shift+C, owner instruction). |
| Draw on screenshot | disabled, "Phase 34.9" | Not active. |
| separator | separator | copy |
| Find on page, Ctrl+F | active (34.7), Ctrl+F | copy, aligned with Works shortcut label slot |
| Zoom − 100% + reset | active, − / % / + / reset icon (reset disabled at 100%) | **Adapt**: Works kept zoom active (Orca screenshot shows disabled). Keeps menu open on zoom (as in 34.7). |
| Fit to Width | disabled, "Later" | Not active: needs page content width (script in the view or new IPC); not cheap and safe within the 34.6 isolation. |
| Viewport Size › | active submenu radio (Responsive/Desktop/Tablet/Mobile) | copy order, Works presets and behavior from 34.7. |
| Appearance › | active submenu radio (Follow theme/Light/Dark) | Works kept it active (Orca screenshot disabled). |
| separator | separator | copy |
| Hard Reload (Ctrl+Shift+R) | active | copy, label sentence case |
| Open browser devtools | active, F12 | copy; devtools still only via F12/IPC, view has no way to trigger it. |
| Open in default browser | active | Works kept it active (Orca screenshot disabled). |
| separator | separator | copy |
| Extensions › | disabled submenu, "Not supported" | Not supported (ADR). |
| separator | separator | copy |
| History (Ctrl+H) | active | copy |
| Browser Settings… | active, navigates to Settings > Browser & vault | **Adapt**: internal route, no IPC. |

Labels are sentence case (`Hard reload`, `Fit to width`, `Viewport size`, `Browser settings…`) because Works text rule X-02 enforces sentence case; Orca uses Title Case for some.
Disabled items: Radix `disabled` plus explicit `aria-disabled="true"`, label stays visible, right-aligned phase caption, no handler (Electron check: clicking them changes nothing). Icons and the zoom buttons' glyphs are `aria-hidden`; menu content has `aria-label="Page tools"`; focus order and roving focus come from the Radix menu.

## C. License

Orca is MIT (Copyright (c) 2026 Lovecast Inc.). MIT requires keeping the copyright and permission notice in copies of **substantial portions**. What was taken is layout, order, icon choice and naming, re-implemented with Works kit components and tokens; no Orca source file was copied. Attribution is kept anyway as header comments in `browser-menu.tsx` and in the toolbar block of `browser-tab-pane.tsx`. If a later slice copies code (e.g. address-bar hooks), add the MIT notice to a third-party notices file at that time. No new assets or logos.

## D. Deliberately not used

Address suggestions/inline completion/chips, load progress bar, tool-fold hook, Orca i18n, Orca keybinding store, Orca profile/cookie-import dialogs, favicon in tab, ⋯ shortcut for Grab. Fit to Width stays disabled. Placeholder text kept honest (no search).

## E. Evidence

- `npx vitest run src/components/browser src/components/browser-tab-pane.test.tsx` (apps/ui): menu + toolbar tests pass; see section F for full-suite numbers.
- Electron `test/fase-34-7d-browser-toolbar-menu-interaksi.mjs` (`npm run test:fase-34-7d-browser-toolbar-menu -w @works/desktop`): **58/58 in light + dark, 2 consecutive runs** (menu opens above the web view and the view is hidden while it is open; Orca order and separators; 6 disabled items labeled and inert on click; shortcuts shown; Zoom +, reset, Viewport Mobile (innerWidth 390), Hard reload (subresource refetched), History panel, DevTools via menu, Ctrl+F, Browser settings route `#/settings?section=browser`; Stop while loading; ⋯ opens via keyboard; sizes 28/32 px; no runtime errors, no orphan renderers). Isolated `WORKS_DATA_DIR`, `NO_PROXY`.

## F. Checks

See the PR description for the final command results (typecheck, lint, Vitest, desktop tests, hygiene).

## G. Not verified

- Packaged build, macOS/Linux.
- Narrow window widths (720) were not re-measured for this slice beyond the 1280x800 run; the toolbar uses the same flex layout as before.
- "Open in default browser" menu item was not clicked in Electron (it would launch the system browser); the IPC itself was verified in 34.7 and the handler mapping is covered by the Vitest test.
- Orca screenshots were used as layout reference only; pixel-level match was judged by eye.
- Tab strip favicon gap (B.a) is analysis only.
