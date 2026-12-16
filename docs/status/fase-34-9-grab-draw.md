# Fase 34.9 — Grab page element and Draw on screenshot (E-4, E-5, E-7, D3, D4/O-6) — status

Branch: `porbeagle` (base `main` @ `50c7ca9f`). State: **implemented; PR open, waiting for security review and owner approval via screenshots (do not merge).**
Out of scope: 34.9b–e, 34.10, 34.11, history Undo. Draw is a reusable component (`side-chat-draw.tsx`) so 34.9e can reuse it, but 34.9e is not built here.

## A. What was built

- **Grab page element.** Button in the address bar, item in the ⋯ menu, and Ctrl+Shift+C. The main process runs a script in an isolated world (id 1001) of the web view. A closed shadow-root overlay outlines the element under the pointer with a label `selector · size`. A real click (or Esc to cancel) resolves the Grab. Result: URL, selector, size, sanitised HTML snippet (max 20,000 chars, `truncated` flag) and an element screenshot.
- **Draw on screenshot.** ⋯ menu item captures the visible page (`capturePage`, max width 1920, max 4 MB PNG) and opens a dialog with Pen, Arrow, Box, Text, Undo and `Send to chat`.
- **Routing.** The attachment goes to the composer of the most recently active side chat in the same workspace. It is never sent to the model until the user presses Send. With no side chat open, Grab and Draw are disabled with the hint "Open a side chat first".
- **Untrusted content.** The UI wraps text in `<untrusted_web_content source="URL">…</untrusted_web_content>` with any closing tag inside the page text escaped, and attaches the PNG. The chat form sends a `web_origin` field only on the attachment path. The backend taints that turn (`untrusted.web_attachment_taint`, source `web:attachment`), reusing the 22.1-a taint mechanism.
- **IPC** (`browser:grabStart`, `browser:grabCancel`, `browser:capture`, event `browser:grab`) synced across `main.mjs`, `preload.cjs`, `api.ts` and `browser-tab.mjs`.
- **State.** `BrowserTabPane` remounts when the active workspace group changes, so Grab/Draw state lives in a module store (`getPageTools` / `setPageTools`).
- **Shortcut change.** Ctrl+Shift+C is now an app shortcut forwarded to the Works window. DevTools from the web view is still F12, Ctrl+Shift+I and Ctrl+Shift+J.
- Grab script design follows `stablyai/orca` (MIT), attribution in `browser-grab.mjs` as in 34.7c.

## B. Threat and mitigation table

| Threat | Mitigation |
|---|---|
| Page script reads or tampers with the Grab overlay | Script runs in isolated world 1001; overlay lives in a closed shadow root. |
| Page triggers Grab or fakes a click | Only `isTrusted` events count. A page-dispatched synthetic click is ignored (Electron script). Grab starts only through trusted IPC `browser:grabStart`, which checks `trusted(event)` and tab ownership. |
| Page calls IPC or reads the result | The web view has no preload and no `window.works`. Results go to the Works window only via `browser:grab`. |
| Secrets in the HTML snippet | `value` attributes removed, textarea content cleared, `script`, `input[type=hidden]` and password inputs removed. Verified in Electron: password, text input and textarea values never appear in the sent text. |
| Huge payload | HTML capped at 20,000 chars (`MAX_GRAB_HTML`), PNG capped at 1920 px width and 4 MB; Draw text length capped. |
| Injection into another session | Script injected only into the `persist:works-browser` web view of the tab; Works renderer never receives page HTML as markup (it is text in an attachment). |
| New network requests | None added. Everything is local: DOM read, `capturePage`, local IPC. |
| Prompt injection through the grabbed page | Text wrapped in `untrusted_web_content` (closing tags escaped) plus backend taint of the turn through `web_origin`; tainted turns follow the 22.1-a rules (no sensitive tool without approval). The marker is set by the attachment path, not by typed text. |
| `web_origin` marker lost (for example a draft restored after a reload) | The backend also scans the text attachments of the turn for the `untrusted_web_content` tag with the same regex, in the one pass that copies each upload to its temp file (`untrusted.copy_scanning_web_tag`). A tagged attachment taints the turn with `web:attachment` even without `web_origin`. The scan only adds taint and never removes it. Binary files (NUL byte in the first chunk) are not scanned. Limits: UTF-16 text is not detected, and a user who strips the tag by hand gets no taint. |
| Taint leak to unrelated messages | Taint applies only to the turn that carries the attachment. Other user messages are not tainted (owner decision). A user who pastes web text by hand gets no taint; this is a known limit. |
| Auto-send to chat | The attachment only lands in the composer. The user must press Send. |

## C. Residual risks

- Text in `contenteditable` regions and any other visible page text stays in the HTML snippet; only form input values are stripped.
- Element screenshot is skipped under viewport emulation (Responsive/Tablet/Mobile), so the Grab attachment then has text only.
- Zoom other than 100% can shift the outline by a small amount; the selector and size remain correct.
- Ctrl+Shift+C no longer opens inspect-element from the web view (it starts Grab). Use F12.
- Taint is a marker on the form field; a modified client could omit it, but the client is the Works UI itself (single user, local).

## D. Verification

- UI: `tsc` clean, eslint clean on changed files, Vitest 244 pass (components/browser, browser-tab-pane, side-chat-draw, side-chat, lib/browser, lib/side-chat, lib/chat-sse, design tokens).
- Desktop: `npm test` in `apps/desktop` 0 failures. New unit tests in `browser-tab.test.mjs`.
- Electron script `npm run test:fase-34-9-grab-draw -w @works/desktop`: 49/49 in light and dark, three consecutive runs.
- Backend: `test_web_attachment_taint.py` (11 tests, including tagged attachment without `web_origin`, plain attachment, binary, tag split across chunks) plus offline suite.
- Screenshots: `docs/design/screenshots/fase-34-9-grab-draw/` (light and dark): `a-grab-sorot`, `b-grab-lampiran-chat`, `c-draw-pen`, `c-draw-arrow`, `c-draw-box`, `c-draw-text`, `d-draw-hasil-chat`. The Grab highlight shots capture the web view only, because the native view is not part of the main-page capture.

## E. Not verified

- Vault mockup `mockup-works-unified.html` was not matched side by side (no Grab/Draw frame found in this run; design follows Orca patterns).
- 720x800 and 720x600 widths not run in the new script.
