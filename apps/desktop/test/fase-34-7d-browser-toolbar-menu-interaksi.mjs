/**
 * Fase 34.7d: toolbar alamat + menu ⋯ meniru Orca (urutan, pemisah, item nonaktif berlabel, pintasan, submenu). Electron nyata, WORKS_DATA_DIR sementara.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectBrowser, connectPage, freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-7d-browser-toolbar-menu");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-7d-"));
const saveDir = mkdtempSync(join(tmpdir(), "works-fase-34-7d-save-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

// --- halaman uji lokal ------------------------------------------------------------------------------------------------------------
const PAGE = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Works test page</title><body style="font:16px system-ui;padding:24px"><h1>Works test page</h1><p>Local page used by the interaction script.</p><a id="dl" href="/dl">download</a><p>Find me: needle one, needle two, needle three.</p><script src="/sub.js"></script></body>`;
function startServer(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}
let subHits = 0;
const main = await startServer((req, res) => {
  if (req.url === "/dl") {
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename*=UTF-8''..%5Cinvoice.pdf.exe` });
    return res.end("MZ-not-really");
  }
  if (req.url === "/dl-con") {
    res.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Disposition": `attachment; filename="CON.txt"` });
    return res.end("x");
  }
  if (req.url === "/redir-file") {
    res.writeHead(302, { Location: "file:///C:/Windows/win.ini" });
    return res.end();
  }
  if (req.url === "/sub.js") {
    subHits += 1;
    res.writeHead(200, { "Content-Type": "text/javascript", "Cache-Control": "public, max-age=3600" });
    return res.end("window.__sub = 1;");
  }
  if (req.url === "/set") {
    res.writeHead(200, { "Content-Type": "text/html", "Set-Cookie": "sid=abc; Max-Age=3600; Path=/" });
    return res.end("<title>Cookie page</title>cookie set");
  }
  if (req.url === "/slow") return setTimeout(() => (res.writeHead(200, { "Content-Type": "text/html" }), res.end("<title>Slow page</title>slow")), 6000);
  if (req.url === "/popup") return (res.writeHead(200, { "Content-Type": "text/html" }), res.end("<title>Popup page</title>popup"));
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end(PAGE);
});
const control = await startServer((_req, res) => (res.writeHead(200, { "Content-Type": "text/plain" }), res.end("control")));
const TEST_URL = `http://127.0.0.1:${main.port}/`;

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_SAVE_DIALOG: saveDir };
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
const wake = async () => { await waitFor(() => click(`document.querySelector('[data-workspace-dormant="browser"] button')`), 8_000); await sleep(600); };
async function mouseClick(selector) {
  const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
}
const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);

/** Tangkapan layar jendela utama termasuk WebContentsView native (Page.captureScreenshot tidak memuatnya). */
function screenShot(name) {
  const file = join(outDir, `${name}.png`);
  // PrintWindow tidak memuat WebContentsView (komposisi GPU), jadi pakai tangkapan layar dengan DPI-aware + jendela dijadikan TOPMOST agar hanya isi jendela Works yang terambil.
  const script = `Add-Type -AssemblyName System.Drawing; Add-Type -Namespace W -Name R -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f); public struct RECT { public int L, T, R, B; }';
[void][W.R]::SetProcessDPIAware(); $p = Get-Process -Id ${electron.pid}; $h = $p.MainWindowHandle; [void][W.R]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 3); [void][W.R]::SetForegroundWindow($h); Start-Sleep -Milliseconds 500; $r = New-Object W.R+RECT; [void][W.R]::GetWindowRect($h, [ref]$r);
$w = $r.R - $r.L - 16; $hgt = $r.B - $r.T - 8; $bmp = New-Object System.Drawing.Bitmap $w, $hgt; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($r.L + 8, $r.T, 0, 0, $bmp.Size); $bmp.Save('${file.replaceAll("\\", "\\\\")}'); $g.Dispose(); $bmp.Dispose(); [void][W.R]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 3)`;
  try {
    execFileSync("powershell", ["-NoProfile", "-Command", script], { stdio: "pipe" });
  } catch (error) {
    console.log("tangkapan layar gagal:", String(error?.message ?? error).slice(0, 200));
  }
}
const domShot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

