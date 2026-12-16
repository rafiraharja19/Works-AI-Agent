/**
 * Fase 34.8: Works Browser sebagai tujuan tautan (D4, O-6). Electron nyata, WORKS_DATA_DIR sementara, halaman uji lokal.
 * Klik sumber -> tab browser Works; preferensi System -> tanpa tab; skema berbahaya/port Works/tab penuh ditolak; halaman tanpa window.works.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-8-browser-link-target");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-8-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

const hits = [];
const server = await new Promise((resolve) => {
  const s = createServer((req, res) => {
    hits.push(req.url);
    res.writeHead(200, { "Content-Type": "text/html" });
    res.end(`<!doctype html><meta charset="utf-8"><title>Works link test</title><body style="font:16px system-ui;padding:24px"><h1>Link target test</h1><p id="p">${req.url}</p>`);
  });
  s.listen(0, "127.0.0.1", () => resolve(s));
});
const BASE = `http://127.0.0.1:${server.address().port}`;

const seedPy = `
import json, sys, os
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
os.environ["WORKS_DATA_DIR"] = ${JSON.stringify(dataDir)}
from store import db
def src(n, url, domain, title, tier, date):
    return {"title": title, "url": url, "domain": domain, "snippet": "", "favicon": "", "n": n, "source_tier": tier, "date_hint": date}
S = [src(1, ${JSON.stringify(BASE)} + "/ok1", "127.0.0.1", "Retail sales Q3 2026 (local test page)", "official", "2026-09-30"),
     src(2, ${JSON.stringify(BASE)} + "/ok2?secret=1#frag", "127.0.0.1", "Household consumption outlook", "credible", "2026-09-22"),
     src(3, "javascript:alert(1)", "example.com", "Unsafe link (blocked scheme)", "credible", "2026-09-20"),
     src(4, "file:///C:/Windows/win.ini", "example.org", "Unsafe local file link", "credible", "2026-09-18")]
c = db.insert("conversations", {"title": "Uji tujuan tautan"})
u = db.insert("messages", {"conversation_id": c["id"], "role": "user", "content": "Bagaimana ritel Q3?", "parent_id": None})
a = db.insert("messages", {"conversation_id": c["id"], "role": "assistant", "content": "Ritel tumbuh 4,8% [1], konsumsi naik [2].", "parent_id": u["id"], "web_sources": json.dumps(S)})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], c["id"]))
print(json.dumps({"id": c["id"]}))
`;
const convId = JSON.parse(execFileSync(python, ["-I", "-c", seedPy], { encoding: "utf8" }).trim().split("\n").pop()).id;

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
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
async function mouseClick(selector, modifiers = 0, button = "left") {
  const box = await ev(`(() => { const r = document.querySelector(${JSON.stringify(selector)})?.getBoundingClientRect(); return r ? { x: r.left + 40, y: r.top + r.height / 2 } : null; })()`);
  if (!box) throw new Error("elemen tidak ada: " + selector);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: type === "mouseMoved" ? "none" : button, buttons: type === "mousePressed" ? 1 : 0, clickCount: 1, modifiers });
}
const sourceSel = (n) => `[data-source^="${n}"]`;
const rowSel = (i) => `[data-session-rail] section[aria-label="Sources"] li:nth-child(${i}) a`;
const domShot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const pageTargets = async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).filter((t) => t.type === "page").map((t) => t.url);
const viewCount = async () => (await pageTargets()).filter((u) => u.startsWith(BASE)).length;
const fresh = async () => {
  await ev(`localStorage.removeItem("works.workspaceLayout.v1")`);
  await openChat();
  const ready = await waitFor(() => ev(`document.querySelector('[data-source]')?.getBoundingClientRect().width > 0`), 10_000);
  if (!ready) console.log('DBG fresh', await ev(`location.hash + ' | ' + document.body.innerText.slice(0, 200).replace(/\\n/g, ' / ')`));
};
const toastText = () => ev(`[...document.querySelectorAll("[data-sonner-toast]")].map((e) => e.textContent).join(" | ")`);
const openChat = async () => {
  await ev(`location.hash = "#/chat?c=${convId}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await waitFor(() => ev(`!!document.querySelector(${JSON.stringify(rowSel(1))})`));
  await sleep(800);
};
async function setTheme(theme) {
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
}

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

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await waitFor(() => ev(`!!window.works?.desktop?.browser`), 60_000);
  for (const theme of ["light", "dark"]) {
    console.log(`\n== ${theme} ==`);
    await ev(`localStorage.removeItem("works.linkTarget")`);
    await setTheme(theme);
    await openChat();
    check(`${theme}: tema terpasang`, (await ev(`document.documentElement.dataset.theme`)) === theme);
    check(`${theme}: tautan sumber tanpa target=_blank`, await ev(`[...document.querySelectorAll("[data-source]")].every((a) => !a.hasAttribute("target"))`));
    await domShot(`a-sources-${theme}`);

    // 1. bawaan Works: klik sumber -> tab browser baru dengan URL benar, fokus tidak dicuri
    const before = await viewCount();
    await mouseClick(rowSel(1));
    const paneId = await waitFor(() => ev(`document.querySelector("[data-browser-pane]")?.dataset.browserPane`));
    check(`${theme}: klik sumber membuka tab browser Works`, Boolean(paneId));
    const st = await waitFor(async () => { const s = await ev(`window.works.desktop.browser.state({ tabId: ${JSON.stringify(paneId)} }).catch(() => null)`); return s?.url?.startsWith(BASE) && !s.loading ? s : null; });
    check(`${theme}: URL benar di tab`, st?.url === `${BASE}/ok1`, st?.url);
    check(`${theme}: chat tetap terlihat (panel samping)`, await ev(`!!document.querySelector("[data-composer-input]")`));
    const viewPage = await connectPage(port, { urlIncludes: `${BASE}/ok1` }).catch(() => null);
    check(`${theme}: fokus papan ketik tidak dicuri halaman`, viewPage && !(await viewPage.evaluate(`document.hasFocus()`)) && (await ev(`!document.activeElement?.closest("[data-browser-pane]")`)));
    check(`${theme}: halaman yang dibuka tanpa window.works`, viewPage && (await viewPage.evaluate(`typeof window.works === "undefined" && typeof window.require === "undefined"`)));
    viewPage?.close?.();
    await sleep(500);
    await domShot(`b0-tab-dom-${theme}`);
    screenShot(`b-tab-browser-${theme}`);

    // 2. Ctrl+klik -> browser sistem (tidak membuat tab Works baru); window.open ditangani main -> shell.openExternal diganti di uji? Cukup: tab Works tidak bertambah.
    await fresh();
    const nTabs = await viewCount();
    await ev(`window.__opened = []; window.__origOpen ??= window.open; window.open = (...a) => (window.__opened.push(a[0]), null)`);
    await mouseClick(rowSel(2), 2);
    await sleep(600);
    check(`${theme}: Ctrl+klik memakai jalur browser sistem (window.open), tanpa tab Works baru`, (await ev(`window.__opened.length`)) === 1 && (await viewCount()) === nTabs);
    await ev(`window.open = window.__origOpen`);

    // 3. skema berbahaya: tidak ada tab, tidak ada pembukaan eksternal, pesan satu baris
    for (const [i, label] of [[3, "javascript:"], [4, "file:"]]) {
      await fresh();
      await ev(`window.__opened = []; window.open = (...a) => (window.__opened.push(a[0]), null)`);
      await mouseClick(rowSel(i));
      const msg = await waitFor(async () => { const t = await toastText(); return t.includes("Only http and https") ? t : null; }, 5_000);
      check(`${theme}: ${label} ditolak dengan pesan`, Boolean(msg) && (await ev(`window.__opened.length`)) === 0 && (await viewCount()) === nTabs, msg);
      if (i === 3) await domShot(`d-ditolak-${theme}`);
    }

    // 4. port Works ditolak oleh pra-cek main
    const blocked = await ev(`window.works.desktop.browser.check({ url: window.works.apiBase + "/api/health" })`);
    check(`${theme}: URL port Works ditolak (blocked)`, blocked?.ok === false && blocked.reason === "blocked", JSON.stringify(blocked));
    const bad = await ev(`window.works.desktop.browser.check({ url: "https://user:pw@example.com/" })`);
    check(`${theme}: kredensial di URL ditolak`, bad?.ok === false && bad.reason === "invalid");

    // 5. tab penuh: isi sampai 8, lalu klik sumber -> pesan, tanpa jatuh ke browser sistem
    await fresh();
    for (let i = 0; i < 8; i++) await ev(`window.works.desktop.browser.open({ tabId: "fill${i}${theme}", url: "${BASE}/fill${i}", bounds: { x: 0, y: 0, width: 10, height: 10 } }).catch(() => null)`);
    await ev(`window.__opened = []; window.open = (...a) => (window.__opened.push(a[0]), null)`);
    await mouseClick(rowSel(2));
    const full = await waitFor(async () => { const t = await toastText(); return t.includes("tab limit") ? t : null; }, 5_000);
    check(`${theme}: tab penuh -> pesan jelas, tanpa browser sistem`, Boolean(full) && (await ev(`window.__opened.length`)) === 0, full);
    await domShot(`d-tab-penuh-${theme}`);
    for (let i = 0; i < 8; i++) await ev(`window.works.desktop.browser.close({ tabId: "fill${i}${theme}" }).catch(() => null)`);

    // 6. pengaturan: bawaan Works, ubah ke System, klik sumber tidak membuat tab
    await ev(`location.hash = "#/settings?section=browser"`);
    await waitFor(() => ev(`!!document.querySelector('[role="radiogroup"][aria-label="Open links in"], [aria-label="Open links in"]')`));
    await sleep(500);
    const checkedLabel = () => ev(`(() => { const g = document.querySelector('[aria-label="Open links in"]'); return [...g.querySelectorAll('[role="radio"]')].find((r) => r.getAttribute("aria-checked") === "true")?.textContent; })()`);
    check(`${theme}: Settings bawaan = Works browser`, (await checkedLabel()) === "Works browser", await checkedLabel());
    await domShot(`c-settings-${theme}`);
    await ev(`[...document.querySelectorAll('[aria-label="Open links in"] [role="radio"]')].find((r) => r.textContent === "System browser").click()`);
    await sleep(300);
    check(`${theme}: pilihan System tersimpan`, (await ev(`localStorage.getItem("works.linkTarget")`)) === "system");
    await fresh();
    const sysBefore = await viewCount();
    await ev(`window.__opened = []; window.open = (...a) => (window.__opened.push(a[0]), null)`);
    await mouseClick(rowSel(1));
    await sleep(700);
    check(`${theme}: preferensi System: tanpa tab baru, tautan ke browser sistem`, (await viewCount()) === sysBefore && (await ev(`window.__opened.length`)) === 1);
    await ev(`localStorage.removeItem("works.linkTarget")`);
  }
} catch (error) {
  check("skrip tidak crash", false, String(error?.stack ?? error));
} finally {
  killProcessTree(electron);
  server.close();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
