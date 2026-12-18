/**
 * Uji interaksi Electron nyata (34.17a): tab browser menerima skema apa pun. file:///C:/ dan view-source: dimuat di tab; mailto: memunculkan
 * dialog konfirmasi (ditutup = Cancel, tidak ada yang terbuka); kredensial di URL tetap ditolak. Data terisolasi (WORKS_DATA_DIR sementara), NO_PROXY.
 * Pakai: node fase-34-17a-skema-bebas-interaksi.mjs [outDir]  (butuh apps/ui/dist hasil build)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-17a-skema-bebas");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-17a-"));

const pageHtml = (name) => `<!doctype html><meta charset="utf-8"><title>${name}</title><body style="font:32px system-ui;padding:24px"><h1>${name}</h1></body>`;
const web = await new Promise((resolve) => {
  const server = createServer((req, res) => (res.writeHead(200, { "Content-Type": "text/html" }), res.end(pageHtml(req.url === "/b" ? "Page B" : "Page A"))));
  server.listen(0, "127.0.0.1", () => resolve({ server, port: server.address().port }));
});
const URL_A = `http://127.0.0.1:${web.port}/`;
const URL_B = `http://127.0.0.1:${web.port}/b`;

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const ev = (expr) => page.evaluate(expr);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
async function waitFor(fn, timeout = 15_000) {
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
const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);
const TAB = "tab-b1";
const viewState = () => ev(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(TAB)} }).catch(() => null)`);
const btn = (label) => `document.querySelector('[data-browser-toolbar] button[aria-label="${label}"]')`;
const disabled = (label) => ev(`${btn(label)}?.disabled ?? null`);
const homeShown = () => has(`[data-new-tab-page="${TAB}"]`);
const urlIs = (url) => async () => { const s = await viewState(); return s?.url === url && s.visible; };
async function typeAddress(url) {
  await ev(`(() => { const i = document.querySelector('[data-browser-address] input'); i.focus(); Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, ${JSON.stringify(url)}); i.dispatchEvent(new Event("input", { bubbles: true })); i.form.requestSubmit(); i.blur(); })()`);
}
const key = (k, code, modifiers = 0) => ["keyDown", "keyUp"].reduce((p, type) => p.then(() => page.send("Input.dispatchKeyEvent", { type, key: k, code, modifiers, windowsVirtualKeyCode: k === "ArrowLeft" ? 37 : 39 })), Promise.resolve());
const ps = (...a) => execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "fase-34-15-os-input.ps1"), ...a], { encoding: "utf8" }).trim();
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


const tabsOf = () => ({ id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic" });
function layout() {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const bt = { id: TAB, kind: "browser", title: "New tab", url: "works://new-tab", isPinned: false, color: null, status: "idle", dormant: false };
  return { version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs: [home, tabsOf(), bt], activeTabId: TAB, recentTabIds: ["tab-home", "tab-main", TAB] } }, activeGroupId: "g0", preset: "1", filledGroupId: null };
}
async function openWorks(theme) {
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify("__L__")}.replace("__L__", ${JSON.stringify(JSON.stringify(layout()))})),
    (window.__worksReloading = true, location.hash = "#/chat")
  )`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await waitFor(() => click(`document.querySelector('[data-workspace-dormant="browser"] button')`), 8_000); // tab dibangunkan setelah muat ulang
  await waitFor(() => has("[data-browser-address]"), 20_000);
  await sleep(500);
}
const winFound = () => { try { return execFileSync("powershell.exe", ["-NoProfile", "-ExecutionPolicy", "Bypass", "-File", join(here, "fase-34-17a-close-dialog.ps1")], { encoding: "utf8" }).trim() === "FOUND"; } catch { return false; } };
try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await openWorks("light");
  await typeAddress("file:///C:/");
  check("file:///C:/ dimuat di tab", await waitFor(async () => (await viewState())?.url?.startsWith("file:///C:/")), JSON.stringify((await viewState())?.url));
  await typeAddress("view-source:" + URL_A);
  check("view-source: dimuat di tab", await waitFor(async () => (await viewState())?.url?.startsWith("view-source:")), JSON.stringify((await viewState())?.url));
  await typeAddress("mailto:test@example.com");
  const dialog = await waitFor(() => winFound(), 10_000);
  check("mailto: memunculkan dialog konfirmasi 'Open external application?' (ditutup = Cancel, tidak ada yang terbuka)", dialog);
  check("tab tetap di halaman sebelumnya setelah Cancel", (await viewState())?.url?.startsWith("view-source:"));
  await typeAddress("https://user:pw@example.com/");
  await sleep(800);
  check("kredensial di URL tetap ditolak", (await viewState())?.url?.startsWith("view-source:"));
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error?.message ?? error));
} finally {
  killProcessTree(electron);
  web.server.close();
}
console.log(results.every((r) => r.ok) ? "SEMUA OK" : "ADA YANG GAGAL");
process.exit(results.every((r) => r.ok) ? 0 : 1);
