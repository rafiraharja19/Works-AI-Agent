# UI & Desktop Design Contract

One job: govern all UI, styling, mockup, screenshot, and Electron verification decisions for `apps/ui/` and `apps/desktop/`.

## Inputs
- Reference (every run): `../design/works-design.md`
- Reference (every run): `../../apps/ui/eslint.config.js`
- Reference (every run): `../../apps/ui/src/styles.css`
- Working (this run): `../status/` (active slice status & plan)

Do NOT load: `docs/contracts/backend-db.md`, `services/agent/docs/`, or `docs/history/`.

## Design & Visual Judgment Calls
1. **HIG & design truth:** [docs/design/works-design.md](../design/works-design.md) is the sole UI design truth (wins over older plans). Record new UI decisions in Lampiran A §11 instead of creating new plans.
2. **Mockup parity:** HTML mockups are visual & behavioral truth unless overridden by the owner or `works-design.md`. The latest mockups live in the owner's Obsidian vault; read them from the paths in [mockup-acuan.md](../design/mockup-acuan.md) (the vault wins over old `docs/design/mockup-*.html` copies; source hierarchy is defined there). Features not drawn in any mockup require an insert mockup approved by the owner before implementation.
3. **Owner visual gates:** Ask the owner for every visual choice via multiple-choice with the recommended option first (`(Recommended)`). For numbered feedback + images, number `N` always maps strictly to attached photo `N` by order; verify if counts mismatch.
4. **Enforced by linter (do not duplicate in prose):** Token-only classes, forbidden raw colors/palette/sizes/radii/`transition-all`/`z-*`/focus-rings, raw `<button>`/`<select>`/`<pre>`, `window.alert/confirm/prompt`, `i18n`, and direct `sonner` imports are enforced mechanically by `apps/ui/eslint.config.js` and `apps/ui/src/design-tokens.test.ts`.
5. **Non-linted UX rules:** Single accent `systemBlue` with >= 4.5:1 contrast (§2 / A2.2); at most one primary button per view; English sentence-case UI copy; destructive confirms use a question title, verb action button, and default `Cancel`; Windows shortcuts (`Ctrl+N`, `Ctrl+,`, `Ctrl+1..4`, `Ctrl+\`); both light and dark themes mandatory.

## Verification & Electron Testing
1. **Staged light tests (prevent `VIDEO_TDR_FAILURE`):** Run `npm run typecheck -w @works/ui` and `npm run lint -w @works/ui`, then changed Vitest files, then per-folder Vitest with `--maxWorkers=2`. Leave full `npm run test:all` to CI.
2. **Real Electron interaction (mandatory per UI sub-phase):** Kill stale Electron processes before rebuilding `apps/ui/dist`. Run 1 scenario/window at a time (max 3 concurrent Electron sessions across all workers) against isolated `WORKS_DATA_DIR` + `NO_PROXY=127.0.0.1,localhost`. Use deterministic waits (`waitFor`, stable `panelBox()`, `freePort()`) — never blind `sleep` or hardcoded ports.
3. **Coverage & evidence:** Exercise real interactions (click, keyboard, submit, error/retry) in light + dark themes (verify `data-theme` and actual background color change) across `1280x800`, `720x800`, `720x600` (0 horizontal scroll). Sync IPC changes across `apps/desktop/src/main.mjs`, `preload.cjs`, `apps/ui/src/lib/api.ts`, and `apps/desktop/test/units.test.mjs`.
4. **Screenshots:** Capture light + dark PNGs via Playwright/Electron script directly to `docs/design/screenshots/<slug>/` (never via browser screenshot tool; agent inspects at most 2 images at `scale: 0.5`). Send screenshots to the owner and wait for approval before merge.

## Outputs
- UI/Desktop code + unit/interaction tests + light/dark screenshots committed in the active branch.
- Completed [works-design.md](../design/works-design.md) §13 checklist and side-by-side mockup summary in the PR description.

## Check
`npm run typecheck -w @works/ui` + `npm run lint -w @works/ui` + affected Vitest (`--maxWorkers=2`) + real Electron interaction script + owner screenshot approval.
