/**
 * Fase 34.15 G-1: dialog Clear browsing data juga menghapus bookmark impor (centang baru) dan riwayat impor. Electron nyata, WORKS_DATA_DIR sementara, server HTTP uji nyata.
 * Hanya proses uji milik skrip ini yang dihentikan.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-15-clear-data");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-15-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });
const browserDir = join(dataDir, "desktop", "browser");
mkdirSync(browserDir, { recursive: true });
const historyPath = join(browserDir, "history.json");
const bookmarksPath = join(browserDir, "bookmarks.json");
const seed = () => {
  writeFileSync(historyPath, JSON.stringify([{ id: "h1", url: "https://docs.example.test/", title: "Docs", at: Date.now() - 60_000 }, { id: "h2", url: "https://old.example.test/", title: "Imported", at: Date.now() - 120_000, imported: true }]));
  writeFileSync(bookmarksPath, JSON.stringify({ folders: [{ id: "f1", name: "Imported", parent: null }], items: [{ url: "https://bm.example.test/", title: "BM", folder: "f1" }] }));
};
seed();
const histCount = () => { try { const j = JSON.parse(readFileSync(historyPath, "utf8")); return (Array.isArray(j) ? j : j.entries ?? []).length; } catch { return -1; } };
const bmCount = () => { try { return JSON.parse(readFileSync(bookmarksPath, "utf8")).items.length; } catch { return -1; } };

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
env.WORKS_TEST_STOP_LOCAL_APP = "1";
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const ev = (expr) => page.evaluate(expr);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
async function waitFor(fn, timeout = 25_000) {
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
const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
async function mouseClick(selector) {
  const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
}

const domShot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

function layoutModel(browsers) {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const chat = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic" };
  const bt = browsers.map(({ id, url }) => ({ id, kind: "browser", title: "Works browser", url, isPinned: false, color: null, status: "idle", dormant: false }));
  return { version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs: [home, chat, ...bt], activeTabId: bt.at(-1)?.id ?? "tab-main", recentTabIds: ["tab-home", "tab-main", ...bt.map((t) => t.id)] } }, activeGroupId: "g0", preset: "1", filledGroupId: null };
}
async function open({ theme, hash = "#/chat", width = 1280 }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layoutModel([{ id: "tab-b1", url: "works://new-tab" }])))}),
    (window.__worksReloading = true, location.hash = ${JSON.stringify(hash)})
  )`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar], [data-settings], main')`), 25_000);
  await sleep(600);
}
const wake = async () => {
  await waitFor(() => ev(`(() => { const b = document.querySelector('[data-workspace-dormant="browser"] button'); if (!b) return false; b.click(); return true; })()`), 8_000);
  await sleep(600);
};
const apiGet = (path) => ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json())`);

const clickLabel = (text) => ev(`[...document.querySelectorAll('[data-browser-clear-data] button, [data-browser-clear-data] label, [data-browser-clear-data] [role=checkbox]')].find((b) => b.innerText?.trim() === ${JSON.stringify(text)} || b.getAttribute('aria-label') === ${JSON.stringify(text)})?.click()`);
const boxes = () => ev(`document.querySelectorAll('[data-browser-clear-data] [role=checkbox], [data-browser-clear-data] input[type=checkbox]').length`);
try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  for (const theme of ["light", "dark"]) {
    seed();
    await open({ theme });
    await wake();
    await waitFor(() => has("[data-browser-menu]"), 15_000);
    await mouseClick("[data-browser-menu]");
    await waitFor(() => has("[data-browser-menu-clear]"), 5_000);
    await mouseClick("[data-browser-menu-clear]");
    check(`[${theme}] dialog terbuka`, await waitFor(() => has("[data-browser-clear-data]"), 5_000));
    check(`[${theme}] ada 4 centang`, (await boxes()) === 4, `n=${await boxes()}`);
    check(`[${theme}] tema benar`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)} || document.documentElement.classList.contains(${JSON.stringify(theme)})`));
    await clickLabel("Imported bookmarks");
    await sleep(300);
    await domShot(`dialog-${theme}`);
    await ev(`[...document.querySelectorAll('[data-browser-clear-data] button')].find((b) => b.innerText.trim() === 'Clear')?.click()`);
    check(`[${theme}] done`, await waitFor(() => has("[data-clear-done]"), 8_000));
    check(`[${theme}] riwayat (termasuk impor) dan bookmark impor terhapus`, await waitFor(() => histCount() === 0 && bmCount() === 0, 8_000), `h=${histCount()} b=${bmCount()}`);
  }
} catch (error) {
  check("skrip tanpa exception", false, String(error?.stack ?? error).slice(0, 400));
} finally {
  killProcessTree(electron);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
