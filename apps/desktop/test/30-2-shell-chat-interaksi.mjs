/**
 * Uji interaksi Fase 30.2 (shell chat) di Electron nyata lewat CDP: New Chat tanpa toolbar, dock mengambang, latar SessionRail, ChatActionBar tanpa -ml-2.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara). Terang/gelap x lebar 720/1280/1920.
 *   node test/30-2-shell-chat-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-shell302-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, "--demo"], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-30-2-shell-chat");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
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
const shot = async (name) => writeFileSync(join(shotDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function clickAt(x, y) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}
async function clickEl(expr) {
  const rect = await ev(`(() => { const el = ${expr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await clickAt(rect.x, rect.y);
  return true;
}
const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);

async function suite(theme, width, convId) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("main, [data-chat-page], textarea")`), 30_000);
  await sleep(1500);
  await clickEl(`[...document.querySelectorAll("button, a")].find((b) => /^\\s*New chat\\s*$/i.test(b.innerText || b.getAttribute("aria-label") || ""))`);
  await sleep(1200);
  if (await ev(`!!document.querySelector("header.app-toolbar")`)) {
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "n", code: "KeyN", windowsVirtualKeyCode: 78, modifiers: 2 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "n", code: "KeyN", windowsVirtualKeyCode: 78, modifiers: 2 });
    await sleep(1200);
  }
  console.log("  INFO", await ev(`location.hash + " " + [...document.querySelectorAll("header.app-toolbar")].map((h) => h.innerText.slice(0, 40)).join("|")`));
  check(`${tag}: New Chat tanpa toolbar`, await ev(`!document.querySelector("header.app-toolbar")`));
  check(`${tag}: New Chat tanpa inspector (rail, toggle, kartu Connectors)`, await ev(`!document.querySelector("[data-session-rail], [data-rail-toggle]") && !/Connectors/.test(document.body.innerText)`));
  check(`${tag}: tanpa scroll horizontal (New Chat)`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
  await shot(`${tag}-new-chat`);
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  const ready = await waitFor(() => ev(`!!document.querySelector("[data-chat-dock]")`), 30_000);
  check(`${tag}: percakapan dimuat`, Boolean(ready));
  if (!ready) return;
  await sleep(1000);
  check(`${tag}: toolbar tampil di percakapan`, await ev(`!!document.querySelector("header.app-toolbar")`));
  const dock = await ev(`(() => { const d = document.querySelector("[data-chat-dock]"); const p = document.querySelector("[data-chat-page]"); return { pos: getComputedStyle(d).position, h: d.offsetHeight, v: p.style.getPropertyValue("--dock-h") }; })()`);
  check(`${tag}: dock mengambang (absolute) dan --dock-h cocok`, dock.pos === "absolute" && dock.v === dock.h + "px", JSON.stringify(dock));
  check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
  await shot(`${tag}-percakapan`);
  const acts = await ev(`(() => { const a = document.querySelector("[data-message-actions]"); return a ? getComputedStyle(a).marginLeft : null; })()`);
  console.log("  INFO margin-left aksi:", acts);
  if (acts !== null) check(`${tag}: ChatActionBar tanpa -ml-2`, acts === "0px", acts);
  if (await ev(`document.querySelector("[data-rail-toggle]")?.getAttribute("aria-pressed") === "false"`)) await ev(`document.querySelector("[data-rail-toggle]").click()`);
  await sleep(800);
  const rail = await ev(`(() => { const r = document.querySelector("[data-session-rail] section"); return r ? { rail: getComputedStyle(r).backgroundColor, page: getComputedStyle(document.querySelector("[data-chat-page]")).backgroundColor } : null; })()`);
  if (rail) check(`${tag}: latar SessionRail beda dari transkrip`, rail.rail !== rail.page, JSON.stringify(rail));
  await shot(`${tag}-rail`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Page.bringToFront").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const convId = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const l = (await r.json()).conversations ?? []; return (l.find((c) => c.title === "I9 · Explain tanpa kartu") ?? l[0])?.id ?? null; })()`);
  check("percakapan seed ada", Boolean(convId), String(convId));
  if (convId) for (const theme of ["light", "dark"]) for (const width of [720, 1280, 1920]) await suite(theme, width, convId);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
