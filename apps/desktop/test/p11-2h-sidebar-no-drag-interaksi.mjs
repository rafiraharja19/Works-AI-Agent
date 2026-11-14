/**
 * Uji 11.2h: tombol lipat sidebar harus bisa diklik MOUSE NYATA. Tes lama memakai .click()/CDP yang melewati hit-test OS, sehingga wilayah
 * `-webkit-app-region: drag` di bawah tombol tidak pernah terdeteksi. Di sini:
 *   1. gaya terhitung: kontrol interaktif di header sidebar = no-drag, area kosong header = drag;
 *   2. klik OS nyata (user32 SetCursorPos + mouse_event, jendela di depan) pada Collapse -> rail 56 px, Expand -> 280 px;
 *   3. Ctrl+\ nyata (keybd_event) tetap bersiklus expanded -> rail -> hidden -> expanded;
 *   di 1280 dan 1712 px, tema terang dan gelap. Data seed SEMENTARA (WORKS_DATA_DIR). Jendela Electron harus terlihat dan tidak ditutupi aplikasi lain.
 *
 *   node test/p11-2h-sidebar-no-drag-interaksi.mjs   (butuh `npm run build` di apps/ui; P112H_OUT = folder screenshot; hanya Windows)
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

if (process.platform !== "win32") {
  console.log("dilewati: klik OS nyata hanya untuk Windows");
  process.exit(0);
}
const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p112h-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P112H_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
let page;
let hwnd = 0; // pegangan jendela Works, dicari sekali lewat PowerShell lalu dipakai ulang
async function waitFor(fn, timeout = 20_000) {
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
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `p11-2h-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

/** Satu proses PowerShell per aksi: bawa jendela ke depan lalu kirim input OS nyata. action = click:<x>,<y> (piksel fisik layar) | resize:<w>,<h> | ctrlbackslash. */
function osInput(action) {
  const script = `
Add-Type -Namespace W -Name U -MemberDefinition '
[DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
[DllImport("user32.dll")] public static extern bool ShowWindow(IntPtr h, int c);
[DllImport("user32.dll")] public static extern bool IsIconic(IntPtr h);
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool MoveWindow(IntPtr h, int x, int y, int w, int ht, bool r);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int ht, uint f);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern IntPtr WindowFromPoint(long pt);
[DllImport("user32.dll")] public static extern IntPtr GetAncestor(IntPtr h, uint f);
[DllImport("user32.dll")] public static extern bool SetCursorPos(int x, int y);
[DllImport("user32.dll")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e);
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr e);'
[void][W.U]::SetProcessDPIAware()
# proses browser = electron.exe tanpa --type= yang argumennya memuat folder apps/desktop worktree ini; SystemInfo.getProcessInfo tidak memberi pid pemilik jendela
$h = [IntPtr]${hwnd}
if ($h -eq 0) {
  $pids = @(Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | ? { $_.CommandLine -like '*${desktopDir}*' -and $_.CommandLine -notlike '*--type=*' } | % { $_.ProcessId })
  foreach ($i in $pids) { $m = (Get-Process -Id $i).MainWindowHandle; if ($m -ne 0) { $h = $m } }
}
[Console]::Out.WriteLine('HWND=' + $h)
if ($h -eq 0) { [Console]::Error.WriteLine('jendela Works tidak ditemukan');  exit 4 }
if ([W.U]::IsIconic($h)) { [void][W.U]::ShowWindow($h, 9) }
[W.U]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W.U]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)  # Alt: izinkan SetForegroundWindow
[void][W.U]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x43)  # HWND_TOPMOST, NOMOVE|NOSIZE|SHOWWINDOW: pasti tidak tertutup
[void][W.U]::SetForegroundWindow($h)
Start-Sleep -Milliseconds 400
$a = '${action}'
if ($a.StartsWith('click:')) {
  $xy = $a.Substring(6).Split(',')
  [void][W.U]::SetCursorPos([int]$xy[0], [int]$xy[1]); Start-Sleep -Milliseconds 150
  $top = [W.U]::GetAncestor([W.U]::WindowFromPoint([long]([int]$xy[0] + ([long][int]$xy[1] -shl 32))), 2)
  if ($top -ne $h) { $q = $null; try { $q = Get-Process | ? { $_.MainWindowHandle -eq $top } | select -First 1 } catch {}; [Console]::Error.WriteLine('jendela Works bukan yang ada di titik klik; klik dibatalkan. diminta=' + $h + ' di titik=' + $top + ' proses=' + $q.ProcessName + ' / ' + $q.MainWindowTitle); exit 3 }
  [W.U]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60; [W.U]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)
} elseif ($a.StartsWith('resize:')) {
  $wh = $a.Substring(7).Split(',')
  [void][W.U]::ShowWindow($h, 1)
  [void][W.U]::MoveWindow($h, 20, 20, [int]$wh[0], [int]$wh[1], $true)
} elseif ($a -eq 'ctrlbackslash') {
  if ([W.U]::GetForegroundWindow() -ne $h) { Write-Error 'Works bukan jendela depan; tombol dibatalkan'; exit 3 }
  [W.U]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero); [W.U]::keybd_event(0xDC, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60
  [W.U]::keybd_event(0xDC, 0, 2, [UIntPtr]::Zero); [W.U]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)
}`;
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", windowsHide: true });
  const found = /HWND=(\d+)/.exec(String(r.stdout));
  if (found) hwnd = Number(found[1]);
  if (r.status !== 0) throw new Error(`osInput ${action}: ${String(r.stderr).slice(-350).replace(/\s+/g, " ")}`);
}

