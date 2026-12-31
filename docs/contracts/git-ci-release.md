# Git, Persistence, CI & Release Contract

One job: govern worktree discipline, crash-proof state persistence, commit/PR/merge rules, CI verification, and R2 releases.

## Inputs
- Reference (every run): `../PLAN.md`
- Reference (every run): `../status/README.md`
- Reference (every run): `../../.github/workflows/ci.yml`
- Working (this run): `../status/` (active slice status)

Do NOT load: `docs/history/`, `docs/contracts/ui-design.md`, or `docs/contracts/backend-db.md` unless editing those layers.

## Crash-Proof Work & Git Discipline
1. **Worktree isolation:** One session / sub-phase = one isolated worktree (`D:\Works-AI-Agent\<slug>`), branch `fase-N-M-slug` or `fix-<slug>`. Main checkout (`D:\VSCode\Works-AI-Agent`) is read-only except `git pull --ff-only` and `graphify update .`.
2. **Persist on disk:** Copy approved plans to `docs/design/rencana-<slug>.md` on the branch's first commit. Write progress, findings, audit reports, and reference images to `docs/status/<slug>.md` or `docs/design/*.md`, commit & push before waiting or when quota is low, and re-read after compaction or session handoff. Never treat scratchpads, Temp, transcripts, or `~/.claude/plans` as durable storage. If status docs conflict with git, trust git and fix the status doc.
3. **Commit & staging:** One slice = one commit. Stage explicit paths only — never `git add -A`. Commit with `git -c user.name="RAFI RAHARJA" commit` (enforced with Python LF & cross-project guards in `.githooks/pre-commit`; direct push to `main` blocked in `.githooks/pre-push`). Never force-push or delete tags.
4. **Scope & stop triggers:** Implement only the slice (`Tidak termasuk` binds; log out-of-scope findings in the PR). Stop and escalate on `docs/PLAN.md` §0.5 triggers (identity, feature removal, security loosening, DB migration, new IPC/visual contract, scope drift > ±30%, or 2 failed local gate attempts).
5. **RTK shell rule:** Prefix `gh pr ...` and `git fetch` with `rtk` (including inside `$(...)`). Never prefix `grep`, `rg`, `find`, or `ls -R`; use `rtk bypass` for large diffs/audits. Use Git Bash `D:\Git\bin\bash.exe` (never WSL `bash`) for `.sh` scripts.

## PR, CI, Merge & Post-Merge
1. **PR & CI:** Every worker stops at PR. `ci-ok` (see `.github/workflows/ci.yml`) is the sole CI pass signal (`skipped` via path-filter is a pass).
2. **Merge gate:** Merge **only** with explicit owner approval per PR when `OPEN` + `CLEAN` + `ci-ok` green (`gh pr merge --squash`, one PR = one commit on `main`). Docs-only PRs without CI still wait for owner OK.
3. **Post-merge sync:** Immediately after any PR merges to `main`, run `git -C D:/VSCode/Works-AI-Agent pull --ff-only` so main checkout and `graphify-out/` update (fallback: `graphify update .`; never run `/graphify`).
4. **Safe worktree cleanup (4 hard conditions, never `--force`):** Remove an old worktree only when (a) PR is merged or 0 commits ahead of `main`, (b) working tree is clean, (c) 0 unpushed commits, and (d) 0 active sessions. Leave uncertain/open worktrees and report to the owner.

## Worktree Release Build & Standing R2 Permission
1. **Worktree release build:** Junction `services/agent/.venv` and `node_modules` from main checkout before building; run each build step without piping away exit codes; verify `apps/desktop/build/python` exists and dist logs contain no `file source doesn't exist`. Smoke test using `WORKS_APP_EXE=<worktree>\apps\desktop\dist-installer\win-unpacked\Works.exe` with `test:packaged` and `test:update-feed` (never `test:installed`). `npm run dist` fails (`apps/desktop/scripts/check-packed-agent.mjs`) when `resources/agent` holds a link or anything not git-tracked: remove the leftover from `services/agent` and unlink junctions, never delete through them.
2. **Standing R2 publish permission:** After a release PR is merged and tagged, agents may publish directly to R2 without re-asking: run `node scripts/publish-update.mjs --bucket works-updates --url https://updates.test48957390457093.sbs/` from `apps/desktop`, then verify public `latest.yml` matches the local build. (Exit code `9` + `UV_HANDLE_CLOSING` after `OK` is benign Node teardown; retry on transient Cloudflare HTTP `502`.)

## Outputs
- Clean branch commits, updated `docs/status/<slug>.md`, PR, and synced main checkout post-merge.

## Check
`git status --short` clean + `ci-ok` green on PR + owner merge approval + `git -C D:/VSCode/Works-AI-Agent pull --ff-only` post-merge.
