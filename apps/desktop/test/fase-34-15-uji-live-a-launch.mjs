/**
 * Uji live Fase 34.15 kategori A (side chat): peluncur Electron dev terisolasi dengan kunci Gemini pemilik (read-only, tidak pernah dicetak).
 *   node fase-34-15-uji-live-a-launch.mjs <folder-uji>   (berhenti bila berkas <folder-uji>/stop muncul)
 * Menulis <folder-uji>/state.json {debugPort, dataDir, pid}. Memakai slot Electron (maks 2 uji serentak) lewat mkdir atomik.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const base = process.argv[2];
const python = join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe");
const ownerDb = join(process.env.APPDATA ?? "", "Works", "works.db");
const slotsRoot = "C:/Users/user/AppData/Local/Temp/orch/electron-slots";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

mkdirSync(slotsRoot, { recursive: true });
let slot = null;
while (!slot) {
  for (const name of ["slot1", "slot2"]) {
    try {
      mkdirSync(join(slotsRoot, name));
      slot = join(slotsRoot, name);
      break;
    } catch { /* terpakai */ }
  }
  if (!slot) await sleep(60_000);
}
writeFileSync(join(slot, "owner.txt"), String(process.pid));
const dataDir = join(base, "data");
mkdirSync(dataDir, { recursive: true });
let child;
const release = () => { try { killProcessTree(child); } catch { /* sudah mati */ } try { rmSync(slot, { recursive: true, force: true }); } catch { /* ok */ } };
process.on("SIGINT", () => { release(); process.exit(1); });
try {
  const seedOut = execFileSync(python, ["-I", join(here, "fase-34-9c-live-seed.py"), dataDir, ownerDb], { encoding: "utf8", env: { ...process.env, WORKS_DATA_DIR: dataDir } }).trim();
  console.log(`seed: ${seedOut.split(/\r?\n/).pop()}`);
  const debugPort = await freePort();
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_DEBUG_PORT: String(debugPort), WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
  delete env.ELECTRON_RUN_AS_NODE;
  for (const key of Object.keys(env)) if (key.startsWith("WORKS_TEST_")) delete env[key];
  child = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
  const page = await waitForPage(debugPort, { timeout: 120_000 });
  page.close?.();
  writeFileSync(join(base, "state.json"), JSON.stringify({ debugPort, dataDir, pid: child.pid }));
  console.log(`siap debugPort=${debugPort} pid=${child.pid}`);
  while (!existsSync(join(base, "stop"))) await sleep(2000);
} finally {
  release();
  console.log("slot dilepas");
}
