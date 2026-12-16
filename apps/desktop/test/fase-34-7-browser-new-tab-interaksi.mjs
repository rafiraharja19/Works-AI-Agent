/**
 * Fase 34.7: halaman tab baru, riwayat, menu ⋯ (find/zoom/viewport/appearance/hard reload/DevTools), Clear browsing data. Electron nyata, WORKS_DATA_DIR sementara.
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-7-browser-new-tab");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-7-"));
const saveDir = mkdtempSync(join(tmpdir(), "works-fase-34-7-save-"));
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

  for (const theme of ["light", "dark"]) {
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-b1", url: "works://new-tab" }] }) });
    check(`[${theme}] data-theme + latar berubah`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));

    await wake();
    // (a) halaman tab baru
    const ntp = await waitFor(() => has('[data-new-tab-page="tab-b1"]'), 15_000);
    check(`[${theme}] halaman tab baru tampil tanpa view native`, ntp && !(await viewState("tab-b1"))?.url);
    const ntpText = await ev(`document.querySelector('[data-new-tab-page]')?.innerText ?? ""`);
    for (const s of ["This workspace", "Suggested web", "Clear browsing data", "Import browser data"]) check(`[${theme}] seksi "${s}"`, ntpText.includes(s));
    check(`[${theme}] Import browser data disabled`, await ev(`[...document.querySelectorAll('[data-new-tab-page] button')].some((b) => b.disabled && /34\\.10/.test(b.getAttribute("aria-label") ?? ""))`));
    await screenShot(`a-new-tab-${theme}`);

    // kunjungi URL lewat input alamat nyata (query/fragment harus dibuang dari riwayat)
    await visit(`${TEST_URL}?token=abc#frag`);
    const vp = await viewTarget(`127.0.0.1:${main.port}`);
    check(`[${theme}] view terbuka setelah kunjungan`, Boolean(vp));
    if (!vp) continue;
    await sleep(900);
    const hist = readHistory() ?? [];
    check(`[${theme}] riwayat tersimpan tanpa query/fragment`, hist.length > 0 && hist.every((h) => !/token|frag|\?|#/.test(h.url)), JSON.stringify(hist.map((h) => h.url)));
    await page.send("Page.reload");
    await waitFor(() => has("[data-workspace-tab-bar]"), 20_000);
    check(`[${theme}] riwayat bertahan setelah reload Works`, (readHistory() ?? []).length > 0);

    // menu ⋯ menyembunyikan view native
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-b1", url: TEST_URL }] }) });
    await wake();
    await waitFor(async () => (await viewState("tab-b1"))?.url, 15_000);
    const vp2 = await viewTarget(`127.0.0.1:${main.port}`);
    check(`[${theme}] menu terbuka`, await openMenu());
    check(`[${theme}] menu tidak tertutup view (view disembunyikan)`, await waitFor(async () => (await viewState("tab-b1"))?.visible === false, 5_000));
    await screenShot(`b-menu-${theme}`);

    // zoom
    const w0 = await evView(vp2, "innerWidth");
    await clickByText("Zoom in").catch(() => {});
    await mouseClick("[data-browser-zoom] [aria-label='Zoom in']").catch(() => {});
    await waitFor(async () => (await evView(vp2, "innerWidth")) < w0, 4_000);
    const z = (await viewState("tab-b1"))?.zoom;
    check(`[${theme}] zoom berubah`, z > 1 && (await evView(vp2, "innerWidth")) < w0, `zoom=${z} w0=${w0} now=${await evView(vp2, "innerWidth")}`);

    // viewport mobile
    await window_escape();
    async function window_escape() { await key("Escape")(); await sleep(300); }
    await openMenu();
    await clickByText("Viewport size");
    await sleep(300);
    await clickByText("Mobile");
    await sleep(700);
    check(`[${theme}] viewport Mobile → innerWidth 390`, (await evView(vp2, "innerWidth")) === 390, String(await evView(vp2, "innerWidth")));
    await screenShot(`f-zoom-viewport-${theme}`);
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-b1", url: TEST_URL }] }) });
    await wake();
    await waitFor(async () => (await viewState("tab-b1"))?.url, 15_000);

    // appearance dark
    const vp3 = await viewTarget(`127.0.0.1:${main.port}`);
    await openMenu(); await clickByText("Appearance"); await sleep(300); await clickByText("Dark"); await sleep(700);
    check(`[${theme}] appearance Dark → prefers-color-scheme dark`, await evView(vp3, `matchMedia('(prefers-color-scheme: dark)').matches`));

    // find
    await ev(`window.focus()`);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "f", code: "KeyF", modifiers: 2, windowsVirtualKeyCode: 70 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "f", code: "KeyF", modifiers: 2 });
    check(`[${theme}] Ctrl+F membuka find bar`, await waitFor(() => has("[data-browser-find]"), 5_000));
    await ev(`document.querySelector('[data-browser-find] input')?.focus()`);
    await page.send("Input.insertText", { text: "needle" });
    await key("Enter")();
    const count = await waitFor(() => ev(`document.querySelector('[data-browser-find-count]')?.textContent || ""`).then((t) => /\d/.test(t) && t), 6_000);
    check(`[${theme}] find menemukan teks`, Boolean(count), String(count));
    await screenShot(`c-find-${theme}`);
    await key("Escape")();

    // hard reload vs reload biasa
    const before = subHits;
    await ev(`window.works.desktop.browser.reload?.({ tabId: "tab-b1" })`).catch(() => {});
    await sleep(900);
    const afterNormal = subHits;
    await ev(`window.works.desktop.browser.hardReload({ tabId: "tab-b1" })`);
    await sleep(1200);
    check(`[${theme}] hard reload mengambil ulang subresource`, subHits > afterNormal && afterNormal === before, `before=${before} normal=${afterNormal} hard=${subHits}`);

    // DevTools: hanya via IPC tepercaya, tanpa window.works
    const t0 = await targetsSummary();
    await vp3.evaluate(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "F12", keyCode: 123, bubbles: true }))`);
    await sleep(700);
    check(`[${theme}] F12 sintetis dari halaman tidak membuka DevTools`, (await targetsSummary()).length === t0.length);
    await ev(`window.works.desktop.browser.devtools({ tabId: "tab-b1" })`);
    const dt = await waitFor(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find((t) => t.url.startsWith("devtools://")), 10_000);
    check(`[${theme}] DevTools terbuka via IPC tepercaya`, Boolean(dt));
    if (dt) {
      const dtPage = await connectPage(port, { urlIncludes: "devtools://" }).catch(() => null);
      if (dtPage) { check(`[${theme}] DevTools tanpa window.works`, (await dtPage.evaluate(`typeof window.works`)) === "undefined"); dtPage.close?.(); }
    }

    // (d) panel History (Ctrl+H)
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "h", code: "KeyH", modifiers: 2, windowsVirtualKeyCode: 72 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "h", code: "KeyH", modifiers: 2 });
    check(`[${theme}] Ctrl+H membuka panel History`, await waitFor(() => has("[data-browser-history]"), 5_000));
    check(`[${theme}] History memuat baris`, await waitFor(() => has("[data-history-row]"), 5_000));
    await screenShot(`d-history-${theme}`);
    await key("Escape")();

    // Clear: cookie hilang, localStorage Works utuh
    await ev(`localStorage.setItem("works.probe", "1")`);
    await ev(`window.works.desktop.browser.open({ tabId: "tab-b1", bounds: { x: 300, y: 150, width: 600, height: 400 }, url: ${JSON.stringify(`http://127.0.0.1:${main.port}/set`)} })`);
    await sleep(900);
    const cookieBefore = await evView(await viewTarget("/set"), "document.cookie");
    const clr = await ev(`window.works.desktop.browser.clearData({ history: true, cookies: true, cache: true })`);
    const histAfterClear = (readHistory() ?? []).length;
    await ev(`window.works.desktop.browser.navigate?.({ tabId: "tab-b1", url: ${JSON.stringify(`http://127.0.0.1:${main.port}/`)} })`).catch(() => {});
    await sleep(900);
    const cookieAfter = await evView(await viewTarget(`127.0.0.1:${main.port}`), "document.cookie");
    check(`[${theme}] Clear menghapus cookie browser`, cookieBefore.includes("sid=") && !cookieAfter.includes("sid="), `${cookieBefore} → ${cookieAfter} ${JSON.stringify(clr)}`);
    check(`[${theme}] Clear mengosongkan riwayat`, histAfterClear === 0, String(histAfterClear));
    check(`[${theme}] Clear tidak menyentuh localStorage Works`, (await ev(`localStorage.getItem("works.probe")`)) === "1");
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-b2", url: "" }] }) });
    await waitFor(() => has('[data-new-tab-page="tab-b2"]'), 15_000);
    await mouseClick("[data-new-tab-page] input[type=checkbox], [data-new-tab-page] [role=checkbox]").catch(() => {});
    await screenShot(`e-clear-${theme}`);
    await ev(`window.works.desktop.browser.destroy?.({ tabId: "tab-b1" })`).catch(() => {});
  }

  await sleep(1500);
  const finalRenderers = await rendererCount();
  check("tidak ada renderer yatim", finalRenderers <= baseRenderers + 1, `base=${baseRenderers} akhir=${finalRenderers}`);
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
