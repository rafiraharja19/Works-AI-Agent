/**
 * Uji 22U U-menu (D-01) di Electron nyata: Ctrl+W OS nyata (keybd_event, lewat menu aplikasi seperti pengguna).
 *   1. Dengan side chat aktif: tab side chat tertutup, jendela utama TETAP terlihat.
 *   2. Tanpa side chat: Ctrl+W = Close Window (jendela tidak lagi terlihat; Works tetap hidup di tray).
 * Data SEMENTARA (seed audit); jangan %APPDATA%\Works. Ambil slot Electron sebelum menjalankan (D:/VSCode/.electron-slots).
 *
 *   node test/u22-menu-ctrlw-interaksi.mjs   (butuh apps/ui/dist atau WORKS_UI_DIR, dan Python backend)
 */
import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-u22menu-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (!env.WORKS_UI_DIR && !existsSync(join(repoRoot, "apps", "ui", "dist"))) env.WORKS_UI_DIR = "D:/VSCode/Works-AI-Agent/apps/ui/dist";
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(repoRoot, "docs", "status", "komparasi", "bukti", "22u-menu");
mkdirSync(outDir, { recursive: true });
let page;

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

/** Jendela utama = electron.exe tanpa --type= yang argumennya memuat folder apps/desktop ini. */
let hwnd = 0;
function os(action) {
  const script = `
Add-Type -Name U -Namespace W -MemberDefinition '
[DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
[DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
[DllImport("user32.dll")] public static extern bool SetWindowPos(IntPtr h, IntPtr a, int x, int y, int cx, int cy, uint f);
[DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")] public static extern void keybd_event(byte vk, byte scan, uint flags, UIntPtr e);'
$h = [IntPtr]${hwnd}
if ($h -eq 0) {
  $pids = @(Get-CimInstance Win32_Process -Filter "Name='electron.exe'" | ? { $_.CommandLine -like '*${desktopDir}*' -and $_.CommandLine -notlike '*--type=*' } | % { $_.ProcessId })
  foreach ($i in $pids) { $m = (Get-Process -Id $i).MainWindowHandle; if ($m -ne 0) { $h = $m } }
}
[Console]::Out.WriteLine('HWND=' + $h)
if ($h -eq 0) { [Console]::Error.WriteLine('jendela Works tidak ditemukan'); exit 4 }
$a = '${action}'
if ($a -eq 'visible') { [Console]::Out.WriteLine('VISIBLE=' + [W.U]::IsWindowVisible($h)) }
if ($a -eq 'ctrlw') {
  [W.U]::keybd_event(0x12, 0, 0, [UIntPtr]::Zero); [W.U]::keybd_event(0x12, 0, 2, [UIntPtr]::Zero)
  [void][W.U]::SetWindowPos($h, [IntPtr](-1), 0, 0, 0, 0, 0x43)
  [void][W.U]::SetForegroundWindow($h)
  Start-Sleep -Milliseconds 400
  if ([W.U]::GetForegroundWindow() -ne $h) { [Console]::Error.WriteLine('Works bukan jendela depan; tombol dibatalkan'); exit 3 }
  [W.U]::keybd_event(0x11, 0, 0, [UIntPtr]::Zero); [W.U]::keybd_event(0x57, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 60
  [W.U]::keybd_event(0x57, 0, 2, [UIntPtr]::Zero); [W.U]::keybd_event(0x11, 0, 2, [UIntPtr]::Zero)
}`;
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", windowsHide: true });
  const found = /HWND=(\d+)/.exec(String(r.stdout));
  if (found && Number(found[1])) hwnd = Number(found[1]);
  if (r.status !== 0) throw new Error(`os ${action}: ${String(r.stderr).slice(-300).replace(/\s+/g, " ")}`);
  return /VISIBLE=True/.test(String(r.stdout));
}

async function key(keyName, { ctrl = false, code = keyName, vk = 0 } = {}) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const tabs = () => ev(`document.querySelectorAll("[data-side-chat-tab]").length`);

try {
  page = await waitFor(async () => connectPage(port), 150_000);
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  console.log("  . terhubung");
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return (b.conversations ?? b.items ?? b)[0]?.id; })()`);
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
  await sleep(1500);
  console.log("  . chat siap");

  // 1. Dengan side chat.
  await key(";", { ctrl: true, code: "Semicolon", vk: 186 });
  const before = await waitFor(async () => (await tabs()) || null, 5000);
  check("side chat terbuka (>= 1 tab)", before >= 1, `tab=${before}`);
  await sleep(600);
  await ev(`document.querySelector("[data-side-chat] [role=textbox]")?.focus()`);
  check("fokus di dalam side chat", await ev(`!!document.activeElement?.closest("[data-side-chat]")`), await ev(`document.activeElement?.outerHTML?.slice(0, 80)`));
  os("ctrlw");
  await sleep(800);
  check("Ctrl+W dengan side chat: tab tertutup", (await tabs()) === before - 1, `tab=${await tabs()} (sebelum ${before})`);
  check("Ctrl+W dengan side chat: jendela utama TETAP terlihat", os("visible") === true);
  await shot("ctrlw-dengan-side-chat");

  // 2. Tanpa side chat: Close Window.
  for (let i = await tabs(); i > 0; i--) { await ev(`document.querySelector("[data-side-chat] [role=textbox]")?.focus()`); os("ctrlw"); await sleep(500); }
  check("semua tab side chat tertutup", (await tabs()) === 0);
  check("jendela utama masih terlihat sebelum Ctrl+W terakhir", os("visible") === true);
  await ev(`document.querySelector("[data-composer-input]")?.focus()`);
  os("ctrlw");
  await sleep(1000);
  check("Ctrl+W tanpa side chat: Close Window (jendela tidak terlihat)", os("visible") === false);
} catch (error) {
  check("uji berjalan sampai selesai", false, String(error?.stack ?? error));
} finally {
  page?.close?.();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
