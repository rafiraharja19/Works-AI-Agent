/**
 * 22.6-b Henti darurat: pane Automations (sakelar Pause, form tertutup, tanpa catatan "moved"); Electron nyata, terang+gelap, 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, fokus diemulasi (aman bila ada sesi paralel). Hanya membaca/memotret.
 *   node test/22-6b-henti-darurat-interaksi.mjs <direktori-keluaran>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(here, "out", "22-6b");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-226b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const shot = async (n) => writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
async function key(k, { ctrl = false, shift = false, code = k, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: k, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: k, code, windowsVirtualKeyCode: vk });
}
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  return true;
}
async function hover(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await sleep(350);
  return true;
}


async function go(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main, aside")`));
  await sleep(1200);
}
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
const api = (path, init) => ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }).then((r) => r.json())`);
const sw = `document.querySelector('[role=switch][aria-label="Pause automations"]')`;
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  await api("/api/hooks", { method: "POST", body: JSON.stringify({ name: "GitHub issues", instruction: "Summarise the issue in one sentence." }) });
  await api("/api/schedule/jobs", { method: "POST", body: JSON.stringify({ name: "Morning brief", instruction: "Summarise my reminders.", schedule_kind: "interval", schedule_spec: { every_minutes: 60 } }) });
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      const r = (report[tag] = {});
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)})`);
      await api("/api/ui-settings", { method: "PUT", body: JSON.stringify({ automation_paused: false }) });
      await go("#/settings?section=automations");
      await waitFor(() => ev(`!!${sw} && !${sw}.disabled`));
      r.before = await ev(`${sw}?.getAttribute("aria-checked")`);
      r.moved = await ev(`/moved from/.test(document.body.innerText)`);
      r.formsOpen = await ev(`!!document.querySelector("#webhook-name, #proactive-interval, #hook-name")`);
      r.expanded = await ev(`[...document.querySelectorAll("[data-settings-page] button[aria-expanded]")].map((b) => b.textContent.trim() + ":" + b.getAttribute("aria-expanded"))`);
      await shot(`running-${tag}`);
      await click(sw);
      await sleep(900);
      r.afterClick = await ev(`${sw}?.getAttribute("aria-checked")`);
      r.backend = (await api("/api/ui-settings")).automation_paused;
      r.since = (await api("/api/ui-settings")).automation_paused_since !== null;
      r.sinceText = await ev(`(document.body.innerText.match(/Paused since [^.]*\./) ?? [null])[0]`);
      r.pausedBadges = await ev(`[...document.querySelectorAll("[data-settings-page] span")].filter((e) => e.textContent.trim() === "Paused").length`);
      r.overdue = await ev(`/runs once after you resume|skipped after you resume/.test(document.body.innerText)`);
      r.note = await ev(`/Tasks that are already running continue/.test(document.body.innerText)`);
      await shot(`paused-${tag}`);
      await click(`[...document.querySelectorAll("[data-settings-page] button")].find((b) => b.textContent.trim() === "Customize")`);
      await sleep(300);
      r.customizeOpens = await ev(`!!document.querySelector("#proactive-interval")`);
      await shot(`customize-${tag}`);
      r.hscroll = await hscroll();
      await click(sw);
      await sleep(900);
      r.resumed = (await api("/api/ui-settings")).automation_paused;
    }
  }
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  try { electron.kill(); } catch { /* sudah mati */ }
}
