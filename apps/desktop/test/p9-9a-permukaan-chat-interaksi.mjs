/**
 * Uji interaksi 9.9a (kartu izin dan diff chat memakai CodeView) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: blok kode chat memakai tema kode (latar,
 * token berwarna), baris "Show line numbers" di Settings > Appearance, tanpa scroll halaman. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p9-9a-code-view-interaksi.mjs   (butuh `npm run build` di apps/ui; P99A_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p99a-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const titles = JSON.parse(execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_p9_9a.py"), "--data-dir", dataDir], { stdio: "pipe" }).toString().trim().split(String.fromCharCode(10)).pop());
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
const outDir = process.env.P99A_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p9-9a-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
const view = (scope) => ev(`(() => { const pre = document.querySelector(${JSON.stringify(scope + " pre[data-code-view]")}); if (!pre) return null; const rows = [...pre.querySelectorAll("[data-line]")]; const doc = document.documentElement; const add = pre.querySelector("[data-diff-line=add]"); return { theme: pre.dataset.codeTheme, hl: pre.dataset.codeHighlighted, bg: getComputedStyle(pre).backgroundColor, rows: rows.length, nums: rows.filter((r) => r.querySelector("[data-line-number]")).length, old: pre.querySelectorAll("[data-old-no]").length, signs: pre.querySelectorAll("[data-diff-sign]").length, addBg: add ? getComputedStyle(add).backgroundColor : null, addSign: add ? getComputedStyle(add.querySelector("[data-diff-sign]")).color : null, colors: new Set([...pre.querySelectorAll("span[style*='color']")].map((s) => s.style.color)).size, hscroll: doc.scrollWidth > doc.clientWidth + 1, font: getComputedStyle(pre).fontSize }; })()`);
const convId = (title) => ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return (b.conversations.find((c) => c.title === ${JSON.stringify(title)}) || {}).id; })()`);
const EXPECT = { light: { bg: "rgb(255, 255, 255)", addBg: "rgb(231, 244, 231)", sign: "rgb(32, 134, 53)" }, dark: { bg: "rgb(25, 25, 25)", addBg: "rgb(37, 58, 36)", sign: "rgb(54, 173, 66)" } };

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  for (const width of VIEWPORTS) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    for (const [key, scope, kind] of [["file", "[data-question-card] [data-detail]", "diff"], ["long", "[data-question-card] [data-detail]", "command"], ["diff", "[role=group][aria-label='Proposed changes']", "chat"]]) {
      const id = await convId(titles[key]);
      await ev(`location.hash = "#/chat?c=${id}"`);
      await page.send("Page.reload");
      if (kind === "chat") {
        await waitFor(() => ev(`!!document.querySelector("[data-chat-column]")`), 30_000);
        await sleep(1500);
        for (let pass = 0; pass < 3; pass++) {
          await ev(`(() => { const el = [...document.querySelectorAll("[data-chat-column] [aria-expanded=false]")].find((e) => /Edited|Edit src/.test(e.textContent)); el?.click(); })()`);
          await sleep(600);
        }
      }
      if (kind !== "chat") console.log("card", await waitFor(() => ev(`!!document.querySelector("[data-question-card]")`), 30_000), id);
      const ok = await waitFor(async () => (await view(scope))?.hl === "true", 30_000);
      const v = await view(scope);
      const tag = `${theme} ${width} ${key}`;
      check(`${tag}: blok kode memakai CodeView bertema (claude-${theme}) dan disorot`, !!ok && v?.theme === `claude-${theme}`, JSON.stringify(v));
      check(`${tag}: latar blok = latar tema kode`, v?.bg === EXPECT[theme].bg, v?.bg);
      check(`${tag}: nomor baris selalu tampil`, v && v.nums + v.old >= v.rows && v.rows > 0, `${v?.nums}/${v?.old}/${v?.rows}`);
      if (kind !== "command") {
        check(`${tag}: dua kolom nomor, kolom tanda, latar dan tanda dari tema`, v && v.old === v.rows && v.signs === v.rows && v.addBg === EXPECT[theme].addBg && v.addSign === EXPECT[theme].sign, JSON.stringify(v));
      }
      check(`${tag}: ukuran font = --code-font-size`, v?.font === "13px", v?.font);
      check(`${tag}: tanpa scroll halaman horizontal`, v?.hscroll === false);
      await ev(`document.querySelector(${JSON.stringify(scope)})?.scrollIntoView({ block: "center" })`);
      await sleep(400);
      await shot(`${key}-${theme}-${width}`);
    }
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
