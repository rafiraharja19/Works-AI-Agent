/**
 * 34.19: Save a copy saat layanan Works mati, di Electron nyata lewat CDP. Backend milik skrip ini dimatikan skrip ini.
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\Works.
 *
 *   node test/34-19-salinan-darurat-interaksi.mjs   (butuh `npm run build` di apps/ui)
 *   OFFICE_SAMPLES = folder berisi contoh.docx; FP_OUT = folder tangkapan layar.
 *
 * Dialog bawaan Windows ditangkap lewat PrintWindow, hanya jendela dialog milik proses yang dijalankan skrip ini.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const samples = process.env.OFFICE_SAMPLES ?? "D:\\Works-AI-Agent\\_tmp-uji-office-34-19a\\samples";
const outDir = process.env.FP_OUT ?? join(repoRoot, "docs", "design", "screenshots", "34-19-salinan-darurat");
mkdirSync(outDir, { recursive: true });

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-3419s-")));
const garden = join(temp, "Garden");
const dataDir = join(temp, "data");
for (const dir of [garden, dataDir]) mkdirSync(dir);
const sha = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");

const results = [];
const check = (name, ok, detail = "") => {
  results.push(Boolean(ok));
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${!ok && detail ? ` — ${String(detail).slice(0, 300)}` : ""}`);
};
async function waitFor(fn, timeout = 30_000) {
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
  return false;
}

execFileSync(python, ["-I", "-c", `import sys; sys.path.insert(0, sys.argv[1])
from store import audit, db
db.reset()
audit.add_folder(sys.argv[2], "readwrite")`, agentDir, garden], { env: { ...process.env, WORKS_DATA_DIR: dataDir } });
const plain = join(garden, "Plan.docx");
// Tanpa grafik: dokumen kecil yang cepat dimuat.
execFileSync(python, ["-I", "-c", `import re, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as a, zipfile.ZipFile(sys.argv[2], "w") as b:
    for item in a.infolist():
        data = a.read(item)
        if item.filename == "word/document.xml": data = re.sub(rb"<w:drawing>.*?</w:drawing>", b"", data, flags=re.S)
        b.writestr(item, data)`, join(samples, "contoh.docx"), plain]);
const list = join(garden, "List.csv");
writeFileSync(list, "code,name\r\n1,a\r\n");
const textOf = (path) =>
  path.endsWith(".csv")
    ? readFileSync(path, "utf8")
    : execFileSync(python, ["-I", "-c", `import sys, zipfile, re; print("".join(re.findall("<w:t(?: [^>]*)?>([^<]*)</w:t>", zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())))`, path], { encoding: "utf8", env: { ...process.env, PYTHONIOENCODING: "utf-8" } });

const baseEnv = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_FILE_EDIT_CONFIRM: "0" };
for (const name of ["ELECTRON_RUN_AS_NODE", "WORKS_TEST_UNSAVED_RESPONSE", "WORKS_TEST_CRASH_RESPONSE", "WORKS_TEST_SAVE_PATH"]) delete baseEnv[name];
let electron, exited, page;

async function launch(savePath) {
  const port = await freePort();
  const env = { ...baseEnv, WORKS_DEBUG_PORT: String(port), WORKS_TEST_SAVE_PATH: savePath };
  electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir, "--enable-logging"], { env, stdio: ["ignore", "pipe", "pipe"] });
  for (const stream of [electron.stdout, electron.stderr]) createInterface({ input: stream }).on("line", (line) => process.env.FP_LOG && console.log(`    [app] ${line.slice(0, 300)}`));
  exited = new Promise((done) => electron.once("exit", done));
  await attach(port);
  return port;
}

async function attach(port) {
  page = await waitForPage(port, { timeout: 240_000 }); // mesin sibuk: backend lambat mulai
  await waitFor(() => ev("!!window.works?.desktop?.files && !!window.works?.apiBase"), 60_000);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await size(1280);
  await ev(`(localStorage.setItem("works.setup.skipped", "1"), location.hash = "#/chat")`);
  await reloadClean();
}

async function stop() {
  page.close();
  killProcessTree(electron); // hanya pohon proses yang dijalankan skrip ini
  await exited;
}

const ev = (expression) => page.evaluate(expression);
const size = (width, height = 800) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
const ready = () => waitFor(() => ev(`!window.__old && !!document.querySelector('button[aria-label="New tab"]')`), 60_000);
const reloadClean = async () => {
  await ev("window.__old = 1");
  await page.send("Page.reload");
  await ready();
};
const click = async (selector) => {
  // Posisi harus diam dulu: daftar dan menu masih bergeser saat dimuat.
  let last = "";
  const box = await waitFor(async () => {
    const now = await ev(`(() => { const e = ${selector}; if (!e) return null; e.scrollIntoView({ block: "nearest" }); const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`);
    const same = now && JSON.stringify(now) === last;
    last = JSON.stringify(now);
    if (!same) await sleep(200);
    return same ? now : null;
  }, 60_000);
  if (!box) throw new Error(`elemen tidak ada: ${selector.slice(0, 160)}`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: box.x, y: box.y, button: "left", clickCount: 1 });
};
const key = async (name, code, keyCode, modifiers = 0) => {
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: name, code, windowsVirtualKeyCode: keyCode, modifiers });
};
const button = (label) => `[...document.querySelectorAll("button")].find((b) => !b.disabled && b.textContent.trim() === ${JSON.stringify(label)})`;
const has = (text) => ev(`document.body.innerText.includes(${JSON.stringify(text)})`);
const unsaved = () => ev("window.__worksUnsaved?.() ?? 0");
const openFile = async (path) => {
  await click(`document.querySelector('[data-pane-group] button[aria-label="New tab"]')`);
  await waitFor(() => ev("document.activeElement?.tagName === 'INPUT'"), 10_000);
  await page.send("Input.insertText", { text: path });
  await click(`[...document.querySelectorAll('[role="option"], [role="menuitem"], button')].find((e) => e.textContent.includes(${JSON.stringify(`Open file: ${path}`)}))`);
};
const theme = (value) => ev(`(localStorage.setItem("works.theme", "${value}"), document.documentElement.dataset.theme = "${value}", window.works.desktop.setTheme("${value}"), true)`);
const shots = async (name) => {
  for (const [mode, width, suffix] of [["light", 1280, "terang-1280"], ["dark", 1280, "gelap-1280"], ["light", 720, "terang-720"], ["dark", 720, "gelap-720"]]) {
    await size(width);
    await theme(mode);
    await sleep(1200);
    check(`${name} ${suffix}: tanpa gulir mendatar`, await ev("document.scrollingElement.scrollWidth <= innerWidth"));
    const shot = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(outDir, `${name}-${suffix}.png`), Buffer.from(shot.data, "base64"));
  }
  await size(1280);
  await theme("light");
};
/** Tunggu dialog bawaan milik `pid`, simpan gambarnya, lalu tutup (sama dengan Cancel). Mengembalikan judulnya. */
function nativeDialog(pid, file) {
  const script = `$ErrorActionPreference = "Stop"
Add-Type -AssemblyName System.Drawing
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class W {
  public delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] public static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] public static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr h, out RECT r);
  [DllImport("user32.dll")] public static extern bool PrintWindow(IntPtr h, IntPtr dc, uint flags);
  [DllImport("user32.dll")] public static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  [DllImport("user32.dll")] public static extern bool SetProcessDPIAware();
  public struct RECT { public int L, T, R, B; }
  public static IntPtr Find(uint pid) {
    IntPtr found = IntPtr.Zero;
    EnumWindows((h, l) => { uint p; GetWindowThreadProcessId(h, out p); var c = new StringBuilder(64); GetClassName(h, c, 64);
      if (p == pid && c.ToString() == "#32770" && IsWindowVisible(h)) { found = h; return false; } return true; }, IntPtr.Zero);
    return found;
  }
}
"@
[void][W]::SetProcessDPIAware()
$h = [IntPtr]::Zero
foreach ($i in 1..100) { $h = [W]::Find([uint32]$env:DIALOG_PID); if ($h -ne [IntPtr]::Zero) { break }; Start-Sleep -Milliseconds 200 }
if ($h -eq [IntPtr]::Zero) { "TIDAK-ADA"; exit 0 }
Start-Sleep -Milliseconds 700
$title = New-Object System.Text.StringBuilder 256
[void][W]::GetWindowText($h, $title, 256)
$r = New-Object W+RECT
[void][W]::GetWindowRect($h, [ref]$r)
$bitmap = New-Object System.Drawing.Bitmap ($r.R - $r.L), ($r.B - $r.T)
$g = [System.Drawing.Graphics]::FromImage($bitmap)
$dc = $g.GetHdc()
[void][W]::PrintWindow($h, $dc, 2)
$g.ReleaseHdc($dc)
$bitmap.Save($env:DIALOG_FILE, [System.Drawing.Imaging.ImageFormat]::Png)
[void][W]::PostMessage($h, 0x10, [IntPtr]::Zero, [IntPtr]::Zero)
$title.ToString()`;
  return execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { encoding: "utf8", timeout: 90_000, env: { ...process.env, DIALOG_PID: String(pid), DIALOG_FILE: join(outDir, file) } }).trim();
}

