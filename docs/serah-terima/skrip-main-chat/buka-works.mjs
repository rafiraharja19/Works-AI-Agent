// Buka Works (Electron) dengan data seed SEMENTARA untuk screenshot manual pemilik. DB nyata tidak disentuh.
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createRequire } from "node:module";

const wt = "D:/VSCode/Works-AI-Agent/.claude/worktrees/fase-14b-r1-ruang-bawah-6b7f21";
const desktopDir = join(wt, "apps", "desktop");
const python = "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe";
const dataDir = mkdtempSync(join(tmpdir(), "works-r1-manual-"));
execFileSync(python, ["-I", join(wt, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "inherit" });
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, WORKS_UI_DIR: join(wt, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = createRequire(join(desktopDir, "package.json"))("electron");
console.log("data sementara:", dataDir);
const child = spawn(electron, [desktopDir], { env, stdio: "inherit" });
child.on("exit", (code) => console.log("Works ditutup, kode", code));
