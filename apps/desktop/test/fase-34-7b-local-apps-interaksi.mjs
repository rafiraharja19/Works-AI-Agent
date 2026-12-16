/**
 * Fase 34.7b: aplikasi lokal di halaman tab baru. Electron nyata, WORKS_DATA_DIR sementara, server HTTP uji nyata.
 * Mode biasa: konfirmasi Stop dijawab otomatis (WORKS_TEST_STOP_LOCAL_APP=1). Mode `--dialog`: dialog native sungguhan untuk tangkapan layar, dibatalkan dengan Esc.
 * Hanya proses uji milik skrip ini yang dihentikan.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const DIALOG = process.argv.includes("--dialog");
const outDir = process.argv.slice(2).find((a) => !a.startsWith("--")) ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-7b-local-apps");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), join(repoRoot, "..", "shiner", "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-7b-"));
const workDir = mkdtempSync(join(tmpdir(), "works-fase-34-7b-srv-"));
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
const HOSTILE_TITLE = "Dev &lt;script&gt;alert(1)&lt;/script&gt; app";
const portA = await freePort(); // dijalankan dari terminal Works → "This workspace"
const portB = await freePort(); // dijalankan langsung → "running in other workspaces"
const alive = async (p) => fetch(`http://127.0.0.1:${p}/`).then(() => true, () => false);
const serverB = spawn(process.execPath, [serverFile, String(portB), "Other app"], { stdio: "ignore" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
if (!DIALOG) env.WORKS_TEST_STOP_LOCAL_APP = "1";
else delete env.WORKS_TEST_STOP_LOCAL_APP;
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
async function open({ theme, hash = "#/chat", local = "on" }) {
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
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

  // Server A lewat terminal Works (cmd) — atribusi via pohon proses terminal + URL dari keluaran.
  for (const theme of ["light", "dark"]) {
    await open({ theme });
    await wake();
    check(`[${theme}] halaman tab baru`, await waitFor(() => has('[data-new-tab-page="tab-b1"]'), 15_000));
    check(`[${theme}] data-theme`, await ev(`document.documentElement.dataset.theme === ${JSON.stringify(theme)}`));
    await startA(theme);

    if (DIALOG) {
      const row = await waitFor(() => has(`[data-local-app="${portA}"]`), 20_000);
      check(`[${theme}] entri tampil (mode dialog)`, row);
      // Klik Stop → dialog native menunggu. Tangkap lalu batalkan dengan Esc.
      await ev(`document.querySelector('[data-local-app="${portA}"] button[aria-label^="Stop"]')?.click()`);
      await sleep(1200);
      screenShot(`c-stop-confirm-${theme}`);
      sendEsc();
      await sleep(1000);
      check(`[${theme}] batal di dialog: server tetap hidup`, await alive(portA));
      continue;
    }

    // (a) entri di This workspace
    const row = await waitFor(() => has(`[data-local-app="${portA}"]`), 20_000);
    check(`[${theme}] entri server A tampil`, row);
    const text = await ev(`document.querySelector('[data-local-app="${portA}"]')?.innerText ?? ""`);
    check(`[${theme}] alamat tampil`, text.includes(`localhost:${portA}`) || text.includes(`:${portA}`), text.replace(/\s+/g, " ").slice(0, 120));
    check(`[${theme}] judul tampil sebagai teks (tanpa elemen script)`, /alert\(1\)/.test(text) && !(await has("[data-local-apps] script")));
    check(`[${theme}] server B tidak di This workspace`, !(await has(`[data-local-app="${portB}"]`)));
    const others = await ev(`document.querySelector('[data-local-others]')?.innerText ?? ""`);
    check(`[${theme}] "N running in other workspaces"`, /\d+ running in other workspaces/.test(others), others.replace(/\s+/g, " "));
    await domShot(`a-this-workspace-${theme}`);
    await mouseClick("[data-local-others] button");
    await sleep(400);
    check(`[${theme}] daftar lain berisi port B`, (await ev(`document.querySelector('[data-local-others]')?.innerText ?? ""`)).includes(String(portB)));
    await domShot(`b-other-workspaces-${theme}`);

    // Klik entri → tab menuju URL
    await mouseClick(`[data-local-app="${portA}"] button[aria-label^="Open"]`);
    const opened = await waitFor(async () => (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).some((t) => t.type === "page" && t.url.includes(`:${portA}`)), 15_000);
    check(`[${theme}] klik entri membuka URL di browser Works`, opened);
  }

  if (!DIALOG) {
    // Setting: matikan → tidak ada seksi, tidak ada scan (daftar kosong dari main).
    await open({ theme: "light", hash: "#/settings?section=browser" });
    const sw = await waitFor(() => ev(`[...document.querySelectorAll('[role=switch]')].some((s) => /Show local apps on the new tab page/.test(s.getAttribute("aria-label") ?? s.closest("div")?.innerText ?? ""))`), 15_000);
    check("setting 'Show local apps' tampil", sw);
    await domShot("e-settings-light");
    await open({ theme: "dark", hash: "#/settings?section=browser" });
    await domShot("e-settings-dark");

    await open({ theme: "light" });
    await wake();
    await startA("setting");
    await waitFor(() => has(`[data-local-app="${portA}"]`), 20_000);
    // Matikan lewat kontrol Settings (bukan localStorage langsung) agar jalur UI→main teruji.
    await ev(`(window.__worksReloading = true, location.hash = "#/settings?section=browser")`);
    await waitFor(() => ev(`[...document.querySelectorAll('[role=switch]')].length > 0`), 10_000);
    await ev(`(() => { const s = [...document.querySelectorAll('[role=switch]')].find((x) => /local apps/i.test((x.getAttribute("aria-label") ?? "") + (x.closest("div")?.parentElement?.innerText ?? ""))); s?.click(); })()`);
    await sleep(500);
    check("setting off tersimpan", (await ev(`localStorage.getItem("works.localApps")`)) === "off");
    const listed = await ev(`window.works.desktop.localApps.list()`);
    check("setting off: main tidak memindai (apps kosong, enabled=false)", listed && listed.enabled === false && listed.apps.length === 0 && listed.others.length === 0, JSON.stringify(listed)?.slice(0, 120));
    await open({ theme: "light", local: "off" });
    await wake();
    await sleep(2500);
    check("setting off: seksi tersembunyi", !(await has("[data-local-apps]")));
    // Nyalakan kembali.
    await open({ theme: "light", local: "on" });
    await wake();

    // Stop dengan konfirmasi otomatis
    await startA("stop");
    check("Stop: server A hidup sebelum Stop", await alive(portA));
    await waitFor(() => has(`[data-local-app="${portA}"]`), 20_000);
    await ev(`document.querySelector('[data-local-app="${portA}"] button[aria-label^="Stop"]')?.click()`);
    const gone = await waitFor(async () => !(await alive(portA)), 15_000);
    check("Stop: server A mati", gone, await ev(`document.querySelector("[data-local-apps]")?.innerText?.replace(/\\s+/g, " ") ?? "tanpa seksi"`));
    check("Stop: server B (proses lain) tetap hidup", await alive(portB));
    await waitFor(() => ev(`!document.querySelector('[data-local-app="${portA}"]')`), 15_000);
    check("Stop: entri hilang dari halaman", !(await has(`[data-local-app="${portA}"]`)));
    await domShot("d-after-stop-light");
    await ev(`localStorage.setItem("works.theme", "dark"), window.works.desktop.setTheme("dark")`);
    await sleep(600);
    await domShot("d-after-stop-dark");
    await ev(`localStorage.setItem("works.theme", "light"), window.works.desktop.setTheme("light")`);

    // Audit
    const audit = await apiGet("/api/audit?limit=20&tool=local_app:stop");
    const entry = (audit.entries ?? [])[0];
    const dump = JSON.stringify(entry ?? {});
    check("audit: entri Stop tercatat", entry && dump.includes(String(portA)) && /stopped/.test(dump), dump.slice(0, 200));
    check("audit: tanpa command line dan judul halaman", entry && !/server\.js|alert\(1\)|Dev /.test(dump));

    // (f) keadaan kosong
    await waitFor(() => has("[data-local-apps-empty]"), 15_000);
    check("keadaan kosong tampil", await has("[data-local-apps-empty]"), await ev(`document.querySelector("[data-local-apps]")?.innerText ?? "tidak ada seksi"`));
    await domShot("f-empty-light");
    await open({ theme: "dark" });
    await wake();
    await waitFor(() => has("[data-local-apps-empty]"), 15_000);
    await domShot("f-empty-dark");
  }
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
