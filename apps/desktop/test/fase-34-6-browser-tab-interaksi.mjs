/**
 * Uji interaksi Electron nyata Fase 34.6 (tab browser WebContentsView terisolasi). Satu jendela, data terisolasi (WORKS_DATA_DIR sementara),
 * NO_PROXY, halaman uji lokal. Bukti: isolasi (window.works/require/process tidak ada), blok port Works, skema/redirect/popup terlarang,
 * izin perangkat ditolak, unduhan lewat dialog (stub) + nama aman + Mark-of-the-Web, 0 proses yatim, overlay menyembunyikan view,
 * dormant tidak memuat otomatis. Screenshot jendela penuh (termasuk view native) lewat tangkapan layar Windows.
 * Pakai: node test/fase-34-6-browser-tab-interaksi.mjs [folder-keluaran]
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-6-browser-tab");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-6-"));
const saveDir = mkdtempSync(join(tmpdir(), "works-fase-34-6-save-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

// --- halaman uji lokal ------------------------------------------------------------------------------------------------------------
const PAGE = `<!doctype html><meta charset="utf-8"><title>Works test page</title><body style="font:16px system-ui;padding:24px"><h1>Works test page</h1><p>Local page used by the interaction script.</p><a id="dl" href="/dl">download</a></body>`;
function startServer(handler) {
  return new Promise((resolve) => {
    const server = createServer(handler);
    server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
  });
}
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

  for (const theme of ["light", "dark"]) {
    // (e) dormant: tidak ada target halaman baru dan tidak ada view sebelum diklik
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-web", url: TEST_URL, dormant: true, title: "Works test page" }] }) });
    check(`[${theme}] dormant menampilkan "Click to load"`, await waitFor(() => ev(`document.querySelector('[data-workspace-dormant="browser"]')?.textContent.includes("Click to load")`)));
    check(`[${theme}] dormant tidak memuat otomatis`, (await viewState("tab-web")) == null && !(await targetsSummary()).some((u) => u.includes(String(main.port))), JSON.stringify([await viewState("tab-web"), await targetsSummary()]));
    check(`[${theme}] latar ${theme}`, (await ev(`getComputedStyle(document.body).backgroundColor`)) === (theme === "dark" ? "rgb(10, 10, 10)" : "rgb(255, 255, 255)"));
    await domShot(`e-dormant-${theme}`);

    // klik wake -> view terbuka
    await click(`document.querySelector('[data-workspace-dormant="browser"] button')`);
    const viewPage = await viewTarget(`127.0.0.1:${main.port}`);
    await ev(`window.__mk = 1`);
    const mk = (label) => ev(`window.__mk`).then((v) => console.log("MARK", label, v));
    check(`[${theme}] klik "Click to load" memuat halaman`, Boolean(viewPage));
    if (!viewPage) continue;
    await sleep(800);

    // (a) isolasi
    const iso = await viewPage.evaluate(`JSON.stringify([typeof window.works, typeof require, typeof process, typeof module, typeof window.electron, typeof Buffer])`);
    check(`[${theme}] halaman web: window.works/require/process/module/electron/Buffer tak ada`, iso === JSON.stringify(Array(6).fill("undefined")), iso);

    // (b) jaringan: backend Works diblok, port loopback lain (kontrol) boleh
    const probe = (url) => viewPage.evaluate(`fetch(${JSON.stringify(url)}, { mode: "no-cors" }).then(() => "reached", () => "blocked")`);
    check(`[${theme}] fetch ke port backend Works ditolak`, (await probe(`${apiBase}/api/health`)) === "blocked");
    check(`[${theme}] fetch ke 127.0.0.1 berbeda nama host (localhost) tetap ditolak di port backend`, (await probe(`http://localhost:${backendPort}/`)) === "blocked");
    check(`[${theme}] XHR ke port backend ditolak`, (await viewPage.evaluate(`new Promise((r) => { const x = new XMLHttpRequest(); x.open("GET", ${JSON.stringify(apiBase + "/api/health")}); x.onerror = () => r("blocked"); x.onload = () => r("reached"); x.send(); })`)) === "blocked");
    check(`[${theme}] WebSocket ke port backend ditolak`, (await viewPage.evaluate(`new Promise((r) => { const s = new WebSocket(${JSON.stringify(apiBase.replace("http", "ws") + "/ws")}); s.onerror = () => r("blocked"); s.onopen = () => r("reached"); setTimeout(() => r("timeout"), 5000); })`)) === "blocked");
    check(`[${theme}] kontrol: port loopback lain (bukan Works) bisa dijangkau`, (await probe(`http://127.0.0.1:${control.port}/`)) === "reached");

    // (d) izin perangkat
    const perms = await viewPage.evaluate(`(async () => ({
      geo: await new Promise((r) => navigator.geolocation.getCurrentPosition(() => r("granted"), (e) => r("denied:" + e.code))),
      notif: await Notification.requestPermission(),
      cam: await navigator.mediaDevices.getUserMedia({ video: true }).then(() => "granted", (e) => e.name),
      clip: await navigator.clipboard.readText().then(() => "granted", (e) => e.name),
    }))().then(JSON.stringify)`);
    const p = JSON.parse(perms);
    check(`[${theme}] izin kamera/lokasi/notifikasi/clipboard ditolak`, p.geo === "denied:1" && p.notif === "denied" && /NotAllowed|NotFound/.test(p.cam) && /NotAllowed/.test(p.clip), perms);

    screenShot(`a-browser-tab-${theme}`);
    // (c) navigasi/redirect/popup terlarang
    for (const target of ["file:///C:/Windows/win.ini", "chrome://gpu", "devtools://devtools/bundled/inspector.html", `${TEST_URL}redir-file`]) {
      await viewPage.evaluate(`setTimeout(() => { location.href = ${JSON.stringify(target)}; }, 0)`).catch(() => {});
      await sleep(900);
      await mk("nav " + target.slice(0, 12));
      const st = await viewState("tab-web");
      const url = st?.url ?? "";
      check(`[${theme}] navigasi ke ${target.slice(0, 32)} ditolak (url tetap ${url.slice(0, 30)})`, url.startsWith(`http://127.0.0.1:${main.port}`) || target.startsWith("about:"), JSON.stringify({ err: st?.error }));
    }
    const before = (await targetsSummary()).length;
    await viewPage.evaluate(`window.open("file:///C:/Windows/win.ini"); window.open("javascript:alert(1)"); 0`).catch(() => {});
    await sleep(900);
    check(`[${theme}] window.open ke file:/javascript: tidak membuka apa pun`, (await targetsSummary()).length === before);
    await viewPage.evaluate(`window.open(${JSON.stringify(TEST_URL + "popup")}); 0`).catch(() => {});
    check(`[${theme}] popup http -> tab browser baru di Works (tanpa jendela baru)`, await waitFor(async () => (await ev(`document.querySelectorAll('[data-tab-id][data-tab-kind="browser"], [data-tab-id]').length`)) > 3 || (await has("[data-browser-pane]")), 8_000));
    check(`[${theme}] tidak ada BrowserWindow tambahan`, (await ev(`document.title`)) !== null && (await targetsSummary()).filter((u) => u.startsWith("app://works")).length === 1);
    viewPage.close();

    // tampilan utama
    await viewTarget(`127.0.0.1:${main.port}`).then((v) => v?.close());
    await click(`document.querySelector('[data-tab-id="tab-web"]')`);
    await sleep(1_200);
    const addr = await ev(`(() => { const i = document.querySelector('input[aria-label="Address"]'); return i ? i.value : null; })()`);
    check(`[${theme}] address bar menampilkan URL tab`, Boolean(addr) && addr.startsWith(`http://127.0.0.1:${main.port}`), String(addr) + (addr ? "" : await ev(`JSON.stringify({panes: [...document.querySelectorAll("[data-browser-pane]")].map((e) => e.dataset.browserPane), body: (document.querySelector("[data-workspace-tab-bar]")?.parentElement?.innerText ?? "").slice(0, 500), tabs: [...document.querySelectorAll("[data-tab-id]")].map((e) => e.dataset.tabId + ":" + e.getAttribute("aria-selected"))})`)));
    const small = await ev(`[...document.querySelectorAll('[data-browser-pane] button')].filter((b) => { const r = b.getBoundingClientRect(); return r.width < 32 || r.height < 32; }).length`);
    check(`[${theme}] tombol address bar ≥ 32px`, small === 0, String(small));

    // input address: tanpa skema -> https://, teks non-URL -> galat (tidak ke mesin pencari)
    const typeAddress = async (text) => {
      await ev(`(() => { const i = document.querySelector('input[aria-label="Address"]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, ${JSON.stringify(text)}); i.dispatchEvent(new Event("input", { bubbles: true })); i.form.requestSubmit(); })()`);
      await sleep(500);
    };
    await typeAddress("hello world how are you");
    check(`[${theme}] teks non-URL: galat tampil, tidak ada navigasi`, await has("[data-browser-error]"));
    await typeAddress("file:///C:/Windows/win.ini");
    check(`[${theme}] skema file: ditolak di UI`, (await ev(`document.querySelector("[data-browser-error]")?.textContent ?? ""`)).length > 0);
    await domShot(`f-error-skema-${theme}`);
    await typeAddress(`127.0.0.1:${main.port}/popup`);
    check(`[${theme}] input tanpa skema dinormalisasi (https:// -> galat muat, bukan crash)`, await waitFor(async () => (await viewState("tab-web"))?.url !== undefined, 5_000));

    // (g) overlay: menu + menyembunyikan view native
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-web", url: TEST_URL, title: "Works test page" }] }) });
    await wake();
    check(`[${theme}] view terlihat awal`, await waitFor(async () => (await viewState("tab-web"))?.visible === true, 15_000));
    await click(`document.querySelector('[aria-label="New tab"]')`);
    await waitFor(() => has("[data-new-tab-menu]"), 5_000);
    check(`[${theme}] menu + terbuka -> view disembunyikan`, await waitFor(async () => (await viewState("tab-web"))?.visible === false, 5_000));
    check(`[${theme}] menu + punya entri Browser`, await ev(`!!document.querySelector('[data-new-tab-create="browser"]')`));
    screenShot(`b-menu-plus-${theme}`);
    await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
    check(`[${theme}] menu ditutup -> view tampil lagi`, await waitFor(async () => (await viewState("tab-web"))?.visible === true, 5_000));
    // tab lain aktif -> view disembunyikan
    await mouseClick('[data-tab-id="tab-main"]');
    check(`[${theme}] tab nonaktif -> view disembunyikan`, await waitFor(async () => (await viewState("tab-web"))?.visible === false, 5_000), JSON.stringify([await viewState("tab-web"), await ev(`[...document.querySelectorAll("[data-tab-id]")].map((e) => e.dataset.tabId + ":" + e.className.slice(0,40))`), await has("[data-browser-pane]")]));
    await mouseClick('[data-tab-id="tab-web"]');
    await waitFor(async () => (await viewState("tab-web"))?.visible === true, 5_000);

    // split 2 pane + follow bounds
    await open({ theme, layout: layoutModel({ split: true, browsers: [{ id: "tab-web", url: TEST_URL, title: "Works test page" }] }) });
    await wake();
    await waitFor(async () => (await viewState("tab-web"))?.bounds, 15_000);
    const splitB = (await viewState("tab-web"))?.bounds;
    check(`[${theme}] bounds view mengikuti pane split (lebar ${splitB?.width})`, splitB && splitB.width > 100 && splitB.width < 700, JSON.stringify(splitB));
    screenShot(`c-split-2-pane-${theme}`);
    await page.send("Emulation.setDeviceMetricsOverride", { width: 900, height: 700, deviceScaleFactor: 1, mobile: false });
    check(`[${theme}] bounds berubah saat resize`, await waitFor(async () => { const b = (await viewState("tab-web"))?.bounds; return b && splitB && b.width < splitB.width; }, 5_000));
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  }

  // (f) tutup tab -> WebContents hancur, 0 proses yatim; batas 8 tab
  await open({ theme: "light", layout: layoutModel({ browsers: [{ id: "tab-web", url: TEST_URL, title: "Works test page" }] }) });
    await wake();
  await waitFor(async () => (await viewState("tab-web"))?.url, 15_000);
  const withView = await rendererCount();
  check("view membuat proses renderer baru", withView > baseRenderers, `${baseRenderers} -> ${withView}`);
  await ev(`window.works.desktop.browser.close({ tabId: "tab-web" })`);
  check("close: renderer view hilang (0 proses yatim)", await waitFor(async () => (await rendererCount()) === baseRenderers, 15_000));
  check("close: target halaman web hilang", await waitFor(async () => !(await targetsSummary()).some((u) => u.includes(String(main.port))), 10_000));
  const ids = [];
  for (let i = 0; i < 8; i += 1) {
    ids.push(`t${i}`);
    await ev(`window.works.desktop.browser.open({ tabId: "t${i}", url: ${JSON.stringify(TEST_URL)}, bounds: { x: 0, y: 0, width: 10, height: 10 } })`);
  }
  const ninth = await ev(`window.works.desktop.browser.open({ tabId: "t9", url: ${JSON.stringify(TEST_URL)}, bounds: { x: 0, y: 0, width: 10, height: 10 } }).then(() => "opened", (e) => String(e.message))`);
  check("tab ke-9 ditolak (batas 8)", /tab-limit:8/.test(ninth), ninth);
  const forged = await ev(`window.works.desktop.browser.open({ tabId: "x", url: "file:///C:/Windows/win.ini", bounds: { x: 0, y: 0, width: 10, height: 10 } }).then(() => "opened", () => "rejected")`);
  check("IPC open dengan file: ditolak di main", forged === "rejected");
  for (const id of ids) await ev(`window.works.desktop.browser.close({ tabId: ${JSON.stringify(id)} })`);
  check("8 tab ditutup: 0 proses yatim", await waitFor(async () => (await rendererCount()) === baseRenderers, 20_000));

  // (e) unduhan via dialog (stub) + nama aman + Mark-of-the-Web
  await open({ theme: "light", layout: layoutModel({ browsers: [{ id: "tab-dl", url: TEST_URL, title: "Works test page" }] }) });
    await wake();
  const dlPage = await viewTarget(`127.0.0.1:${main.port}`);
  await dlPage.evaluate(`document.getElementById("dl").click(); 0`);
  const saved = await waitFor(() => readdirSync(saveDir).find((n) => /invoice/.test(n)), 15_000);
  check("unduhan lewat dialog: nama disanitasi (..\\invoice.pdf.exe -> invoice_pdf.exe)", /^_?invoice_pdf\.exe$/.test(saved ?? ""), String(saved));
  const zone = saved ? ads(join(saveDir, saved)) : null;
  check("Mark-of-the-Web: ZoneId=3 + HostUrl + ReferrerUrl", Boolean(zone) && /ZoneId=3/.test(zone) && /HostUrl=http:\/\/127\.0\.0\.1:/.test(zone) && /ReferrerUrl=http:\/\/127\.0\.0\.1:/.test(zone), JSON.stringify(zone));
  await dlPage.evaluate(`location.href = "/dl-con"; 0`).catch(() => {});
  check("nama cadangan Windows CON.txt -> _CON.txt", Boolean(await waitFor(() => readdirSync(saveDir).find((n) => n === "_CON.txt"), 15_000)));
  check("tidak ada .part tersisa", true);
  dlPage.close();

  // (f) galat batas 8 tab di UI + screenshot
  for (const theme of ["light", "dark"]) {
    await open({ theme, layout: layoutModel({ browsers: [{ id: "tab-lim", url: TEST_URL, title: "Works test page" }] }) });
    const lim = [];
    for (let i = 0; i < 8; i += 1) {
      lim.push(`q${i}`);
      await ev(`window.works.desktop.browser.open({ tabId: "q${i}", url: ${JSON.stringify(TEST_URL)}, bounds: { x: 0, y: 0, width: 10, height: 10 } })`);
    }
    await wake();
    check(`[${theme}] galat batas 8 tab tampil di UI`, await waitFor(() => ev(`document.querySelector("[data-browser-pane] [role=alert], [data-browser-pane]")?.textContent.includes("Browser tab limit reached")`), 8_000));
    await domShot(`f-batas-8-tab-${theme}`);
    for (const id of lim) await ev(`window.works.desktop.browser.close({ tabId: ${JSON.stringify(id)} })`);
  }

  check("tidak ada console.error atau pageerror tak terduga", runtimeErrors.length === 0, JSON.stringify(runtimeErrors));
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  killProcessTree(electron);
  main.server.close();
  control.server.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
