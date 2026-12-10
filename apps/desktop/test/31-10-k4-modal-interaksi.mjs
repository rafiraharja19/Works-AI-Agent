/**
 * Fase 31.10 K2: tombol Mic composer di Electron nyata (terang/gelap, 720/1280/1920); DB sementara (WORKS_DATA_DIR).
 * Mode remote tidak bisa ditiru di Electron (window.works.desktop); dicakup tes Vitest.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-k4-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.K4_OUT ?? join(repoRoot, "docs", "design", "screenshots", "fase-31-10-k4");
mkdirSync(outDir, { recursive: true });
let page;
const consoleErrors = [];
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const moveTo = async (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });

let ids;
const clickText = (sel, re) => ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => ${re}.test((x.getAttribute("aria-label") ?? "") + " " + x.textContent)); if (!b) return false; b.click(); return true; })()`);
async function realClick(sel, re) {
  const c = await ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => ${re}.test((x.getAttribute("aria-label") ?? "") + " " + x.textContent)); if (!b) return null; const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!c) return false;
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: c.x, y: c.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
  return true;
}
async function shot(tag, sel) {
  const box = await waitFor(() => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const b = e.getBoundingClientRect(); return b.width ? { x: b.left, y: b.top, width: b.width, height: b.height } : null; })()`), 8000);
  check(`${tag}: dialog tampil`, !!box);
  if (!box) return;
  await sleep(500); // animasi masuk dialog
  const radius = await ev(`parseFloat(getComputedStyle(document.querySelector(${JSON.stringify(sel)})).borderTopLeftRadius)`);
  check(`${tag}: radius 16`, radius === 16, `radius=${radius}`);
  const clip = { x: Math.max(0, box.x - 20), y: Math.max(0, box.y - 20), width: box.width + 40, height: box.height + 40, scale: 1 };
  writeFileSync(join(outDir, `${tag}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png", clip })).data, "base64"));
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(400);
}
async function setup(theme, width, hash) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await sleep(1500);
}
async function suite(theme, width) {
  console.log(`\n== ${theme} · ${width} ==`);
  await setup(theme, width, "#/settings?section=models&seg=keys");
  check(`keys-${theme}-${width}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= innerWidth`));
  if ((await waitFor(() => realClick("button", "/More actions for Google Gemini/"), 8000)) && (await waitFor(() => realClick("[role=menuitem]", "/Import keys/"), 5000))) await shot(`import-keys-${theme}-${width}`, '[role="dialog"]');
  else check(`import-keys-${theme}-${width}: pemicu ditemukan`, false, await ev(`location.hash + " | " + [...document.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || b.textContent.trim()).filter(Boolean).slice(-40).join(" ; ")`));
  await setup(theme, width, `#/chat?c=${ids.chat}`);
  await waitFor(() => ev(`document.querySelector("[data-composer-input]")`));
  if (await waitFor(() => clickText("button", "/^\\s*Expand/"), 10000)) await shot(`code-fullscreen-${theme}-${width}`, '[role="dialog"]');
  else check(`code-fullscreen-${theme}-${width}: pemicu ditemukan`, false, await ev(`location.hash + " | " + document.title + " | " + document.body.innerText.slice(0, 200).replace(/\\n/g, " / ")`));
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  page.on((msg) => {
    if (msg.method === "Runtime.exceptionThrown") consoleErrors.push(msg.params.exceptionDetails?.text + " " + (msg.params.exceptionDetails?.exception?.description ?? ""));
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
  });
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const list = await ev(`fetch(window.works.apiBase + "/api/conversations", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json())`);
  const rows = Array.isArray(list) ? list : (list.items ?? list.conversations ?? []);
  ids = { chat: (rows.find((r) => /W4 Kode/.test(r.title ?? "")) ?? rows[0])?.id };
  if (!ids.chat) throw new Error("tidak ada percakapan seed");
  for (const theme of ["light", "dark"]) for (const width of [720, 1280, 1920]) await suite(theme, width);
  check("konsol: 0 galat", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
