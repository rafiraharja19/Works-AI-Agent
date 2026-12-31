/** Bukti Electron nyata Fase 34.17d: menu ⋮, close panel, drop seluruh panel + blur, garis pemisah, drag Recents. */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "34-17d");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-34-17d-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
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
    await sleep(120);
  }
  return null;
}
async function mouseClick(selector) {
  const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
}
const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
const domShot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
const keyEsc = async () => { for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 }); };
const noHScroll = () => ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth && document.body.scrollWidth <= document.body.clientWidth`);

const mk = (id, title) => ({ id, kind: "chat", title, isPinned: false, color: null, status: "idle", providerId: "anthropic" });
function layoutModel() {
  const leaf = (groupId) => ({ type: "leaf", groupId });
  const group = (id, tabs) => ({ id, tabs, activeTabId: tabs[0].id, recentTabIds: tabs.map((t) => t.id) });
  return {
    version: 1,
    root: { type: "split", direction: "horizontal", ratios: [0.34, 0.33, 0.33], children: [leaf("g0"), leaf("g1"), leaf("g2")] },
    groups: {
      g0: group("g0", [mk("tab-a", "Chat A")]),
      g1: group("g1", [mk("tab-b", "Chat B"), mk("tab-b2", "Chat B2")]),
      g2: group("g2", [mk("tab-c", "Chat C")]),
    },
    activeGroupId: "g0",
    preset: "custom",
    filledGroupId: null,
  };
}
async function open(theme) {
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.removeItem("works.workspaceLayout.v1:umum"), // or the next theme reads the previous run's saved layout, not the seed below
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layoutModel()))}),
    (window.__worksReloading = true, location.hash = "#/chat")
  )`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(600);
}
const paneTabs = (g) => ev(`[...document.querySelectorAll('[data-workspace-pane="${g}"] [data-tab-id]')].map((e) => e.getAttribute("data-tab-id"))`);
const paneCount = () => ev(`document.querySelectorAll("[data-workspace-pane]").length`);
// Drag HTML5 sintetis (CDP tidak mensimulasikan drag OS): satu DataTransfer dipakai dari dragstart sampai drop.
const dnd = (sel, type, atCenterOf) => ev(`(() => {
  const el = document.querySelector(${JSON.stringify(sel)});
  if (!el) return false;
  window.__dt ??= new DataTransfer();
  const r = (document.querySelector(${JSON.stringify(atCenterOf ?? sel)}) ?? el).getBoundingClientRect();
  el.dispatchEvent(new DragEvent(${JSON.stringify(type)}, { bubbles: true, cancelable: true, dataTransfer: window.__dt, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 }));
  if (${JSON.stringify(type)} === "drop" || ${JSON.stringify(type)} === "dragend") window.__dt = null;
  return true;
})()`);
const pane = (g) => `[data-workspace-pane="${g}"]`;
const tabDrag = (id) => `[data-tab-id="${id}"] [draggable="true"], [data-tab-id="${id}"][draggable="true"]`;
const sepColor = () => ev(`(() => { const r = document.querySelector("[data-workspace-resizer]"); const cs = getComputedStyle(r); return { bg: cs.backgroundColor, w: r.getBoundingClientRect().width }; })()`);

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") runtimeErrors.push(params?.exceptionDetails?.text || "exception");
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  for (const theme of ["light", "dark"]) {
    await open(theme);
    check(`[${theme}] data-theme`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    check(`[${theme}] 3 panel`, (await paneCount()) === 3);

    // 4. garis pemisah: 1px, hitam (terang) / putih (gelap), opasitas ~12%
    const sep = await sepColor();
    // Chromium dapat melaporkan rgba(...) atau oklab(L a b / alpha); L (0..1) = kecerahan.
    const ok = /oklab\(([\d.]+) [-\d.]+ [-\d.]+(?: \/ ([\d.]+))?\)/.exec(sep.bg);
    const rg = /rgba?\((\d+), (\d+), (\d+)(?:, ([\d.]+))?\)/.exec(sep.bg);
    const lum = ok ? Number(ok[1]) * 255 : rg ? (Number(rg[1]) + Number(rg[2]) + Number(rg[3])) / 3 : 128;
    const a = ok ? (ok[2] === undefined ? 1 : Number(ok[2])) : rg ? (rg[4] === undefined ? 1 : Number(rg[4])) : 1;
    check(`[${theme}] pemisah 1px`, sep.w === 1, `${sep.w}px`);
    check(`[${theme}] pemisah ${theme === "dark" ? "putih" : "hitam"} opasitas 10-12%`, a >= 0.09 && a <= 0.13 && (theme === "dark" ? lum > 200 : lum < 60), sep.bg);
    await domShot(`1-pemisah-${theme}`);

    // 1. menu ⋮
    check(`[${theme}] tombol ⋮ (Panel menu) ada, Maximize lama hilang`, (await has('[data-pane-menu="g1"]')) && !(await has('button[aria-label="Fill pane"]')));
    await mouseClick('[data-pane-menu="g1"]');
    check(`[${theme}] menu punya Fill panel dan Close panel`, await waitFor(() => ev(`!!document.querySelector('[data-pane-fill-toggle="g1"]') && !!document.querySelector('[data-pane-close="g1"]') && /Fill panel/.test(document.querySelector('[data-pane-fill-toggle="g1"]').textContent) && /Close panel/.test(document.querySelector('[data-pane-close="g1"]').textContent)`), 5_000));
    await domShot(`2-menu-${theme}`);
    await keyEsc();
    await sleep(300);

    // 3. drop tab di seluruh panel (badan panel, bukan bilah tab) + blur
    await dnd(tabDrag("tab-b2"), "dragstart");
    await dnd(pane("g2"), "dragover");
    check(`[${theme}] panel tujuan buram selama drag`, await waitFor(() => has(`${pane("g2")} [data-pane-drop-blur]`), 4_000));
    check(`[${theme}] backdrop blur aktif`, await ev(`getComputedStyle(document.querySelector('${pane("g2")} [data-pane-drop-blur]')).backdropFilter.includes("blur")`));
    await domShot(`3-drop-blur-${theme}`);
    await dnd(pane("g2"), "drop");
    await dnd(tabDrag("tab-b2"), "dragend");
    check(`[${theme}] tab pindah ke panel tujuan dan blur hilang`, (await waitFor(async () => (await paneTabs("g2")).includes("tab-b2"), 4_000)) && !(await has("[data-pane-drop-blur]")));

    // 5. drag baris Recents ke panel
    const recent = await ev(`document.querySelector("[data-recent-chat]")?.getAttribute("data-recent-chat") ?? null`);
    check(`[${theme}] ada baris Recents draggable`, recent && (await ev(`document.querySelector("[data-recent-chat]").draggable === true`)), String(recent));
    if (recent) {
      await dnd("[data-recent-chat]", "dragstart");
      await dnd(pane("g0"), "dragover");
      check(`[${theme}] panel buram saat baris Recents di-drag`, await waitFor(() => has(`${pane("g0")} [data-pane-drop-blur]`), 4_000));
      await domShot(`4-recents-drag-${theme}`);
      await dnd(pane("g0"), "drop");
      await dnd("[data-recent-chat]", "dragend");
      check(`[${theme}] chat Recents terbuka di panel tujuan`, await waitFor(async () => (await paneTabs("g0")).length === 2, 5_000), JSON.stringify(await paneTabs("g0")));
    }

    // 2. Close panel: tab pindah ke panel pertama, layout dirapatkan
    const before = await paneTabs("g1");
    await mouseClick('[data-pane-menu="g1"]');
    await waitFor(() => has('[data-pane-close="g1"]'), 5_000);
    await mouseClick('[data-pane-close="g1"]');
    check(`[${theme}] panel ditutup (2 panel tersisa)`, await waitFor(async () => (await paneCount()) === 2, 5_000));
    const g0 = await paneTabs("g0");
    check(`[${theme}] tab panel tertutup pindah ke panel pertama`, before.every((id) => g0.includes(id)), JSON.stringify(g0));
    await domShot(`5-sesudah-tutup-${theme}`);
    for (const [w, h] of [[1280, 800], [720, 800], [720, 600]]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      check(`[${theme}] tanpa scroll horizontal ${w}x${h}`, await noHScroll());
    }
  }
  check("tidak ada runtime error", runtimeErrors.length === 0, runtimeErrors.slice(0, 3).join(" | "));
} catch (error) {
  check("skrip tanpa exception", false, String(error?.stack ?? error).slice(0, 400));
} finally {
  killProcessTree(electron);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
