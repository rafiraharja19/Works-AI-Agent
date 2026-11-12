/**
 * Uji interaksi 9.8 (CodeView) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: blok kode chat memakai tema kode (latar,
 * token berwarna), baris "Show line numbers" di Settings > Appearance, tanpa scroll halaman. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p9-8-code-view-interaksi.mjs   (butuh `npm run build` di apps/ui; P98_OUT = folder screenshot)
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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p98-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P98_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
let page;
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
const shot = async (name) => writeFileSync(join(outDir, `p9-8-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(keyName, { code = keyName, vk = 0, text, ctrl = false, shift = false } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const wheel = async (deltaY) => {
  const r = await ev(`(() => { const r = document.querySelector("[data-page-scroll]").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: r.x, y: r.y, deltaX: 0, deltaY });
  await sleep(500);
};


const VIEWPORTS = [1280, 1712];
const code = () => ev(`(() => { const pre = document.querySelector("[data-chat-column] pre[data-code-view]"); if (!pre) return null; const colors = new Set([...pre.querySelectorAll("span[style*='color']")].map((s) => s.style.color)); const doc = document.documentElement; return { theme: pre.dataset.codeTheme, hl: pre.dataset.codeHighlighted, bg: getComputedStyle(pre).backgroundColor, colors: colors.size, hscroll: doc.scrollWidth > doc.clientWidth + 1 }; })()`);

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return (b.conversations.find((c) => c.title === "Widget · W4 Kode dan diagram") || {}).id; })()`);
  for (const width of VIEWPORTS) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await ev(`location.hash = "#/chat?c=${id}"`);
    await page.send("Page.reload");
    const ok = await waitFor(async () => (await code())?.hl === "true", 30_000);
    const c = await code();
    check(`${theme} ${width}: blok kode chat disorot Shiki`, !!ok, JSON.stringify(c));
    check(`${theme} ${width}: tema bawaan mode (claude-${theme}) dan token berwarna`, c?.theme === `claude-${theme}` && c.colors >= 2, JSON.stringify(c));
    check(`${theme} ${width}: tanpa scroll halaman horizontal`, c?.hscroll === false);
    await ev(`document.querySelector("[data-chat-column] pre[data-code-view]")?.scrollIntoView({ block: "center" })`);
    await sleep(300);
    await shot(`chat-kode-${theme}-${width}`);
    await ev(`location.hash = "#/settings?section=appearance"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!!document.querySelector('[role="switch"][aria-label="Show line numbers"], button[role="switch"]')`), 30_000);
    await sleep(800);
    const sw = await ev(`(() => { const s = [...document.querySelectorAll('[role="switch"]')].find((e) => /Show line numbers/.test(e.getAttribute("aria-label") || e.closest("div")?.textContent || "")); if (!s) return null; s.scrollIntoView({ block: "center" }); return s.getAttribute("aria-checked"); })()`);
    check(`${theme} ${width}: baris Show line numbers ada dan menyala bawaan`, sw === "true", String(sw));
    await sleep(300);
    await shot(`appearance-${theme}-${width}`);
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