/** Kalibrasi: klik OS nyata pada tebakan lalu baca clientX/clientY di halaman -> asal piksel layar dan skala. */
let origin = null;
async function calibrate() {
  await ev(`window.__clicks = []; document.addEventListener("mousedown", (e) => window.__clicks.push([e.clientX, e.clientY]), true)`);
  const b = await ev(`({ x: window.screenX, y: window.screenY, dpr: window.devicePixelRatio })`);
  const gx = Math.round(b.x * b.dpr) + 400;
  const gy = Math.round(b.y * b.dpr) + 400;
  osInput(`click:${gx},${gy}`);
  await sleep(400);
  console.log(`  kalibrasi: screenX=${b.x} screenY=${b.y} dpr=${b.dpr} klik=${gx},${gy} inner=${await ev('innerWidth+"x"+innerHeight')} fokus=${await ev('document.hasFocus()')}`);
  const hit = await ev(`window.__clicks.at(-1) || null`);
  if (!hit) return false;
  origin = { x: gx - hit[0] * b.dpr, y: gy - hit[1] * b.dpr, dpr: b.dpr };
  return true;
}
/** Klik OS nyata di tengah elemen; mengembalikan elemen yang benar-benar menerima mousedown (target) agar tertangkap bila ditelan. */
async function realClick(selector) {
  const rect = await ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await ev(`window.__clicks = []`);
  osInput(`click:${Math.round(origin.x + rect.x * origin.dpr)},${Math.round(origin.y + rect.y * origin.dpr)}`);
  await sleep(700);
  return true;
}
const sidebarWidth = () => ev(`Math.round(document.querySelector("aside[data-sidebar-mode]")?.getBoundingClientRect().width ?? -1)`);
const sidebarMode = () => ev(`document.querySelector("aside[data-sidebar-mode]")?.dataset.sidebarMode ?? null`);

async function suite(theme, width) {
  console.log(`\n== tema ${theme}, lebar ${width} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.removeItem("works.sidebarRail"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const dpr = await ev(`window.devicePixelRatio`);
  const screenFits = (await ev(`screen.availWidth`)) >= width + 16;
  if (screenFits) {
    await page.send("Emulation.clearDeviceMetricsOverride");
    osInput(`resize:${Math.round((width + 16) * dpr)},${Math.round(860 * dpr)}`); // +16: bingkai tak terlihat
    await sleep(600);
    const off = width - (await ev(`window.innerWidth`));
    if (off !== 0) osInput(`resize:${Math.round((width + 16 + off) * dpr)},${Math.round(860 * dpr)}`);
    await sleep(600);
  } else {
    // layar lebih sempit dari lebar yang diminta: jendela nyata tidak muat, jadi hanya gaya terhitung (emulasi) yang bisa diperiksa
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 860, deviceScaleFactor: dpr, mobile: false });
    await sleep(400);
    console.log(`  layar ${await ev("screen.availWidth")} px < ${width}: klik OS nyata dilewati, hanya gaya terhitung`);
  }
  console.log(`  innerWidth=${await ev("window.innerWidth")}`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("aside[data-sidebar-mode]")`));
  await sleep(1200);
  const regionsOnly = !screenFits;
  if (!regionsOnly && !(await calibrate())) return check("kalibrasi klik OS: jendela tidak menerima klik nyata (tertutup/tidak di depan?)", false);

  // 1. gaya terhitung
  const regions = await ev(`(() => {
    const head = document.querySelector("aside[data-sidebar-mode] .app-toolbar-drag");
    const controls = [...head.querySelectorAll("button, a, input, select, textarea, [role=button], [data-no-drag]")].filter((e) => e.getBoundingClientRect().width > 0);
    return { head: getComputedStyle(head).getPropertyValue("-webkit-app-region"), controls: controls.map((e) => [e.getAttribute("aria-label") || e.tagName, getComputedStyle(e).getPropertyValue("-webkit-app-region")]) };
  })()`);
  check("area kosong header sidebar tetap drag", regions.head === "drag", regions.head);
  check("semua kontrol interaktif di header sidebar no-drag", regions.controls.length > 0 && regions.controls.every(([, r]) => r === "no-drag"), JSON.stringify(regions.controls));

  if (regionsOnly) return;
  // 2. klik OS nyata
  check("mulai dari 280 px", (await sidebarWidth()) === 280, String(await sidebarWidth()));
  await shot(`${theme}-${width}-1-expanded`);
  check("klik nyata Collapse ditemukan", await realClick(`aside[data-sidebar-mode] button[aria-label="Collapse sidebar"]`));
  const collapsedTo = await waitFor(async () => (await sidebarWidth()) === 56, 3000);
  check("klik OS nyata pada Collapse -> rail 56 px", Boolean(collapsedTo), `lebar ${await sidebarWidth()}`);
  await shot(`${theme}-${width}-2-rail`);
  check("klik nyata Expand ditemukan", await realClick(`aside[data-sidebar-mode] button[aria-label="Expand sidebar"]`));
  const expandedTo = await waitFor(async () => (await sidebarWidth()) === 280, 3000);
  check("klik OS nyata pada Expand -> 280 px", Boolean(expandedTo), `lebar ${await sidebarWidth()}`);

  // 3. Ctrl+\ nyata
  const seen = [await sidebarMode()];
  for (let i = 0; i < 3; i++) {
    osInput("ctrlbackslash");
    await sleep(500);
    seen.push(await sidebarMode());
  }
  check("Ctrl+\\ nyata bersiklus expanded -> rail -> hidden -> expanded", JSON.stringify(seen) === JSON.stringify(["expanded", "rail", "hidden", "expanded"]), JSON.stringify(seen));
  await shot(`${theme}-${width}-3-akhir`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const width of [1280, 1712]) for (const theme of ["light", "dark"]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
