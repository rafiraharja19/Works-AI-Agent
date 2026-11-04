/**
 * Audit retroaktif 14b kelompok A (qf, 10a, S2-7, 10a-R, 10e): pengukuran + tangkapan layar Electron nyata, terang dan gelap, 1280x800.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, fokus diemulasi (aman bila ada sesi paralel). Hanya membaca/memotret.
 *   node test/audit-14b-a.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(here, "out", "audit-a");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-audit-a-"));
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
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Side chat · 3 tab")?.id; })()`);
  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await go(`#/chat?c=${id}`);
    for (let i = 0; i < 3 && !(await ev(`!!document.querySelector("[data-side-chat]")`)); i++) {
      await key(";", { ctrl: true, code: "Semicolon", vk: 186 });
      await sleep(1200);
    }
    await sleep(800);
    report[theme] = await ev(`(() => {
      const side = document.querySelector("[data-side-chat]");
      const bg = (el) => (el ? getComputedStyle(el).backgroundColor : null);
      const sc = side?.querySelector(".composer-shell");
      const mc = [...document.querySelectorAll(".composer-shell")].find((e) => !side?.contains(e));
      const r = (e) => e && { w: Math.round(e.getBoundingClientRect().width), h: Math.round(e.getBoundingClientRect().height), radius: getComputedStyle(e).borderRadius };
      return {
        panel: !!side, sideBg: bg(side), wrapperBg: bg(document.querySelector("[data-side-chat-wrapper]")), mainBg: bg(document.querySelector("main")), bodyBg: bg(document.body),
        sideComposer: r(sc), mainComposer: r(mc),
        sideControls: sc ? [...sc.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || b.textContent.trim()) : null,
        sideEditorFont: sc ? getComputedStyle(sc.querySelector("[data-composer-input]")).fontSize : null,
        mainEditorFont: mc ? getComputedStyle(mc.querySelector("[data-composer-input]")).fontSize : null,
        disclaimer: /mistakes/i.test(document.body.innerText),
      };
    })()`);
    await shot("side-" + theme);
  }
} catch (e) {
  report.error = e.stack?.split("\n").slice(0, 4).join(" | ");
} finally {
  console.log(JSON.stringify(report, null, 2));
  electron.kill();
  process.exit(0);
}
