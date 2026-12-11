/**
 * Uji Fase 31.5 (menu tray) di Electron nyata lewat CDP: aplikasi dijalankan dengan backend asli + data sementara,
 * konsol harus 0 galat. Menu tray native TIDAK bisa di-screenshot lewat CDP, jadi gambar menu dirender sebagai HTML
 * dari hasil fungsi murni `trayMenuTemplate` (bukan tampilan native) ke docs/design/screenshots/fase-31-5-tray/.
 *
 *   node test/31-5-tray-menu-interaksi.mjs   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage } from "./cdp.mjs";
import { trayMenuTemplate } from "../src/tray-menu.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-tray315-"));
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
`;
execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-31-5-tray");
mkdirSync(shotDir, { recursive: true });

const states = {
  "idle": { runningCount: 0, waitingCount: 0, paused: false, remoteOn: false },
  "running-waiting": { runningCount: 2, waitingCount: 1, paused: false, remoteOn: false },
  "paused": { runningCount: 0, waitingCount: 0, paused: true, remoteOn: false },
  "remote-on": { runningCount: 1, waitingCount: 0, paused: false, remoteOn: true },
  "remote-off": { runningCount: 1, waitingCount: 0, paused: false, remoteOn: false },
};
const noop = () => {};
const esc = (text) => text.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]);
const menuHtml = (name, options) => {
  const rows = trayMenuTemplate({ windowVisible: true, onOpen: noop, onClose: noop, onQuit: noop, onOpenActivity: noop, onTogglePause: noop, onOpenRemote: noop, onCheckUpdates: noop, ...options })
    .map((item) => {
      if (item.type === "separator") return '<hr style="border:0;border-top:1px solid #444;margin:4px 0">';
      const off = item.enabled === false;
      const mark = item.type === "checkbox" ? (item.checked ? "✓" : "") : "";
      return `<div style="display:flex;padding:5px 12px;color:${off ? "#8a8a8a" : "#f2f2f2"}"><span style="width:18px">${mark}</span>${esc(item.label)}</div>`;
    })
    .join("");
  return `<body style="margin:0;background:#1c1c1c;font:14px 'Segoe UI',sans-serif"><div style="padding:12px;color:#aaa;font-size:11px">Render dari trayMenuTemplate (${name}); bukan tangkapan menu native</div><div style="width:280px;margin:0 12px 12px;background:#2b2b2b;border:1px solid #444;border-radius:8px;padding:4px 0">${rows}</div></body>`;
};

const errors = [];
let code = 0;
try {
  await waitForPage(port, { timeout: 90_000 });
  const page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Log.enable");
  page.on((event) => {
    if (event.method === "Runtime.exceptionThrown") errors.push(event.params?.exceptionDetails?.exception?.description ?? "exception");
    if (event.method === "Runtime.consoleAPICalled" && event.params?.type === "error") errors.push(JSON.stringify(event.params.args?.map((a) => a.value ?? a.description)));
  });
  await page.send("Page.reload");
  await sleep(6000); // app + backend hidup, tray dibangun tanpa crash
  const alive = !electron.killed && electron.exitCode === null;
  console.log(`  ${alive ? "OK  " : "GAGAL"} proses Electron hidup setelah tray dibangun`);
  console.log(`  ${errors.length === 0 ? "OK  " : "GAGAL"} konsol 0 galat${errors.length ? ` — ${errors.join(" | ")}` : ""}`);
  if (!alive || errors.length) code = 1;
  await page.send("Emulation.setDeviceMetricsOverride", { width: 330, height: 420, deviceScaleFactor: 2, mobile: false });
  for (const [name, options] of Object.entries(states)) {
    await page.send("Runtime.evaluate", { expression: `document.open();document.write(${JSON.stringify(menuHtml(name, options))});document.close()` });
    await sleep(150);
    const { data } = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(shotDir, `tray-${name}.png`), Buffer.from(data, "base64"));
  }
  console.log(`  OK   screenshot di ${shotDir}`);
} catch (error) {
  console.error(error);
  code = 1;
} finally {
  killProcessTree(electron);
}
process.exit(code);
