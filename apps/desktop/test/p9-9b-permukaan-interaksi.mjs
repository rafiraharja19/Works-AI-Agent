/**
 * Uji interaksi 9.9b (pratinjau, output jalankan kode, artifact, skill, katalog, log memakai CodeView) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: blok kode chat memakai tema kode (latar,
 * token berwarna), baris "Show line numbers" di Settings > Appearance, tanpa scroll halaman. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p9-9b-permukaan-interaksi.mjs   (butuh `npm run build` di apps/ui; P99B_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p99b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const titles = JSON.parse(execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_p9_9b.py"), "--data-dir", dataDir], { stdio: "pipe" }).toString().trim().split(String.fromCharCode(10)).pop());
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
const outDir = process.env.P99B_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p9-9b-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(keyName, { code = keyName, vk = 0, text, ctrl = false, shift = false } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function click(selectorExpr) {
  await ev(`(() => { const el = ${selectorExpr}; el && el.scrollIntoView && el.scrollIntoView({ block: "center" }); })()`);
  await sleep(300);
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
const EXPECT_BG = { light: "rgb(255, 255, 255)", dark: "rgb(25, 25, 25)" };
const clickText = (scope, re) => click(`[...document.querySelectorAll(${JSON.stringify(scope)})].find((e) => ${re}.test(e.textContent || e.getAttribute("aria-label") || ""))`);
const probe = (scope) => ev(`(() => { const pre = document.querySelector(${JSON.stringify(scope)}); if (!pre) return null; const doc = document.documentElement; return { theme: pre.dataset.codeTheme, hl: pre.dataset.codeHighlighted, bg: getComputedStyle(pre).backgroundColor, rows: pre.querySelectorAll("[data-line]").length, nums: pre.querySelectorAll("[data-line-number]").length, colors: new Set([...pre.querySelectorAll("span[style*='color']")].map((s) => s.style.color)).size, font: getComputedStyle(pre).fontSize, hscroll: doc.scrollWidth > doc.clientWidth + 1, rawPre: document.querySelectorAll("pre:not([data-code-view])").length }; })()`);
const convId = (title) => ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return (b.conversations.find((c) => c.title === ${JSON.stringify(title)}) || {}).id; })()`);

async function verify(tag, scope, theme, { highlighted = true, tint = false } = {}) {
  const ok = await waitFor(async () => {
    const v = await probe(scope);
    return v && (!highlighted || v.hl === "true");
  }, 30_000);
  const v = await probe(scope);
  if (!v) console.log("NULL", tag, await ev(`JSON.stringify({run: document.querySelector("[data-code-run]")?.innerText.slice(0, 200), dlg: [...document.querySelectorAll("[aria-label*=preview i],[role=dialog],aside")].map((e) => e.innerText.slice(0, 120)), pres: [...document.querySelectorAll("pre")].map((p) => p.getAttribute("aria-label") + ":" + (p.dataset.codeView ?? "raw")).slice(0, 12)})`));
  check(`${tag}: memakai CodeView bertema (claude-${theme})${highlighted ? " dan disorot" : ""}`, !!ok && v?.theme === `claude-${theme}`, JSON.stringify(v));
  check(`${tag}: latar = latar tema kode`, v?.bg === EXPECT_BG[theme], v?.bg);
  check(`${tag}: ukuran font = --code-font-size`, v?.font === "13px", v?.font);
  check(`${tag}: tanpa scroll halaman horizontal`, v?.hscroll === false);
  if (tint) check(`${tag}: ada baris tambah/hapus bertint`, (await ev(`!!document.querySelector(${JSON.stringify(scope + " [data-diff-line=add]")})`)) === true);
}
const dump = async (label) => console.log("DUMP", label, await ev(`JSON.stringify([...document.querySelectorAll("button,[role=tab],[role=dialog],[role=menuitem]")].map((e) => (e.getAttribute("role") || "b") + ":" + (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 40)).slice(0, 70))`));
const shotScope = async (scope, name) => {
  await ev(`document.querySelector(${JSON.stringify(scope)})?.scrollIntoView({ block: "center" })`);
  await sleep(400);
  await shot(name);
};

async function chatSuite(theme, width, id) {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-chat-column]")`), 30_000);
  await sleep(2000);
  await verify(`${theme} ${width} carousel`, `pre[data-code-view][aria-label="Pasang"]`, theme, { highlighted: false });
  await shotScope(`pre[data-code-view][aria-label="Pasang"]`, `carousel-${theme}-${width}`);
  await waitFor(() => ev(`!!document.querySelector("details summary")`), 30_000);
  await ev(`document.querySelector("details summary")?.click()`);
  await verify(`${theme} ${width} diagram`, `details pre[data-code-view]`, theme);
  await shotScope(`details pre[data-code-view]`, `diagram-${theme}-${width}`);
  // Run memuat Pyodide dari jaringan; tanpa internet ("Python failed to load") bagian ini tidak bisa lulus: P99B_SKIP_RUN=1 melewatinya (ditandai di laporan L9.3b).
  const skipRun = process.env.P99B_SKIP_RUN === "1";
  const ran = skipRun ? false : await click(`document.querySelector("[data-code-run-button]")`);
  if (!skipRun) check(`${theme} ${width} tombol Run ada`, ran);
  if (ran) {
    await waitFor(() => ev(`document.querySelector("[data-code-run]")?.getAttribute("data-code-run") !== "running" && document.querySelectorAll("[data-code-run] pre[data-code-view]").length > 0`), 120_000);
    await verify(`${theme} ${width} output jalankan`, `[data-code-run] pre[data-code-view]`, theme, { highlighted: false });
    check(`${theme} ${width} output: stderr terpisah dan berwarna`, await ev(`!!document.querySelector("[data-code-run-stderr] pre[data-code-view]")`));
    await shotScope(`[data-code-run]`, `run-${theme}-${width}`);
  }
  const opened = await clickText("p", /report_loader\.py/);
  check(`${theme} ${width} tile berkas bisa dibuka`, opened);
  if (opened) {
    await verify(`${theme} ${width} pratinjau berkas`, `pre[data-code-view][aria-label="report_loader.py"]`, theme);
    await shot(`file-${theme}-${width}`);
    await click(`document.querySelector('[aria-label="Close file preview"]')`);
    await sleep(400);
  }
}

async function pageSuite(theme, width, route, tabLabel, expand, scope, name, opts = {}) {
  await ev(`location.hash = "#/${route}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-page-scroll], main")`), 30_000);
  await sleep(1200);
  if (tabLabel) {
    const t = await clickText("[role=tab], button", new RegExp(`^\\s*${tabLabel}(\\s*·\\s*\\d+)?\\s*$`));
    check(`${theme} ${width} ${name}: tab ${tabLabel} terbuka`, t);
    await sleep(1500);
    if (false) { // L4.4b: sub-tab Queued dihapus (antrean ada di tab Waiting)
      const q = await ev(`(() => { const r = [...document.querySelectorAll("[role=radio], button")].find((e) => /^\\s*Queued/.test(e.textContent)); if (!r) return false; r.click(); return true; })()`);
      check(`${theme} ${width} katalog: sub-tab Queued terbuka`, q);
      await sleep(1500);
    }
  }
  if (expand) {
    const e = await clickText("button", expand);
    check(`${theme} ${width} ${name}: panel rincian dibuka`, e);
    if (!e) console.log("PAGE", name, await ev(`document.querySelector("[data-page-scroll], main").innerText.slice(0, 700)`));
    if (!e && theme === "light" && width === 1280) await dump(name);
    await sleep(1500);
  }
  await verify(`${theme} ${width} ${name}`, scope, theme, opts);
  await shotScope(scope, `${name}-${theme}-${width}`);
}

async function suite(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.developerMode", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`); // tab Audit log hanya di Developer mode (tasks.tsx, mockup L0.3)
  const id = await convId(titles.title);
  for (const width of VIEWPORTS) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await chatSuite(theme, width, id);
    // L4.4a/b: Skills dan Catalog pindah ke Skills & tools; antrean update skill (diff) dan item katalog yang diantre ada di tab Waiting.
    await pageSuite(theme, width, "skills-tools?tab=waiting", "Waiting", /Review contents/, `pre[data-code-view][aria-label="Changes from the current version"]`, "skill-diff", { tint: true, highlighted: false });
    await shotScope(`pre[data-code-view][aria-label="SKILL.md"]`, `skill-md-${theme}-${width}`);
    await pageSuite(theme, width, "skills-tools?tab=waiting", "Waiting", /Review contents/, `pre[data-code-view][aria-label="SKILL.md"]`, "katalog");
    await pageSuite(theme, width, "tasks", "Audit log", /^\s*(Details|Show details)\s*$/, `pre[data-code-view][aria-label="Details"], dl[aria-label="Details"] pre[data-code-view]`, "log"); // L4.7b: rincian audit terstruktur (dl); CodeView hanya untuk bidang blok, berlabel nama bidang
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
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
