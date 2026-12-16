# Fase 34.7c — New tab page restyled after Orca — status

Branch `fase-34-7c-new-tab-orca`. UI only: no IPC, no network, no new process. PR must **not** be merged without owner approval via screenshots.

## A. Summary

- `new-tab-page.tsx`: flat Orca-style sections (no card boxes), `This workspace · <folder name>` header, Suggested grid, Clear browsing data, disabled Import button. Container query (`@container`) drives the grid.
- `local-apps-section.tsx`: local apps restyled as 48 px icon tiles, title with green status dot, `host:port · process name`, Stop button unchanged (native confirm stays in main). "N running in other workspaces" fold unchanged in behavior.
- New `suggested-tile.tsx`: site tile with initial icon, status badge only on real signals, hover/focus `×` that removes one history entry.
- `lib/browser/suggest.ts`: `SuggestedSite.historyId` (the one small util change) so `×` can call the existing 34.7 history `remove` action. No new data path.
- Electron script `apps/desktop/test/fase-34-7c-new-tab-orca-interaksi.mjs` (`npm run test:fase-34-7c-new-tab-orca -w @works/desktop`).

## B. Layer analysis: Orca → Works → decision

Orca source (stablyai/orca, `src/renderer/src/components/browser-pane/new-tab/`): `BrowserNewTabPage.tsx`, `browser-new-tab-tile.tsx`, `browser-new-tab-server-row.tsx`, `browser-new-tab-workspace-card.tsx`. Layout reference: owner screenshots 5.png and 6.png. Same method and licence stance as 34.7d.

| Layer | Orca | Works counterpart | Decision |
|---|---|---|---|
| (a) Page layout and width | Scroller `absolute inset-0` with `@container`, sections stacked, wide empty space below | `NewTabPage` root with `@container`, `max-w-3xl` column, `pb-16` | **Adapt**: same stacked sections and container query; no absolute overlay (Works renders this page in normal flow). Cards around sections removed (Orca is flat). |
| (b) This workspace header | Label "This workspace" plus workspace name, then workspace card (linked items, ports) | Label plus last folder segment of the conversation work folder ("No working folder" otherwise); line with terminal and side chat counts from the workspace layout; full path kept in an `sr-only` span | **Adapt**: linked issues/PRs/worktree card do not exist in Works → not used. Counts kept (already in Works). |
| (c) Local apps | `BrowserNewTabServerRow`: favicon, label, port, open action; routing via workspace ports store | `LocalAppsList` (34.7b): 48 px tile (favicon from 34.7b data, else Globe), title as plain text, green dot, `host:port · process`, Stop button | **Adapt**: visuals copied; data stays from 34.7b IPC. Works shows the process name instead of a cwd because 34.7b does not expose cwd (adding it would need IPC). Stop keeps native confirm in main. |
| (d) "N running in other workspaces" | Collapsible row with chevron | Same fold (34.7b): chevron button `aria-expanded`, names and ports only after expanding | **Keep** (already matched Orca). |
| (e) Suggested | `rankBrowserTopSites` over history, 2 columns, `@md` 4 columns, favicon tile, hover `×` via `group/tile`, tooltip | `buildSuggestions` (open tabs, history, chat links), `grid-cols-2 @md:grid-cols-4`, `SuggestedTile`, `×` appears on hover **and** keyboard focus | **Adapt**: ranking stays Works' (34.7). Favicon replaced by host initial (see 3.3). Tooltip not used: the tile label is already visible, `×` has an `aria-label`. |
| (e1) Status badge | Dot / check on icon corner | Check for "open in another tab", accent dot for "mentioned in this chat", **none** for plain history | **Adapt**: only real 34.7 signals. No invented status. |
| (e2) Remove one entry | `×` removes history row | `×` → `browser.history({ action: "remove", id })`, then refetch; shown only when the site has a history entry; label `Remove <title> from history` (no URL) | **Adapt** using the existing 34.7 API. |
| (f) Clear data / Import | Import hint button row | "Clear browsing data" section (checkboxes + Clear) and disabled "Import browser data" button with "Soon (Phase 34.10)" | **Keep content**, restyled flat. Import stays disabled (dialog belongs to the ADR import slice). |
| (g) Empty / loading / error | Page hidden when nothing to show | Suggested: empty text "Pages you visit and links from this chat appear here."; history error shows an alert "Could not load your browsing history."; local apps hidden when disabled, unsupported or loading; empty state "No local apps running from this workspace." | **Adapt**: Works keeps visible text so the page is never blank. |
| (h) Responsive | Container queries | `@container`; grid 2 columns below 448 px of container, 4 above; checked at 1280 and 720 px window: 0 horizontal scroll | **Copy** idea. |
| (i) Keyboard / a11y | Tile is a button, `×` button | Tiles are `UnstyledButton`s, `×` is a sibling `Button` (not nested), reachable by Tab, visible on focus; ARIA labels without URLs; badges `aria-hidden` (status is in the tile label) | **Adapt**. |

