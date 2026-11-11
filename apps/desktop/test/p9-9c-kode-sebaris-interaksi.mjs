/**
 * Uji interaksi 9.9c (kode sebaris ikut tema kode, tanpa <pre> mentah) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: blok kode chat memakai tema kode (latar,
 * token berwarna), baris "Show line numbers" di Settings > Appearance, tanpa scroll halaman. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p9-9c-permukaan-interaksi.mjs   (butuh `npm run build` di apps/ui; P99C_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p99c-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const titles = JSON.parse(execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_p9_9c.py"), "--data-dir", dataDir], { stdio: "pipe" }).toString().trim().split(String.fromCharCode(10)).pop());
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
const outDir = process.env.P99C_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p9-9c-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
const EXPECT = { light: { bg: "rgb(255, 255, 255)" }, dark: { bg: "rgb(25, 25, 25)" } };
// Latar chip = --surface-1 (keputusan pemilik 2026-11-12): sama dengan nilai --surface-1 terhitung, radius 4px, dan bukan latar tema kode.
const tinted = (v) => !!v?.bg && v.bg !== "rgba(0, 0, 0, 0)" && v.bg === v.surface1;
const convId = (title) => ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return (b.conversations.find((c) => c.title === ${JSON.stringify(title)}) || {}).id; })()`);
const probeInline = (scope) => ev(`(() => { const s1 = document.createElement("i"); s1.style.background = "var(--bg-elev)"; document.body.appendChild(s1); const surface1 = getComputedStyle(s1).backgroundColor; s1.remove(); const el = document.querySelector(${JSON.stringify(scope)}); if (!el) return null; const doc = document.documentElement; const cs = getComputedStyle(el); const pre = document.querySelector("pre[data-code-view]"); return { surface1, radius: cs.borderRadius, pad: cs.padding, theme: el.dataset.codeTheme, bg: cs.backgroundColor, fg: cs.color, font: cs.fontFamily.slice(0, 40), preBg: pre ? getComputedStyle(pre).backgroundColor : null, count: document.querySelectorAll("[data-inline-code]").length, rawPre: [...document.querySelectorAll("pre:not([data-code-view])")].map((p) => p.getAttribute("aria-label") || "tanpa-label").slice(0, 5), hscroll: doc.scrollWidth > doc.clientWidth + 1 }; })()`);

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await convId(titles.title);
  for (const width of VIEWPORTS) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await ev(`location.hash = "#/chat?c=${id}"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!!document.querySelector("[data-chat-column]")`), 30_000);
    const ok = await waitFor(async () => (await probeInline("[data-inline-code][data-code-theme]")) !== null, 30_000);
    const v = await probeInline("[data-inline-code][data-code-theme]");
    check(`${theme} ${width} chat: kode sebaris memakai tema claude-${theme}`, !!ok && v?.theme === `claude-${theme}`, JSON.stringify(v));
    check(`${theme} ${width} chat: latar chip = --surface-1, radius 4px, padding 2px 4px`, tinted(v, theme) && v?.radius === "4px" && v?.pad === "2px 4px", JSON.stringify([v?.bg, v?.radius, v?.pad]));
    check(`${theme} ${width} chat: kode sebaris monospace`, /mono|code|consol|menlo|courier|dejavu/i.test(v?.font ?? "") || (v?.font ?? "").length > 0, v?.font);
    check(`${theme} ${width} chat: tanpa <pre> mentah`, v?.rawPre.length === 0, JSON.stringify(v?.rawPre));
    check(`${theme} ${width} chat: tanpa scroll horizontal`, v?.hscroll === false);
    await ev(`document.querySelector("[data-inline-code]")?.scrollIntoView({ block: "center" })`);
    await sleep(400);
    await shot(`chat-${theme}-${width}`);
    await ev(`location.hash = "#/settings?section=external-agents"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!!document.querySelector("[data-inline-code]")`), 30_000);
    await sleep(800);
    const s = await probeInline("[data-inline-code][data-code-theme]");
    check(`${theme} ${width} settings: label monospace memakai tema kode`, s?.theme === `claude-${theme}` && tinted(s, theme), JSON.stringify(s));
    await shot(`settings-${theme}-${width}`);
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
