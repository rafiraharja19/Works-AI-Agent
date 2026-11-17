/**
 * 14c-9: baris aksi jawaban terakhir hanya saat hover; Electron nyata, terang+gelap, 720/1280/1920; tanpa hover, hover, fokus keyboard.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, fokus diemulasi (aman bila ada sesi paralel). Hanya membaca/memotret.
 *   node test/14c-9-hover-aksi.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(here, "out", "14c-9");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-14c9-"));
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
const CONV = `(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Audit · ASCII diagram")?.id; })()`;
async function go(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main, [data-composer-controls], aside")`));
  await sleep(1200);
}
const PNG = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63, 0, 5, 254, 2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  const convId = await ev(CONV);
  report.convId = !!convId;
  const SEL = `(() => { const rows = [...document.querySelectorAll("[data-message-actions]")]; return rows[rows.length - 1]; })()`;
  const state = () => ev(`(() => { const rows = [...document.querySelectorAll("[data-message-actions]")]; const el = rows[rows.length - 1]; return el ? { n: rows.length, opacity: getComputedStyle(el).opacity } : null; })()`);
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)})`);
      await go(`#/chat?c=${convId}`);
      await sleep(800);
      await mouse("mouseMoved", 2, 2, 0);
      await sleep(400);
      const idle = await state();
      await shot(`${tag}-1-tanpa-hover`);
      await hover(SEL);
      await sleep(400);
      const hov = await state();
      await shot(`${tag}-2-hover`);
      await mouse("mouseMoved", 2, 2, 0);
      await sleep(400);
      // fokus keyboard: Tab dari composer sampai tombol di baris aksi terakhir
      await ev(`document.querySelector("[data-message-actions] button")?.focus()`);
      await ev(`(() => { const rows = [...document.querySelectorAll("[data-message-actions]")]; rows[rows.length - 1].querySelector("button").focus(); })()`);
      await key("Tab", { code: "Tab", vk: 9 });
      await key("Tab", { shift: true, code: "Tab", vk: 9 });
      await sleep(400);
      const foc = await ev(`(() => { const rows = [...document.querySelectorAll("[data-message-actions]")]; const el = rows[rows.length - 1]; return { inside: el.contains(document.activeElement), opacity: getComputedStyle(el).opacity }; })()`);
      await shot(`${tag}-3-fokus`);
      report[tag] = { idle, hover: hov, focus: foc };
    }
  }
} catch (e) {
  report.error = String(e.stack).slice(0, 400);
} finally {
  console.log(JSON.stringify(report, null, 2));
  electron.kill();
  process.exit(0);
}
