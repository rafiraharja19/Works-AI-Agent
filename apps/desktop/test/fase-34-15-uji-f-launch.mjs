/**
 * Fase 34.15 uji live kategori F: menyalakan Works Electron dev dengan folder data TERISOLASI (kunci Gemini disalin read-only
 * dari DB pemilik lewat fase-34-9c-live-seed.py; nilai kunci tidak pernah dicetak) tanpa env WORKS_TEST_*.
 * Menulis port CDP ke <state>/port.txt dan berjalan sampai <state>/stop ada. Memegang slot Electron (C:/Users/user/AppData/Local/Temp/orch/electron-slots).
 *   node fase-34-15-uji-f-launch.mjs <state-dir>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const state = process.argv[2];
mkdirSync(state, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe");
const slotsRoot = "C:/Users/user/AppData/Local/Temp/orch/electron-slots";
mkdirSync(slotsRoot, { recursive: true });

let slot = null;
const release = () => { if (slot) { try { rmSync(slot, { recursive: true, force: true }); } catch {} slot = null; } };
async function takeSlot() {
  for (;;) {
    for (const n of ["slot1", "slot2"]) {
      try { mkdirSync(join(slotsRoot, n)); slot = join(slotsRoot, n); writeFileSync(join(slot, "owner.txt"), String(process.pid)); return; } catch {}
    }
    console.log("slot penuh, tunggu 60 detik");
    await sleep(60_000);
  }
}
const dataDir = join(process.env.TEMP, "works-uji-f-data");
rmSync(dataDir, { recursive: true, force: true });
const ownerDb = join(process.env.APPDATA, "Works", "works.db");
console.log(execFileSync(python, ["-I", join(here, "fase-34-9c-live-seed.py"), dataDir, ownerDb], { encoding: "utf8", env: { ...process.env, NO_PROXY: "127.0.0.1,localhost" } }).trim());

await takeSlot();
console.log("slot:", slot);
let electron;
const stopAll = () => { try { killProcessTree(electron); } catch {} release(); };
process.on("SIGINT", () => { stopAll(); process.exit(1); });
process.on("uncaughtException", (e) => { console.error(e); stopAll(); process.exit(1); });
try {
  const port = await freePort();
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
  for (const k of Object.keys(env)) if (k.startsWith("WORKS_TEST_")) delete env[k];
  delete env.ELECTRON_RUN_AS_NODE;
  electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
  writeFileSync(join(state, "port.txt"), String(port));
  writeFileSync(join(state, "pid.txt"), String(electron.pid));
  console.log("electron pid", electron.pid, "port", port);
  while (!existsSync(join(state, "stop")) && electron.exitCode === null) await sleep(1000);
} finally {
  stopAll();
  console.log("selesai, slot dilepas");
}