## C. Licence / attribution

Orca is MIT (Copyright (c) 2026 Lovecast Inc.). As in 34.7d, layout, structure and naming were re-implemented with Works kit components and tokens; no Orca source file copied. Attribution comments are kept in `new-tab-page.tsx` and `suggested-tile.tsx`. No new assets or logos.

## D. Threats and mitigations

| Threat | Mitigation | Evidence |
|---|---|---|
| Hostile local app title (markup) | Rendered as React text; no `dangerouslySetInnerHTML` | Vitest + Electron (title `<script>alert(1)</script>` shown as text) |
| Hostile history title | Same | Vitest |
| URL with query/fragment leaks in DOM labels | Labels use title/host only; `×` label has no URL | Vitest + Electron (`?token=secret#frag` seed) |
| Stop without confirmation | Unchanged: native confirm in main | 34.7b tests, Electron run with auto-confirm |
| Outbound favicon requests | None: initials only | no network code added |
| Personal data in screenshots | Test history on `.test` hosts, isolated `WORKS_DATA_DIR`; the real "other workspaces" process list is masked by the script before each screenshot (only the test server remains and the count is set to 1) | screenshots |

## E. Deliberately not used

Linked issues/PRs card, per-workspace port store, Orca tooltips, Orca i18n and store hooks, import hint row/dialog, top-site ranking function, real favicons.

Suggestion (not built): real site icons need a favicon store written by main when a page loads (new IPC and file). Separate slice.

## F. Evidence

- Vitest: `src/components/browser` + `src/lib/browser` pass (42 tests), including new tests for Suggested tile (no badge for history, `×` removes exactly one entry, label without URL), hostile titles as text, and empty state.
- Typecheck and eslint (`apps/ui`) clean for changed files.
- Electron `npm run test:fase-34-7c-new-tab-orca -w @works/desktop`: **43/43 in light + dark, 2 consecutive runs**: header, counts, tile with `host:port`, hostile title as text, grid 4 columns at 1280, no badge for history, fold open/close, `×` visible on hover, `×` removes exactly one entry (6 → 5), click opens URL in the browser tab, Clear and disabled Import present, 0 horizontal scroll at 1280 and 720, empty state.
- Screenshots (light + dark): [`docs/design/screenshots/fase-34-7c-new-tab-orca/`](../design/screenshots/fase-34-7c-new-tab-orca/): `a-new-tab-*` (full page), `b-other-workspaces-*` (fold open), `c-hover-remove-*` (hover with `×`), `d-empty-*` (empty state), `e-clear-import-*`, `g-720-*` (720 px), `f-before-34-7c-*` (before; reused from 34.7b, `a-this-workspace-*`, so it shows the previous page without Suggested).

## G. Not verified

- Pixel-level parity with Orca was judged by eye against 5.png/6.png.
- Yellow dot of Orca's badge is not reproduced (no matching signal in Works).
- Orca's workspace name header uses the Orca workspace name; Works shows the work folder name, which can be absent.
- Results: typecheck clean; eslint 0 errors; full Vitest 2437 tests green after switching the loading text to `Spinner` (rule 14.5-c); `@works/desktop test` 190/190; `test_repo_hygiene` + `test_docs_sync` 13/13; icm links 0 broken; Electron 43/43 on 2 consecutive runs (light + dark, 1280 and 720 px).
- Privacy: the "other workspaces" list shows this machine's real processes, so the script masks it (keeps only the test server B, count set to 1) before screenshots. The `f-before-34-7c-*` images are the 34.7b "this workspace" shots copied unchanged.