const api = (path) => ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => ({ status: r.status }))`);
const findLog = () => readdirSync(temp, { recursive: true }).find((name) => String(name).endsWith("desktop.log"));
const tab = (name) => `[...document.querySelectorAll('[role="tab"]')].find((e) => e.textContent.includes("${name}"))`;
const picture = async (name) => {
  for (const mode of ["light", "dark"]) {
    await theme(mode);
    await sleep(1000);
    const shot = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(outDir, `${name}-${mode === "light" ? "terang" : "gelap"}.png`), Buffer.from(shot.data, "base64"));
  }
  await theme("light");
};
const EDITOR_TEXT = `[...document.querySelectorAll(".docx-editor .docx-page span")].find((s) => s.textContent.trim().length > 5)`;
const kinds = [
  {
    kind: "docx",
    original: plain,
    type: async () => {
      check("editor memuat dokumen", await waitFor(() => ev(`!!(${EDITOR_TEXT})`), 180_000));
      await sleep(3000);
      await click(EDITOR_TEXT);
      await sleep(300);
      await page.send("Input.insertText", { text: "DARURAT " });
    },
  },
  {
    kind: "csv",
    original: list,
    type: async () => {
      await click(`document.querySelector('[data-cell="B2"]')`);
      await click(`document.querySelector('textarea[aria-label="Cell value"]')`);
      await page.send("Input.insertText", { text: "DARURAT" });
      await key("Tab", "Tab", 9);
    },
  },
];

try {
  for (const { kind, original, type } of kinds) {
    console.log(`.${kind}: backend dimatikan skrip ini`);
    const copy = join(garden, `salinan.${kind}`);
    const before = sha(original);
    const port = await launch(copy);
    await theme("light");
    await openFile(original);
    await waitFor(() => ev(`!!(${button("Edit")})`), 90_000);
    await click(button("Edit"));
    await type();
    check("belum disimpan", await waitFor(async () => (await unsaved()) === 1, 30_000));
    // Hanya anak Electron milik skrip ini.
    execFileSync("powershell", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "ParentProcessId=${electron.pid}" | Where-Object { $_.CommandLine -like '*main.py*' } | ForEach-Object { taskkill /PID $_.ProcessId /T /F }`]);
    check("dialog agen berhenti muncul", nativeDialog(electron.pid, `mati-agen-${kind}.png`) !== "TIDAK-ADA"); // ditutup = Quit
    await sleep(1500);
    check("dialog Quit muncul", nativeDialog(electron.pid, `dialog-quit-${kind}.png`) === "Quit Works"); // ditutup = Cancel
    await sleep(1500);
    check("Cancel: suntingan tetap", (await unsaved()) === 1);
    check("backend memang mati", await ev(`fetch(window.works.apiBase + "/api/health").then(() => false, () => true)`));
    await theme("dark");
    await ev("void setTimeout(() => window.works.desktop.restartBackend(), 500)");
    check("dialog Restart muncul (gelap)", nativeDialog(electron.pid, `dialog-restart-gelap-${kind}.png`) === "Restart Works");
    await theme("light");
    await sleep(1500);

    await click(button("Save"));
    check("spanduk menawarkan Save a copy", await waitFor(() => ev(`!!(${button("Save a copy")})`), 60_000));
    await picture(`spanduk-${kind}`);
    await click(button("Save a copy"));
    check("berkas baru dibuat", await waitFor(() => existsSync(copy), 60_000));
    await sleep(1500);
    check("berkas baru memuat ketikan", textOf(copy).includes("DARURAT"));
    check("berkas asli tidak berubah", sha(original) === before);
    check("tab tetap belum disimpan", (await unsaved()) === 1);
    const log = findLog();
    const lines = log ? readFileSync(join(temp, log), "utf8").split("\n").filter((line) => line.includes(`${kind} copy saved while the Works service was stopped`)) : [];
    check("dicatat di desktop.log tanpa nama berkas", lines.length === 1 && !lines[0].includes("salinan"), `${log} ${lines.join(" | ")}`);
    const made = sha(copy);
    await click(button("Save a copy"));
    check("tujuan yang sudah ada ditolak", await waitFor(() => has("That file already exists"), 60_000));
    check("salinan pertama tidak tertimpa", sha(copy) === made);
    await picture(`sudah-ada-${kind}`);

    // Mulai ulang: buang suntingan, lalu Restart Works.
    await click(tab(original.split("\\").pop()));
    await key("w", "KeyW", 87, 2);
    await waitFor(() => ev(`!!(${button("Don't save")})`), 30_000);
    await click(button("Don't save"));
    await waitFor(async () => (await unsaved()) === 0, 10_000);
    await ev(`location.hash = "#/settings?section=desktop"`);
    await waitFor(() => ev(`!!(${button("Restart Works")})`), 60_000);
    await click(button("Restart Works"));
    await waitFor(() => ev(`!!(${button("Restart")})`), 10_000);
    await ev("window.__old = 1");
    await click(button("Restart"));
    page.close();
    await sleep(5000);
    await attach(port);
    check("mulai ulang: backend hidup lagi", (await api("/api/bot-teams")).status === 200);
    check("sesudah mulai ulang: asli tetap, salinan tetap", sha(original) === before && sha(copy) === made);
    await stop();
  }
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  killProcessTree(electron);
  await exited;
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (error) {
    console.log(`folder sementara tersisa: ${temp} (${error.code})`);
  }
  const bad = results.filter((ok) => !ok).length;
  console.log(`\n${results.length - bad}/${results.length} lulus`);
  process.exit(bad ? 1 : 0);
}
