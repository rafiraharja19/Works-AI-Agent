/**
 * Uji Electron 29.3 (menu kepadatan, popover empat nada, tooltip terbalik): Select (nada menu), menu ⋯ chat, tooltip; keyboard; terang dan gelap; 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Jalankan: node test/29-3-menu-popover-interaksi.mjs (butuh `npm run build -w @works/ui`; MNU293_OUT = folder screenshot).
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

const dataDir = mkdtempSync(join(tmpdir(), "works-mnu293-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(manual, "seed_p9_9a.py"), "--data-dir", dataDir], { stdio: "pipe" });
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
const outDir = process.env.MNU293_OUT ?? join(here, "out", "shots");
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
    await sleep(200);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return writeFileSync(join(outDir, `menu-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    } catch (error) {
      if (attempt >= 3) throw error;
      await sleep(1500);
    }
  }
};
const api = (path, init) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }); return { status: r.status, body: await r.text() }; })()`);
const goto = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await sleep(1500);
};
const KEYS = { Escape: 27, ArrowDown: 40 };
const press = async (key) => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code: key, windowsVirtualKeyCode: KEYS[key] });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: KEYS[key] });
};
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
const mouse = async (x, y, type = "mouseMoved") => page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
const click = async (sel) => { const p = await rect(sel); if (!p) return false; await mouse(p.x, p.y); await mouse(p.x, p.y, "mousePressed"); await mouse(p.x, p.y, "mouseReleased"); return true; };
const closeAll = async () => { await press("Escape"); await sleep(300); };
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);
  check("backend menjawab", !!(await waitFor(async () => (await api("/api/inbox")).status === 200, 120_000)));
  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    for (const width of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      // Select: popover nada menu.
      await goto("#/settings?section=chat");
      await sleep(800);
      await ev(`(document.querySelector('button[role="combobox"]:not(:disabled)')?.setAttribute("data-t","sel"))`);
      const opened = await click('[data-t="sel"]');
      check(`select ${theme} ${width}: daftar terbuka`, opened && !!(await waitFor(() => ev(`!!document.querySelector('[role="listbox"]')`))));
      await shot(`select-${theme}-${width}`);
      check(`select ${theme} ${width}: nada menu`, await ev(`document.querySelector('[data-tone="menu"]') !== null`));
      await closeAll();
      // Menu ⋯ / tombol aria-haspopup=menu di halaman chat.
      await goto("#/chat");
      await sleep(1200);
      await ev(`([...document.querySelectorAll('button[aria-haspopup="menu"]:not(:disabled)')].find((b) => b.offsetWidth > 0 && b.getBoundingClientRect().right <= innerWidth)?.setAttribute("data-t","mn"))`);
      await ev(`document.querySelector('[data-t="mn"]')?.focus()`);
      await press("ArrowDown");
      const mopen = true;
      check(`menu ${theme} ${width}: terbuka`, mopen && !!(await waitFor(() => ev(`!!document.querySelector('[role="menu"]')`))));
      await shot(`menu-${theme}-${width}`);
      check(`menu ${theme} ${width}: tema terpasang`, (await ev(`document.documentElement.dataset.theme`)) === theme);
      check(`menu ${theme} ${width}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
      await closeAll();
      // Tooltip terbalik: hover tombol ber-aria-label.
      await ev(`([...document.querySelectorAll('button[aria-label]')].find((b) => b.offsetWidth > 0 && b.getBoundingClientRect().top >= 0 && b.getBoundingClientRect().right <= innerWidth && !b.hasAttribute("aria-haspopup"))?.setAttribute("data-t","tp"))`);
      const p = await rect('[data-t="tp"]');
      if (p) { await mouse(p.x - 30, p.y + 40); await mouse(p.x, p.y); }
      const tip = await waitFor(() => ev(`(() => { const t = document.querySelector('[role="tooltip"]'); if (!t) return null; const c = t.parentElement; const s = getComputedStyle(c); return { bg: s.backgroundColor, fg: s.color }; })()`), 5000);
      await shot(`tooltip-${theme}-${width}`);
      check(`tooltip ${theme} ${width}: tampil`, !!tip, tip ? JSON.stringify(tip) : "");
      if (tip) check(`tooltip ${theme} ${width}: terbalik (bg ≠ latar halaman)`, tip.bg !== (await ev(`getComputedStyle(document.body).backgroundColor`)));
    }
  }
  // Keyboard menu (terang 1280).
  await ev(`(localStorage.setItem("works.theme", "light"), window.works.desktop.setTheme("light"))`);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await goto("#/chat");
  await sleep(1200);
  await ev(`([...document.querySelectorAll('button[aria-haspopup="menu"]:not(:disabled)')].find((b) => b.offsetWidth > 0 && b.getBoundingClientRect().right <= innerWidth)?.setAttribute("data-t","mk"))`);
  await ev(`document.querySelector('[data-t="mk"]')?.focus()`);
  await press("ArrowDown");
  check("Menu: ArrowDown membuka dan memfokus item", !!(await waitFor(() => ev(`document.activeElement?.getAttribute("role") === "menuitem"`))));
  await press("ArrowDown");
  await press("Escape");
  check("Menu: Escape menutup dan fokus kembali ke pemicu", !!(await waitFor(() => ev(`!document.querySelector('[role="menu"]') && document.activeElement === document.querySelector('[data-t="mk"]')`))));
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} GAGAL dari ${results.length}` : `\nSemua ${results.length} pemeriksaan OK`);
process.exit(failed.length ? 1 : 0);
