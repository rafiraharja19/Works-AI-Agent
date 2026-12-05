# Backend & SQLite Contract

One job: govern Python backend development, live SQLite isolation, deterministic tests, and doc synchronization in `services/agent/`.

## Inputs
- Reference (every run): `../../services/agent/docs/README.md`
- Reference (every run): `../../services/agent/docs/code-map.md`
- Reference (every run): `../../services/agent/test_docs_sync.py`
- Working (this run): `../status/` (active slice status & plan)

Do NOT load: `docs/contracts/ui-design.md`, `docs/design/works-design.md`, or `docs/history/`.

## Runtime & Live Database Isolation
1. **Project venv:** Always run Python via `services/agent/.venv/Scripts/python.exe` (system Python lacks `sqlite_vec` and `mcp`). Python LF line endings are enforced by `.gitattributes`, `.githooks/pre-commit`, and `test_repo_hygiene.py`.
2. **Isolate live DB (critical):** Every manual script, REPL, or dev server importing `main`, `store.db`, `curated_catalog.install`, or migrations MUST set `WORKS_DATA_DIR=<worktree>\.tmp-works-data` and `NO_PROXY=127.0.0.1,localhost` in the same command. (`run_offline_tests.py`, `unittest`, `pytest`, and `python -c` are guarded automatically by `store/db.py` `under_test_runner()`.)
3. **Never mutate real data:** Never write or migrate `%APPDATA%\Works\works.db`. Read live DB only via SQLite `mode=ro` or local GET API, and reproduce incidents only on an isolated copy.
4. **MSIX filesystem note:** Processes inside MSIX-packaged Claude Desktop redirect new files under `%APPDATA%\Works` to `AppData\Local\Packages\Claude_*\LocalCache\Roaming\Works\`, so raw file reads while Works is running can show stale state — verify live DB state through the local GET API.

## Testing & Doc Sync
1. **Staged backend test order:** Run changed test files first → `test_docs_sync`, `test_route_inventory`, `test_repo_hygiene` → `cd services/agent && .venv/Scripts/python.exe run_offline_tests.py` (0 failures; supports `--shard I/N` to mirror CI).
2. **Deterministic tests only:** New behavior tests must use real SQLite `:memory:` or fake providers, not thin mocks. Never mask async/race flakes with blind `sleep` or loose wall-clock thresholds; use `threading.Event` / deterministic conditions, and keep subprocess `cwd` outside `TemporaryDirectory` (prevents Windows `WinError 32`).
3. **Stale supervisor process (`[Errno 10048]`):** If a local supervisor test leaves `python -m supervisor.process` bound to a port, kill only processes from the active checkout's `.venv`; never touch `D:\actions-runner\...`.
4. **Doc sync in the same commit:** Update `services/agent/docs/code-map.md` (new modules), `api-endpoints.md` + `error-handling.md` + `test_route_inventory.py` (routes), `environment.md` (env vars; prefer DB/Settings), `database.md` (migrations), and `tools-and-permissions.md` (tools).

## Outputs
- Backend code, SQLite migrations (if approved), real-SQLite tests, and synced `services/agent/docs/` in the active branch.

## Check
From `services/agent` with `NO_PROXY=127.0.0.1,localhost`: `.venv/Scripts/python.exe run_offline_tests.py` exits `0` (includes `test_docs_sync`, `test_route_inventory`, `test_db_data_dir_guard`, `test_repo_hygiene`).
