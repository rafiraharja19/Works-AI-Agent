/**
 * Uji interaksi Electron nyata: navigasi tab browser (revisi 1.13.1). Halaman awal sebagai entri riwayat pertama (tombol ←/→, Alt+←/→) dan
 * app-command Windows (WM_APPCOMMAND persis seperti tombol mouse samping, lewat fase-34-15-os-input.ps1 mode appcommand, hanya ke proses uji ini) ke jendela utama dan HWND render halaman web.
 * Data terisolasi (WORKS_DATA_DIR sementara), NO_PROXY, halaman uji lokal. Butuh mesin idle untuk bagian input OS.
 * Pakai: node fase-34-16-browser-nav-interaksi.mjs [outDir]  (butuh apps/ui/dist hasil build)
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-16-browser-nav");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-16-"));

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

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  for (const theme of ["light", "dark"]) {
    await openWorks(theme);
    check(`[${theme}] mulai di halaman awal; Back dan Forward nonaktif`, (await homeShown()) && (await disabled("Back")) === true && (await disabled("Forward")) === true);
    await screenShot(`a-halaman-awal-${theme}`);

    await typeAddress(URL_A);
    check(`[${theme}] situs terbuka dari halaman awal`, await waitFor(urlIs(URL_A)) && !(await homeShown()));
    check(`[${theme}] Back aktif (halaman awal ada di belakang entri pertama), Forward nonaktif`, (await disabled("Back")) === false && (await disabled("Forward")) === true);
    await screenShot(`b-situs-${theme}`);

    await click(btn("Back"));
    check(`[${theme}] tombol Back dari entri pertama -> halaman awal`, await waitFor(async () => (await homeShown()) && (await viewState())?.visible === false));
    check(`[${theme}] di halaman awal: Back nonaktif, Forward aktif`, (await disabled("Back")) === true && (await disabled("Forward")) === false);
    await screenShot(`c-kembali-ke-awal-${theme}`);

    await click(btn("Forward"));
    check(`[${theme}] tombol Forward dari halaman awal -> situs`, await waitFor(async () => !(await homeShown()) && (await urlIs(URL_A)())));

    await typeAddress(URL_B);
    check(`[${theme}] navigasi ke halaman kedua`, await waitFor(urlIs(URL_B)));
    await click(btn("Back"));
    check(`[${theme}] Back memakai riwayat web (halaman kedua -> pertama)`, await waitFor(urlIs(URL_A)) && !(await homeShown()));
    await click(btn("Back"));
    check(`[${theme}] Back lagi -> halaman awal`, await waitFor(homeShown));
    await click(btn("Forward"));
    await waitFor(urlIs(URL_A));
    await click(btn("Forward"));
    check(`[${theme}] Forward dua kali -> halaman kedua`, await waitFor(urlIs(URL_B)));

    // Alt+←/→ di UI Works
    await ev(`document.activeElement?.blur?.()`);
    await key("ArrowLeft", "ArrowLeft", 1);
    await key("ArrowLeft", "ArrowLeft", 1);
    check(`[${theme}] Alt+← dua kali -> halaman awal`, await waitFor(homeShown));
    await key("ArrowRight", "ArrowRight", 1);
    check(`[${theme}] Alt+→ -> situs pertama`, await waitFor(async () => !(await homeShown()) && (await urlIs(URL_A)())));
    await key("ArrowRight", "ArrowRight", 1);
    await waitFor(urlIs(URL_B));
  }

  // --- Mouse samping: WM_APPCOMMAND persis seperti yang dikirim Windows untuk XBUTTON1/XBUTTON2 (tanpa fokus/kursor, tidak mengganggu pemilik mesin) -------
  await openWorks("light");
  await typeAddress(URL_A);
  await waitFor(urlIs(URL_A));
  await typeAddress(URL_B);
  await waitFor(urlIs(URL_B));
  await sleep(500);
  const appCmd = (n, target) => ps("appcommand", "-ProcId", String(electron.pid), "-X", String(target), "-Text", String(n)); // n: 1 = back, 2 = forward; target 0 = jendela utama (kursor di UI), 1 = HWND render (kursor di atas halaman web)
  const sent = appCmd(1, 1);
  check("app-command Back ke HWND render Chromium (kursor di atas halaman web) -> halaman pertama", /^sent:[1-9]/.test(sent) && (await waitFor(urlIs(URL_A))), `${sent} ${(await viewState())?.url}`);
  check("app-command Back lagi (kursor di toolbar/jendela utama) -> halaman awal", appCmd(1, 0).startsWith("sent:") && (await waitFor(homeShown)));
  await screenShot("d-mouse4-ke-halaman-awal");
  check("app-command Forward di halaman awal -> situs pertama", appCmd(2, 0).startsWith("sent:") && (await waitFor(urlIs(URL_A))));
  check("app-command Forward (kursor di atas halaman web) -> halaman kedua", appCmd(2, 1).startsWith("sent:") && (await waitFor(urlIs(URL_B))));
  await sleep(600);
  check("satu tekan = satu langkah (tidak ada lompatan ganda)", (await viewState())?.url === URL_B, (await viewState())?.url);
  await click(`[...document.querySelectorAll('[role="tab"]')].find((x) => x.textContent.includes("Main thread"))`);
  await sleep(600);
  appCmd(1, 0);
  await sleep(700);
  check("mouse4 saat tab chat aktif tidak menggerakkan riwayat tab browser", (await viewState())?.url === URL_B && !(await homeShown()), (await viewState())?.url);
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error?.message ?? error));
} finally {
  killProcessTree(electron);
  web.server.close();
}
console.log(results.every((r) => r.ok) ? "SEMUA OK" : "ADA YANG GAGAL");
process.exit(results.every((r) => r.ok) ? 0 : 1);