function tabsOf(extra = []) {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const main = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic" };
  return { home, main, extra };
}
function layoutModel({ split = false, browsers = [] }) {
  const { home, main: chat } = tabsOf();
  const bt = browsers.map(({ id, url, dormant = false, title = "Works browser" }) => ({ id, kind: "browser", title, url, isPinned: false, color: null, status: "idle", dormant }));
  const last = bt.at(-1)?.id;
  if (split) {
    return {
      version: 1,
      root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
      groups: {
        g0: { id: "g0", tabs: [home, chat], activeTabId: "tab-main", recentTabIds: ["tab-home", "tab-main"] },
        g1: { id: "g1", tabs: bt, activeTabId: last, recentTabIds: bt.map((t) => t.id) },
      },
      activeGroupId: "g1",
      preset: "2x1",
      filledGroupId: null,
    };
  }
  return {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: { g0: { id: "g0", tabs: [home, chat, ...bt], activeTabId: last ?? "tab-main", recentTabIds: ["tab-home", "tab-main", ...bt.map((t) => t.id)] } },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };
}
async function open({ theme, layout, width = 1280 }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layout))}),
    (window.__worksReloading = true, location.hash = "#/chat")
  )`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(500);
}
const viewState = (tabId) => ev(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(tabId)} }).catch(() => null)`);
const rendererCount = async () => {
  const browser = await connectBrowser(port);
  try {
    return (await browser.send("SystemInfo.getProcessInfo")).processInfo.filter((p) => p.type === "renderer").length;
  } finally {
    browser.close();
  }
};
const viewTarget = async (urlIncludes) => {
  const found = await waitFor(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.type === "page" && t.url.includes(urlIncludes)), 15_000);
  return found ? connectPage(port, { urlIncludes }) : null;
};
const targetsSummary = async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === "page").map((t) => t.url.split("?")[0]);
const ads = (file) => {
  try {
    return execFileSync("powershell", ["-NoProfile", "-Command", `Get-Content -LiteralPath '${file.replaceAll("'", "''")}' -Stream Zone.Identifier -Raw`], { encoding: "utf8" });
  } catch {
    return null;
  }
};

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") runtimeErrors.push(params?.exceptionDetails?.text || "exception");
    else if (method === "Runtime.consoleAPICalled" && params?.type === "error") {
      const text = (params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
      if (!/favicon|404|409|net::ERR|Failed to load resource/i.test(text)) runtimeErrors.push(text);
    }
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const apiBase = await ev(`window.works.apiBase`);
  const backendPort = Number(new URL(apiBase).port);
  const baseRenderers = await rendererCount();

  const historyFile = () => {
    const walk = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(dir, e.name)) : e.name === "history.json" ? [join(dir, e.name)] : []));
    try { return walk(dataDir)[0] ?? null; } catch { return null; }
  };
  const readHistory = () => { const f = historyFile(); if (!f) return null; try { const j = JSON.parse(readFileSync(f, "utf8")); return Array.isArray(j) ? j : (j.entries ?? []); } catch { return null; } };
  const key = (k, mods = 0, code = k) => async () => {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...(k === "Enter" ? { text: "\r" } : {}), key: k, code, modifiers: mods, windowsVirtualKeyCode: k === "Enter" ? 13 : k === "Escape" ? 27 : k.length === 1 ? k.toUpperCase().charCodeAt(0) : 123 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, modifiers: mods });
  };
  async function visit(url) {
    await ev(`document.querySelector('[aria-label="Address"]')?.focus()`);
    await ev(`document.querySelector('[aria-label="Address"]')?.select?.()`);
    await page.send("Input.insertText", { text: url });
    await key("Enter")();
  }
  const evView = (vp, expr) => vp.evaluate(expr);
  const openMenu = async () => { await mouseClick("[data-browser-menu]"); return waitFor(() => has('[role="menu"]'), 5_000); };
  const menuItem = (label) => mouseClick(`[role="menu"] [role="menuitem"][aria-label="${label}"], [role="menu"] [role="menuitem"]:is(:scope)`).catch(() => {});
  const clickByText = async (text) => {
    const ok = await ev(`(() => { const el = [...document.querySelectorAll('[role="menuitem"],[role="menuitemcheckbox"],[role="menuitemradio"]')].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (!ok) return false;
    for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: ok.x, y: ok.y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
    return true;
  };


  const hasView = async (id) => Boolean((await viewState(id))?.url);
  const soonLabels = ["Import browser data…", "Profile", "Grab page element", "Draw on screenshot", "Fit to width", "Extensions"];
  const hover = async (text) => {
    const at = await ev(`(() => { const el = [...document.querySelectorAll('[role="menuitem"]')].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)})); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    if (at) await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: at.x, y: at.y, button: "none", buttons: 0 });
    return Boolean(at);
  };
  const openSub = async (text, probe) => {
    for (let i = 0; i < 3; i++) {
      await hover(text); await sleep(500);
      if (await waitFor(() => ev(probe), 1_200)) return true;
      await key("ArrowRight")(); await sleep(300);
      if (await waitFor(() => ev(probe), 1_200)) return true;
    }
    return false;
  };
  const closeMenu = async () => { await key("Escape")(); await waitFor(async () => !(await has('[role="menu"]')), 4_000); await sleep(250); };

  for (const theme of ["light", "dark"]) {
    // (a3) tanpa halaman: nav nonaktif, ⋯ ada, item butuh view nonaktif
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-b2", url: "works://new-tab" }] }) });
    check(`[${theme}] data-theme berubah`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    await wake();
    await waitFor(() => has('[data-browser-toolbar]'), 15_000);
    const idle = await ev(`(() => { const q = (n) => document.querySelector('[data-browser-toolbar] button[aria-label="' + n + '"]'); return { back: q("Back")?.disabled, fwd: q("Forward")?.disabled, rel: q("Reload")?.disabled, grab: document.querySelector("[data-browser-grab]")?.disabled, menu: !!document.querySelector("[data-browser-menu]"), globe: !!document.querySelector('[data-browser-address] svg:not([role])'), ph: document.querySelector('[aria-label="Address"]')?.placeholder }; })()`);
    check(`[${theme}] tanpa halaman: Back/Forward/Reload nonaktif, Grab nonaktif, ⋯ ada, ikon globe`, idle.back && idle.fwd && idle.rel && idle.grab && idle.menu && idle.globe, JSON.stringify(idle));
    check(`[${theme}] placeholder kolom alamat`, idle.ph === "Enter a web address");
    await domShot(`a3-toolbar-disabled-${theme}`);
    await mouseClick("[data-browser-menu]");
    check(`[${theme}] menu ⋯ terbuka tanpa halaman`, await waitFor(() => has('[role="menu"]'), 5_000));
    const offState = await ev(`(() => { const find = (t) => [...document.querySelectorAll('[role="menuitem"]')].find((e) => e.textContent.trim().startsWith(t)); return { find: find("Find on page")?.getAttribute("aria-disabled"), hr: find("Hard reload")?.getAttribute("aria-disabled"), hist: find("History")?.getAttribute("aria-disabled"), set: find("Browser settings")?.getAttribute("aria-disabled") }; })()`);
    check(`[${theme}] tanpa halaman: item butuh view aria-disabled, History/Settings aktif`, offState.find === "true" && offState.hr === "true" && offState.hist === null && offState.set === null, JSON.stringify(offState));
    await closeMenu();

    // (a1) halaman termuat: toolbar normal
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-b1", url: TEST_URL }] }) });
    await wake();
    await waitFor(() => hasView("tab-b1"), 15_000);
    const vp = await viewTarget(`127.0.0.1:${main.port}`);
    await waitFor(() => has('[data-browser-toolbar] button[aria-label="Reload"]'), 10_000);
    await sleep(600);
    const norm = await ev(`(() => { const q = (n) => document.querySelector('[data-browser-toolbar] button[aria-label="' + n + '"]'); return { rel: q("Reload") && !q("Reload").disabled, grab: document.querySelector("[data-browser-grab]")?.disabled, warn: !!document.querySelector('[aria-label="Not secure (http)"]'), val: document.querySelector('[aria-label="Address"]')?.value }; })()`);
    check(`[${theme}] halaman termuat: Reload aktif, Grab tetap nonaktif, alamat terisi`, norm.rel && norm.grab && norm.val.startsWith("http://127.0.0.1"), JSON.stringify(norm));
    const sizes = await ev(`(() => { const r = (s) => document.querySelector(s)?.getBoundingClientRect(); const b = r('[data-browser-toolbar] button[aria-label="Back"]'); const a = r("[data-browser-address]"); return { back: b && Math.round(b.width), addrH: a && Math.round(a.height) }; })()`);
    check(`[${theme}] ukuran: tombol 28 px, kolom alamat 32 px`, sizes.back === 28 && sizes.addrH === 32, JSON.stringify(sizes));
    await domShot(`a1-toolbar-normal-${theme}`);

    // fokus kolom alamat
    await ev(`document.querySelector('[aria-label="Address"]').focus()`);
    await sleep(200);
    await domShot(`a4-toolbar-focus-${theme}`);
    await ev(`document.activeElement.blur()`);

    // ⋯ via keyboard (fokus + Enter) dan urutan menu
    await ev(`document.querySelector("[data-browser-menu]").focus()`);
    await key("Enter")();
    check(`[${theme}] ⋯ terbuka via keyboard`, await waitFor(() => has('[role="menu"]'), 5_000));
    check(`[${theme}] menu tidak tertutup view (view disembunyikan)`, await waitFor(async () => (await viewState("tab-b1"))?.visible === false, 5_000));
    const order = await ev(`[...document.querySelectorAll('[role="menu"] > [role="menuitem"], [role="menu"] > [role="separator"]')].map((e) => e.getAttribute("role") === "separator" ? "|" : e.textContent.trim().replace(/(Ctrl\\+.*|F12|ADR 34\\.13|Phase 34\\.\\d+|Not supported|Later|\\d+%.*)$/, "").trim()).join(",")`);
    const expectOrder = "Import browser data…,Profile,|,Grab page element,Draw on screenshot,|,Find on page,Zoom,Fit to width,Viewport size,Appearance,|,Hard reload,Open browser devtools,Open in default browser,|,Extensions,|,History,Browser settings…";
    check(`[${theme}] urutan + pemisah menu mengikuti Orca`, order.startsWith(expectOrder.slice(0, 40)) && order.replace(/\s+/g, " ").includes("Find on page,Zoom") && (order.match(/\|/g) || []).length === 5, order);
    const shortcuts = await ev(`[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].map((e) => e.textContent).join("~")`);
    for (const s of ["Ctrl+F", "Ctrl+Shift+R", "F12", "Ctrl+H"]) check(`[${theme}] pintasan ${s} tampil`, shortcuts.includes(s));
    const soonState = await ev(`${JSON.stringify(soonLabels)}.map((l) => { const e = document.querySelector('[data-browser-soon="' + l + '"]'); return !!e && e.getAttribute("aria-disabled") === "true" && !!e.querySelector("[data-browser-soon-label]")?.textContent; })`);
    check(`[${theme}] 6 item nonaktif berlabel (aria-disabled + label fase)`, soonState.every(Boolean), JSON.stringify(soonState));
    await screenShot(`b-menu-${theme}`);

    // (d) hover item nonaktif; klik tidak menjalankan apa pun
    const before = await viewState("tab-b1");
    await hover("Grab page element");
    await sleep(200);
    await screenShot(`d-disabled-hover-${theme}`);
    await clickByText("Grab page element"); await clickByText("Import browser data"); await clickByText("Fit to width"); await clickByText("Draw on screenshot");
    await sleep(500);
    const after = await viewState("tab-b1");
    check(`[${theme}] klik item nonaktif tidak menjalankan apa pun`, after.zoom === before.zoom && after.url === before.url && !(await has("[data-browser-find]")) && !(await has('[role="dialog"]')));

    // (c) submenu Viewport size + Appearance
    check(`[${theme}] submenu Viewport size terbuka`, await openSub("Viewport size", `document.querySelectorAll('[role="menuitemradio"]').length >= 4`));
    await screenShot(`c1-viewport-${theme}`);
    check(`[${theme}] submenu Appearance terbuka`, await openSub("Appearance", `[...document.querySelectorAll('[role="menuitemradio"]')].some((e) => e.textContent.includes("Follow theme"))`));
    await screenShot(`c2-appearance-${theme}`);
    await closeMenu();
    if (await has('[role="menu"]')) await closeMenu();

    // item aktif: zoom (− + reset), viewport, hard reload, history, settings
    await mouseClick("[data-browser-menu]"); await waitFor(() => has('[role="menu"]'), 5_000);
    const w0 = await evView(vp, "innerWidth");
    await mouseClick("[data-browser-zoom] [aria-label='Zoom in']");
    await waitFor(async () => (await evView(vp, "innerWidth")) < w0, 4_000);
    const z1 = (await viewState("tab-b1"))?.zoom;
    check(`[${theme}] Zoom + mengubah zoom`, z1 > 1, String(z1));
    check(`[${theme}] menu tetap terbuka setelah zoom`, await has('[role="menu"]'));
    await mouseClick("[data-browser-zoom] [aria-label='Reset zoom to 100%']");
    await waitFor(async () => (await viewState("tab-b1"))?.zoom === 1, 4_000);
    check(`[${theme}] reset zoom kembali 100%`, (await viewState("tab-b1"))?.zoom === 1);
    for (let i = 0; i < 3 && (await evView(vp, "innerWidth")) !== 390; i++) {
      if (!(await has('[role="menu"]'))) { await mouseClick("[data-browser-menu]"); await waitFor(() => has('[role="menu"]'), 5_000); }
      await clickByText("Viewport size"); await sleep(500); await clickByText("Mobile"); await waitFor(async () => (await evView(vp, "innerWidth")) === 390, 3_000);
    }
    check(`[${theme}] viewport Mobile → innerWidth 390`, (await evView(vp, "innerWidth")) === 390, String(await evView(vp, "innerWidth")));
    await ev(`window.works.desktop.browser.viewport({ tabId: "tab-b1", preset: "responsive" })`); await sleep(500);

    const hits0 = subHits;
    await waitFor(async () => !(await has('[role="menu"]')), 3_000);
    await mouseClick("[data-browser-menu]"); await waitFor(() => has('[role="menu"]'), 5_000);
    await clickByText("Hard reload"); await waitFor(() => subHits > hits0, 4_000);
    if (subHits === hits0) { await mouseClick("[data-browser-menu]"); await waitFor(() => has('[role="menu"]'), 5_000); await clickByText("Hard reload"); await waitFor(() => subHits > hits0, 4_000); }
    check(`[${theme}] item Hard reload memuat ulang subresource`, subHits > hits0, `${hits0} → ${subHits}`);

    await mouseClick("[data-browser-menu]"); await waitFor(() => has('[role="menu"]'), 5_000);
    await clickByText("History");
    check(`[${theme}] item History membuka panel`, await waitFor(() => has("[data-browser-history]"), 5_000));
    await key("Escape")(); await sleep(400);

    for (let i = 0; i < 3 && !(await has('[role="menu"]')); i++) { await mouseClick("[data-browser-menu]"); await waitFor(() => has('[role="menu"]'), 3_000); }
    await clickByText("Open browser devtools");
    check(`[${theme}] item DevTools membuka DevTools`, Boolean(await waitFor(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.url.startsWith("devtools://")), 10_000)));

    // pintasan tidak berubah
    await ev(`window.focus()`);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "f", code: "KeyF", modifiers: 2, windowsVirtualKeyCode: 70 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "f", code: "KeyF", modifiers: 2 });
    check(`[${theme}] Ctrl+F membuka find bar`, await waitFor(() => has("[data-browser-find]"), 5_000));
    await key("Escape")();

    // (a2) memuat: Stop menggantikan Reload
    await visit(`http://127.0.0.1:${main.port}/slow`);
    check(`[${theme}] memuat: tombol Stop tampil`, await waitFor(() => has("[data-browser-loading]"), 4_000));
    await domShot(`a2-toolbar-loading-${theme}`);
    await waitFor(async () => !(await has("[data-browser-loading]")), 12_000);

    // Browser settings… membuka Settings > Browser & vault
    await mouseClick("[data-browser-menu]"); await waitFor(() => has('[role="menu"]'), 5_000);
    await clickByText("Browser settings");
    check(`[${theme}] Browser settings… membuka Settings (section browser)`, await waitFor(() => ev(`location.hash.includes("settings") && location.hash.includes("browser")`), 6_000), await ev(`location.hash`));
    await ev(`window.works.desktop.browser.destroy?.({ tabId: "tab-b1" })`).catch(() => {});
  }

  await sleep(1500);
  const finalRenderers = await rendererCount();
  check("tidak ada renderer yatim", finalRenderers <= baseRenderers + 2, `base=${baseRenderers} akhir=${finalRenderers}`);
  check("tidak ada runtime error", runtimeErrors.length === 0, runtimeErrors.slice(0, 3).join(" | "));
} catch (error) {
  check("skrip tanpa exception", false, String(error?.stack ?? error).slice(0, 400));
} finally {
  killProcessTree(electron);
  main.server.close();
  control.server.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
