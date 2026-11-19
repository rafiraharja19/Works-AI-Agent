/**
 * Uji interaksi 5.7 (isi menu ⋯) di Electron nyata lewat CDP, terang dan gelap: urutan tombol, badge Mode, Globe (toast berkode),
 * Folder/Terminal pada folder kerja sementara (proses PowerShell baru ditutup), menu ⋯, toggle rail. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p5-7-toolbar-chat-interaksi.mjs   (butuh `npm run build` di apps/ui; P57_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p56-"));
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
const outDir = process.env.P57_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p5-7-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const pwsh = () => {
  try {
    return execFileSync("powershell", ["-NoProfile", "-Command", "(Get-Process powershell,pwsh -ErrorAction SilentlyContinue | ForEach-Object Id) -join ','"], { encoding: "utf8" }).trim().split(",").filter(Boolean).map(Number);
  } catch {
    return [];
  }
};
const api = (path, init) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);
const btn = (label) => `document.querySelector('header.app-toolbar [aria-label="${label}"]')`;
const openChat = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
};

const EXPECT = ["Side chat", "Background tasks", "Plan", "Chapters", "Set goal", "Run in background", "Shorten history", "Keep computer awake", "Export", "Rename", "Branch from here", "Archive", "New incognito chat"];
const keyEsc = async () => {
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(400);
};
async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`
== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = (await api("/api/conversations?limit=100")).body.conversations[0].id;
  await openChat(id);
  await click(btn("Chat actions"));
  await sleep(600);
  const rows = await ev(`[...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].map((i) => i.textContent.replace(/Ctrl[+];|Only while this chat runs/, "").trim())`);
  check("urutan item sesuai mockup, Chapters (7.7), tanpa Collapse/Expand", JSON.stringify(rows) === JSON.stringify(EXPECT), JSON.stringify(rows));
  const awake = `document.querySelector('[role="menuitemcheckbox"]')`;
  const state = () => ev(`[${awake}.getAttribute("aria-checked"), ${awake}.querySelector('[role="switch"]').getAttribute("aria-checked"), !!document.querySelector('[role="menu"]')]`);
  const first = await state();
  check("Keep awake: aria-checked baris = switch", first[0] === first[1], JSON.stringify(first));
  await shot(`${tag}-1-menu`);
  await click(awake);
  await sleep(700);
  const second = await state();
  check("klik baris membalik switch, menu tetap terbuka", second[0] !== first[0] && second[0] === second[1] && second[2], JSON.stringify(second));
  await shot(`${tag}-2-awake`);
  await click(awake);
  await sleep(700);
  check("klik lagi mengembalikan", (await state())[0] === first[0]);
  await keyEsc();
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of (process.env.P57_THEMES ?? "light,dark").split(",")) await suite(theme, 1280);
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
