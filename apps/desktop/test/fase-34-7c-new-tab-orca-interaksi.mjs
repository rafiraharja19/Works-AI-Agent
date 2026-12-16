/**
 * Fase 34.7c: halaman tab baru bergaya Orca (header, ubin aplikasi lokal, lipatan, Suggested, ×; Clear browsing data dipindah ke menu ⋯). Electron nyata, WORKS_DATA_DIR sementara, server HTTP uji nyata.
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
const outDir = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-7c-new-tab-orca");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-7c-"));
const workDir = mkdtempSync(join(tmpdir(), "works-fase-34-7c-srv-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

// Server uji: mencetak URL seperti dev server dan memberi judul berisi markup (harus tampil sebagai teks).
const serverFile = join(workDir, "server.js");
writeFileSync(serverFile, `const http = require("http");
const port = Number(process.argv[2]);
http.createServer((req, res) => {
  res.writeHead(200, { "Content-Type": "text/html" });
  res.end("<!doctype html><title>" + (process.argv[3] || "Test app") + "</title><body>ok</body>");
}).listen(port, "127.0.0.1", () => console.log("  Local:   http://localhost:" + port + "/"));
`);
// Riwayat uji: situs fiktif (.test), tanpa data pribadi. Satu entri berquery membuktikan label ARIA tidak memuat URL.
const SITES = ["Docs portal", "Design system", "Release notes", "Status board", "Team wiki", "Metrics"].map((t, i) => ({ id: `seed-${i}`, url: `https://${t.split(" ")[0].toLowerCase()}.example.test/${i === 0 ? "?token=secret#frag" : ""}`, title: t, at: Date.now() - i * 60_000 }));
mkdirSync(join(dataDir, "desktop", "browser"), { recursive: true });
const historyPath = join(dataDir, "desktop", "browser", "history.json");
writeFileSync(historyPath, JSON.stringify(SITES));
const histCount = () => { try { const j = JSON.parse(readFileSync(historyPath, "utf8")); return (Array.isArray(j) ? j : j.entries ?? []).length; } catch { return -1; } };
const HOSTILE_TITLE = "Dev &lt;script&gt;alert(1)&lt;/script&gt; app";
const portA = await freePort(); // dijalankan dari terminal Works → "This workspace"
const portB = await freePort(); // dijalankan langsung → "running in other workspaces"
const alive = async (p) => fetch(`http://127.0.0.1:${p}/`).then(() => true, () => false);
const serverB = spawn(process.execPath, [serverFile, String(portB), "Other app"], { stdio: "ignore" });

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

/** Tangkapan layar jendela utama termasuk dialog native (CopyFromScreen, jendela dijadikan TOPMOST). */
function screenShot(name) {
  const file = join(outDir, `${name}.png`);
  const script = `Add-Type -AssemblyName System.Drawing; Add-Type -Namespace W -Name R -MemberDefinition '[DllImport("user32.dll")] public static extern bool SetProcessDPIAware(); [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r); [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h); [DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int w, int hh, uint f); public struct RECT { public int L, T, R, B; }';
[void][W.R]::SetProcessDPIAware(); $p = Get-Process -Id ${electron.pid}; $h = $p.MainWindowHandle; [void][W.R]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 3); [void][W.R]::SetForegroundWindow($h); Start-Sleep -Milliseconds 500; $r = New-Object W.R+RECT; [void][W.R]::GetWindowRect($h, [ref]$r);
$w = $r.R - $r.L - 16; $hgt = $r.B - $r.T - 8; $bmp = New-Object System.Drawing.Bitmap $w, $hgt; $g = [System.Drawing.Graphics]::FromImage($bmp); $g.CopyFromScreen($r.L + 8, $r.T, 0, 0, $bmp.Size); $bmp.Save('${file.replaceAll("\\", "\\\\")}'); $g.Dispose(); $bmp.Dispose(); [void][W.R]::SetWindowPos($h, [IntPtr](-2), 0, 0, 0, 0, 3)`;
  try {
    execFileSync("powershell", ["-NoProfile", "-Command", script], { stdio: "pipe" });
  } catch (error) {
    console.log("tangkapan layar gagal:", String(error?.message ?? error).slice(0, 200));
  }
}
// Privasi: daftar "other workspaces" berisi proses nyata mesin ini. Sebelum tangkapan layar, sisakan hanya server uji B dan sesuaikan hitungannya.
const maskOthers = () => ev(`(() => { const box = document.querySelector("[data-local-others]"); if (!box) return; box.querySelectorAll("li").forEach((li) => { if (!li.textContent.includes(${JSON.stringify(String(portB))})) li.remove(); }); const b = box.querySelector("button"); const t = b && [...b.childNodes].find((n) => n.nodeType === 3 && /^\\d+$/.test(n.textContent)); if (t) t.textContent = "1"; })()`);
const domShot = async (name) => {
  await maskOthers();
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

function layoutModel(browsers) {
  const home = { id: "tab-home", kind: "bot-chat", title: "Works UI", isPinned: true, isPinnedHome: true, color: "purple", status: "idle", botId: "works-ui" };
  const chat = { id: "tab-main", kind: "chat", title: "Main thread", isPinned: false, color: "blue", status: "idle", providerId: "anthropic" };
  const bt = browsers.map(({ id, url }) => ({ id, kind: "browser", title: "Works browser", url, isPinned: false, color: null, status: "idle", dormant: false }));
  return { version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: { id: "g0", tabs: [home, chat, ...bt], activeTabId: bt.at(-1)?.id ?? "tab-main", recentTabIds: ["tab-home", "tab-main", ...bt.map((t) => t.id)] } }, activeGroupId: "g0", preset: "1", filledGroupId: null };
}
async function open({ theme, hash = "#/chat", local = "on", width = 1280 }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.localApps", ${JSON.stringify(local)}),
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
const sendEsc = () => execFileSync("powershell", ["-NoProfile", "-Command", `(New-Object -ComObject WScript.Shell).SendKeys("{ESC}")`], { stdio: "pipe" });

let ptyId = null;
// Reload renderer menutup PTY milik jendela, jadi server A (lewat terminal Works) dijalankan ulang setelah tiap reload.
async function startA(label) {
  if (ptyId) await ev(`window.works.desktop.terminal.kill(${JSON.stringify(ptyId)})`).catch(() => {});
  ptyId = (await ev(`window.works.desktop.terminal.open({ shell: "cmd", cwd: ${JSON.stringify(workDir)} })`))?.id ?? null;
  check(`[${label}] terminal Works terbuka`, ptyId);
  await ev(`window.works.desktop.terminal.write(${JSON.stringify(ptyId)}, ${JSON.stringify(`node "${serverFile}" ${portA} "${HOSTILE_TITLE}"\r`)})`);
  check(`[${label}] server A hidup`, await waitFor(() => alive(portA), 20_000));
}
try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const cols = async () => { await waitFor(() => has('[data-suggested-grid]'), 10_000); return ev(`getComputedStyle(document.querySelector('[data-suggested-grid]')).gridTemplateColumns.split(" ").length`); };
  const hover = async (selector) => {
    const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y, button: "none", buttons: 0 });
    await sleep(300);
  };
  const opacityOf = (sel) => ev(`Number(getComputedStyle(document.querySelector(${JSON.stringify(sel)})).opacity)`);

  for (const theme of ["light", "dark"]) {
    await open({ theme });
    await wake();
    check(`[${theme}] halaman tab baru`, await waitFor(() => has('[data-new-tab-page="tab-b1"]'), 15_000));
    check(`[${theme}] data-theme`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    await startA(theme);
    await waitFor(() => has(`[data-local-app="${portA}"]`), 20_000);
    await waitFor(() => has("[data-suggested-site]"), 10_000);

    // (a) halaman lengkap
    const header = await ev(`document.querySelector('[data-new-tab-page] section h2')?.innerText ?? ""`);
    check(`[${theme}] header This workspace + nama workspace`, /This workspace/i.test(header), header.replace(/\s+/g, " "));
    check(`[${theme}] hitungan terminal/side chat`, /\d+ terminals? · \d+ side chats?/.test(await ev(`document.querySelector('[data-new-tab-counts]')?.innerText ?? ""`)));
    const text = await ev(`document.querySelector('[data-local-app="${portA}"]')?.innerText ?? ""`);
    check(`[${theme}] ubin aplikasi lokal: host:port`, text.includes(`:${portA}`), text.replace(/\s+/g, " ").slice(0, 100));
    check(`[${theme}] judul tidak tepercaya = teks`, /alert\(1\)/.test(text) && !(await has("[data-local-apps] script")));
    check(`[${theme}] Suggested: kartu (6 terang, 5 gelap setelah ×), 4 kolom @1280`, (await ev(`document.querySelectorAll('[data-suggested-site]').length`)) === (theme === "light" ? 6 : 5) && (await cols()) === 4, `kolom=${await cols()}`);
    check(`[${theme}] tanpa lencana untuk riwayat`, !(await has("[data-suggested-badge]")));
    check(`[${theme}] tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    await domShot(`a-new-tab-${theme}`);

    // (b) lipatan
    await mouseClick("[data-local-others] button");
    await sleep(400);
    check(`[${theme}] lipatan terbuka berisi port B`, (await ev(`document.querySelector('[data-local-others]')?.innerText ?? ""`)).includes(String(portB)));
    await domShot(`b-other-workspaces-${theme}`);
    await mouseClick("[data-local-others] button");
    check(`[${theme}] lipatan menutup`, !(await ev(`document.querySelector('[data-local-others]')?.innerText ?? ""`)).includes(String(portB)));

    // (e) Clear browsing data tidak lagi di halaman; ada di menu ⋯ + dialog
    check(`[${theme}] halaman tab baru tanpa bagian Clear browsing data`, !(await ev(`document.querySelector('[data-new-tab-page]').innerText`)).match(/Clear browsing data|Cookies and site data|Import browser data/) && !(await has("[data-new-tab-page] input[type=checkbox], [data-new-tab-page] [role=checkbox]")));
    await ev(`document.querySelector('[data-new-tab-page]').scrollTo(0, 0)`);
    await mouseClick("[data-browser-menu]");
    check(`[${theme}] menu ⋯ punya item Clear browsing data…`, await waitFor(() => has("[data-browser-menu-clear]"), 5_000));
    await domShot(`j-menu-clear-item-${theme}`);
    await mouseClick("[data-browser-menu-clear]");
    check(`[${theme}] dialog Clear browsing data terbuka dengan tiga checkbox`, await waitFor(async () => (await ev(`document.querySelectorAll('[data-browser-clear-data] [role=checkbox], [data-browser-clear-data] input[type=checkbox]').length`)) === 3, 5_000));
    await domShot(`k-clear-dialog-${theme}`);
    await ev(`[...document.querySelectorAll('[data-browser-clear-data] button')].find((b) => b.innerText.trim() === 'Cancel')?.click()`);
    check(`[${theme}] Cancel menutup dialog tanpa menghapus`, await waitFor(async () => !(await has("[data-browser-clear-data]")), 5_000) && histCount() > 0);

    // (c) hover + ×
    await hover('[data-suggested-site]');
    const x = '[data-suggested-site] ~ button[aria-label^="Remove"]';
    check(`[${theme}] × terlihat saat hover`, (await opacityOf(x)) > 0.9);
    check(`[${theme}] aria-label × tanpa URL`, !/token|https?:|example\.test/.test(await ev(`document.querySelector(${JSON.stringify(x)}).getAttribute("aria-label")`)));
    const tipOk = await waitFor(async () => /·\s*https?:\/\//.test(await ev(`document.querySelector('[role="tooltip"]')?.innerText ?? ""`)), 6_000);
    check(`[${theme}] tooltip "judul · url" tampil saat hover`, tipOk);
    await domShot(`h-tooltip-${theme}`);
    await domShot(`c-hover-remove-${theme}`);

    // Klik kartu → tab menuju URL aplikasi lokal; kartu ×: hapus satu
    if (theme === "light") {
      const before = histCount();
      await mouseClick(x);
      check(`[${theme}] × menghapus tepat satu entri riwayat`, await waitFor(() => histCount() === before - 1, 8_000), `${before} → ${histCount()}`);
      check(`[${theme}] toast "Removed … from history"`, await waitFor(async () => /Removed .* from history/.test(await ev(`document.querySelector('[data-sonner-toast]')?.innerText ?? ""`)), 6_000));
      await domShot(`i-toast-${theme}`);
      check(`[${theme}] kartu hilang dari grid`, await waitFor(async () => (await ev(`document.querySelectorAll('[data-suggested-site]').length`)) === 5, 8_000));
    }
    // × dapat difokus keyboard
    await ev(`document.querySelector('[data-suggested-site] ~ button[aria-label^="Remove"]')?.focus()`);
    await sleep(200);
    check(`[${theme}] × terjangkau keyboard (fokus → terlihat)`, (await opacityOf(x)) > 0.9);

    await mouseClick(`[data-local-app="${portA}"] button[aria-label^="Open"]`);
    check(`[${theme}] klik aplikasi lokal membuka URL`, await waitFor(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).some((t) => t.type === "page" && t.url.includes(`:${portA}`)), 15_000));
  }

  // 720 px
  for (const theme of ["light", "dark"]) {
    await open({ theme, width: 720 });
    await wake();
    await waitFor(() => has("[data-suggested-site]"), 15_000);
    check(`[720 ${theme}] tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    check(`[720 ${theme}] grid ≤ 4 kolom`, (await cols()) <= 4, `kolom=${await cols()}`);
    await domShot(`g-720-${theme}`);
  }

  // (d) kosong: hapus riwayat lewat API Clear
  await open({ theme: "light" });
  await wake();
  await waitFor(() => has("[data-suggested-site]"), 15_000);
  await mouseClick("[data-browser-menu]");
  await waitFor(() => has("[data-browser-menu-clear]"), 5_000);
  await mouseClick("[data-browser-menu-clear]");
  await waitFor(() => has("[data-browser-clear-data]"), 5_000);
  await ev(`[...document.querySelectorAll('[data-browser-clear-data] button')].find((b) => b.innerText.trim() === 'Clear')?.click()`);
  check("dialog Clear menghapus riwayat lewat clearData yang ada", await waitFor(async () => (await has("[data-clear-done]")) && histCount() === 0, 8_000));
  await ev(`[...document.querySelectorAll('[data-browser-clear-data] button')].find((b) => b.innerText.trim() === 'Cancel')?.click()`);
  await open({ theme: "light" });
  await wake();
  check("keadaan kosong Suggested", await waitFor(() => has("[data-suggested-empty]"), 15_000));
  await domShot("d-empty-light");
  await open({ theme: "dark" });
  await wake();
  await waitFor(() => has("[data-suggested-empty]"), 15_000);
  await domShot("d-empty-dark");
} catch (error) {
  check("skrip tanpa exception", false, String(error?.stack ?? error).slice(0, 400));
} finally {
  if (ptyId) await ev(`window.works.desktop.terminal.kill(${JSON.stringify(ptyId)})`).catch(() => {});
  try { serverB.kill(); } catch { /* sudah mati */ }
  killProcessTree(electron);
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
