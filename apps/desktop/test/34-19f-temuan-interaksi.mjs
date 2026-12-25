/**
 * Uji perbaikan temuan audit 34.19 (T1, S1, S2, S3, R3) di Electron nyata lewat CDP.
 * Data dan folder uji SEMENTARA; tidak menyentuh %APPDATA%\Works.
 *
 *   node test/34-19f-temuan-interaksi.mjs   (butuh `npm run build` di apps/ui)
 *   OFFICE_SAMPLES = folder berisi contoh.docx; FP_OUT = folder tangkapan layar; PARAGRAPHS = besar dokumen T1.
 *
 * Dialog bawaan Windows ditangkap lewat PrintWindow, hanya jendela dialog milik proses yang dijalankan skrip ini.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
const outDir = process.env.FP_OUT ?? join(repoRoot, "docs", "design", "screenshots", "34-19f-temuan");
mkdirSync(outDir, { recursive: true });

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-3419f-")));
const garden = join(temp, "Garden");
const dataDir = join(temp, "data");
for (const dir of [garden, dataDir]) mkdirSync(dir);
const big = join(garden, "Big.docx");
const plan = join(garden, "Plan.docx");
const quote = join(garden, "Quote.csv");
copyFileSync(join(samples, "contoh.docx"), plan);
writeFileSync(quote, 'code,name\r\n1,"never closed\r\n2,b\r\n');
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

const seed = `import sys, zipfile; sys.path.insert(0, sys.argv[1])
from store import audit, db
db.reset()
audit.add_folder(sys.argv[2], "readwrite")
body = "".join("<w:p><w:r><w:t>Line %d of the large test document, long enough to wrap once on the page when it is laid out.</w:t></w:r></w:p>" % i for i in range(int(sys.argv[5])))
with zipfile.ZipFile(sys.argv[3]) as a, zipfile.ZipFile(sys.argv[4], "w", zipfile.ZIP_DEFLATED) as b:
    for item in a.infolist():
        data = a.read(item)
        if item.filename == "word/document.xml": data = data.replace(b"<w:body>", b"<w:body>" + body.encode(), 1)
        b.writestr(item, data)`;
execFileSync(python, ["-I", "-c", seed, agentDir, garden, plan, big, process.env.PARAGRAPHS ?? "3000"], { env: { ...process.env, WORKS_DATA_DIR: dataDir } });
const textOf = (path) =>
  execFileSync(python, ["-I", "-c", `import sys, zipfile, re; print("".join(re.findall("<w:t(?: [^>]*)?>([^<]*)</w:t>", zipfile.ZipFile(sys.argv[1]).read("word/document.xml").decode())))`, path], {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, PYTHONIOENCODING: "utf-8" },
  });

const baseEnv = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost", WORKS_TEST_FILE_EDIT_CONFIRM: "0" };
delete baseEnv.ELECTRON_RUN_AS_NODE;
delete baseEnv.WORKS_TEST_UNSAVED_RESPONSE;
delete baseEnv.WORKS_TEST_CRASH_RESPONSE;
let electron, exited, page;

/** `response`: jawaban dialog suntingan (0 = buang, 1 = Cancel); tanpa nilai = dialog bawaan sungguhan. */
async function launch(response) {
  const port = await freePort();
  const env = { ...baseEnv, WORKS_DEBUG_PORT: String(port), ...(response !== undefined && { WORKS_TEST_UNSAVED_RESPONSE: response }) };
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
const EDITOR_TEXT = `[...document.querySelectorAll(".docx-editor .docx-page span")].find((s) => s.textContent.trim().length > 5)`;
const edit = async () => {
  await click(button("Edit"));
  return waitFor(() => ev(`!!(${EDITOR_TEXT})`), 180_000);
};
const type = async (text) => {
  await click(EDITOR_TEXT);
  await sleep(300);
  await page.send("Input.insertText", { text });
};
const dirtyPlan = async (text) => {
  await openFile(plan);
  await edit();
  await sleep(1500);
  await type(text);
  return waitFor(async () => (await unsaved()) === 1, 10_000);
};
const api = (path, body) =>
  ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${body ? '"POST"' : '"GET"'}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }${body ? `, body: ${JSON.stringify(JSON.stringify(body))}` : ""} }).then(async (r) => ({ status: r.status, body: await r.json().catch(() => null) }))`);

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

try {
  console.log("T1: ketikan selama simpan (dialog dijawab Cancel)");
  await launch("1");
  await theme("light");
  await openFile(big);
  check("dokumen besar terbuka", await waitFor(() => ev(`!!(${button("Edit")})`), 90_000));
  check("editor memuat dokumen besar", await edit());
  await sleep(3000);
  await type("AWAL ");
  check("ada perubahan sebelum simpan", await waitFor(async () => (await unsaved()) === 1, 30_000));
  const before = sha(big);
  await click(EDITOR_TEXT);
  await sleep(300);
  const started = Date.now();
  await key("s", "KeyS", 83, 2);
  await page.send("Input.insertText", { text: "SELAMA-SIMPAN " });
  const typedAt = Date.now() - started;
  check("simpan menulis berkas", await waitFor(() => sha(big) !== before, 180_000));
  console.log(`    ketikan masuk ${typedAt} ms sesudah Ctrl+S; berkas tertulis sesudah ${Date.now() - started} ms`);
  await sleep(2000);
  const saved = textOf(big);
  check("yang tersimpan memuat ketikan sebelum simpan", saved.includes("AWAL"));
  check("ketikan selama simpan TIDAK ikut tertulis (jendela risiko terkena)", !saved.includes("SELAMA-SIMPAN"));
  check("editor memuat ketikan selama simpan", await ev(`document.querySelector(".docx-editor").textContent.includes("SELAMA-SIMPAN")`));
  check("tab tetap belum disimpan", (await unsaved()) === 1);
  await key("w", "KeyW", 87, 2);
  check("menutup tab bertanya dulu", await waitFor(() => has("Save changes to Big.docx?"), 30_000));
  const half = sha(big);
  await click(button("Save changes"));
  check("Save changes menulis ketikan itu", await waitFor(() => sha(big) !== half && textOf(big).includes("SELAMA-SIMPAN"), 180_000));
  check("tab tertutup, tidak ada yang tersisa", await waitFor(async () => (await unsaved()) === 0 && !(await has("Save changes to Big.docx?")), 30_000));

  console.log("R3: CSV dengan kutip tidak ditutup");
  await openFile(quote);
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  const quoteBefore = sha(quote);
  await click(button("Edit"));
  check("hanya bisa dilihat, dengan alasan", await waitFor(() => has("has a quote that is never closed"), 30_000));
  check("tanpa tabel edit, berkas tidak berubah", (await ev(`!document.querySelector('[role="grid"][tabindex="0"]')`)) && sha(quote) === quoteBefore);
  await shots("csv-kutip-tidak-ditutup");

  console.log("S3: hapus atau arsipkan Team dengan suntingan terbuka");
  const made = await api("/api/bot-teams", { slug: "uji-temuan", name: "Audit team" });
  check("Team uji dibuat", made.status === 201, JSON.stringify(made));
  const teamId = made.body?.team?.id ?? made.body?.id;
  await ev(`localStorage.setItem("works.activeTeamId.v1", ${JSON.stringify(teamId)})`);
  await reloadClean();
  check("suntingan di tab Team uji", await dirtyPlan("TEAM "));
  await ev(`location.hash = ${JSON.stringify(`#/settings?section=teams&team=${teamId}`)}`);
  for (const label of ["Delete team", "Archive"]) {
    await waitFor(() => ev(`!!(${button(label)})`), 60_000);
    await click(button(label));
    check(`${label} ditolak dengan pesan`, await waitFor(() => has("Save or discard your file changes first."), 15_000));
    check(`${label}: tidak ada dialog konfirmasi`, !(await ev(`!!document.querySelector('[role="alertdialog"], [role="dialog"]')`)));
  }
  check("Team masih ada", (await api(`/api/bot-teams/${teamId}`)).body?.team?.archived === false);
  await ev(`(${button("Archive")}).scrollIntoView({ block: "center" })`);
  await shots("team-ditolak");

  console.log("S2 dan S1: dijawab Cancel");
  await ev(`window.__marker = 1`);
  await ev("void setTimeout(() => location.reload(), 0)");
  await sleep(4000);
  check("muat ulang dibatalkan: halaman dan suntingan tetap", (await ev("window.__marker")) === 1 && (await unsaved()) === 1);
  await ev("window.works.desktop.restartBackend()");
  await sleep(2000);
  check("restart dibatalkan: halaman dan suntingan tetap", (await ev("window.__marker")) === 1 && (await unsaved()) === 1);
  check("backend masih menjawab", (await api(`/api/bot-teams/${teamId}`)).status === 200);
  await stop();

  console.log("Dialog bawaan sungguhan (ditutup = Cancel)");
  await launch(undefined);
  check("ada suntingan", await dirtyPlan("DIALOG "));
  for (const mode of ["light", "dark"]) {
    const suffix = mode === "light" ? "terang" : "gelap";
    await theme(mode);
    await sleep(1000);
    for (const [name, call] of [["Restart", "window.works.desktop.restartBackend()"], ["Reload", "location.reload()"]]) {
      await ev(`(window.__marker = 1, void setTimeout(() => ${call}, 500), true)`);
      const title = nativeDialog(electron.pid, `dialog-${name.toLowerCase()}-${suffix}.png`);
      check(`dialog ${name} muncul (${suffix})`, title.length > 0 && title !== "TIDAK-ADA", title);
      console.log(`    judul jendela: ${title}`);
      await sleep(2000);
      check(`dialog ${name} ditutup: suntingan tetap (${suffix})`, (await ev("window.__marker")) === 1 && (await unsaved()) === 1);
    }
  }
  await stop();

  console.log("S1: backend mati (dimatikan skrip ini), dialog bawaan");
  const deadPort = await launch(undefined);
  // Tanpa grafik: pustaka Word menolak menyalin grafik bersama teks.
  const plain = join(garden, "Plain.docx");
  execFileSync(python, ["-I", "-c", `import re, sys, zipfile
with zipfile.ZipFile(sys.argv[1]) as a, zipfile.ZipFile(sys.argv[2], "w") as b:
    for item in a.infolist():
        data = a.read(item)
        if item.filename == "word/document.xml": data = re.sub(rb"<w:drawing>.*?</w:drawing>", b"", data, flags=re.S)
        b.writestr(item, data)`, join(samples, "contoh.docx"), plain]);
  const list = join(garden, "List.csv");
  writeFileSync(list, "code,name\r\n1,a\r\n");
  await openFile(list);
  await waitFor(() => ev(`!!(${button("Edit")})`), 60_000);
  await click(button("Edit"));
  await click(`document.querySelector('[data-cell="B2"]')`);
  await click(`document.querySelector('textarea[aria-label="Cell value"]')`);
  await page.send("Input.insertText", { text: "z" });
  check("CSV belum disimpan", await waitFor(async () => (await unsaved()) === 1, 10_000));
  await openFile(plain);
  await edit();
  await sleep(3000);
  await type("MATI ");
  check("dua berkas belum disimpan", await waitFor(async () => (await unsaved()) === 2, 10_000));
  const plainDead = sha(plain);
  // Hanya anak Electron milik skrip ini.
  execFileSync("powershell", ["-NoProfile", "-Command", `Get-CimInstance Win32_Process -Filter "ParentProcessId=${electron.pid}" | Where-Object { $_.CommandLine -like '*main.py*' } | ForEach-Object { taskkill /PID $_.ProcessId /T /F }`]);
  check("dialog agen berhenti muncul", nativeDialog(electron.pid, "mati-agen.png") !== "TIDAK-ADA"); // ditutup = Quit
  await sleep(1500);
  check("dialog Quit muncul", nativeDialog(electron.pid, "mati-quit.png") === "Quit Works"); // ditutup = Cancel
  await sleep(1500);
  check("Cancel: aplikasi dan suntingan tetap", (await unsaved()) === 2);
  check("backend memang mati", await ev(`fetch(window.works.apiBase + "/api/health").then(() => false, () => true)`));

  // Salinan ditangkap di halaman, clipboard pemilik tidak ditulis. Teks dari editor (setData) atau seleksi bawaan bila editor tidak menanganinya.
  await ev(`(() => { const set = DataTransfer.prototype.setData; DataTransfer.prototype.setData = function (t, v) { if (t === "text/plain") window.__copied = v; return set.call(this, t, v); };
    addEventListener("copy", (e) => { if (!e.defaultPrevented) { const a = document.activeElement; window.__copied = a?.tagName === "TEXTAREA" ? a.value.slice(a.selectionStart, a.selectionEnd) : String(getSelection()); } e.preventDefault(); }); })()`);
  const copyAll = async () => {
    await ev(`window.__copied = ""`);
    for (const [name, code, keyCode, command] of [["a", "KeyA", 65, "selectAll"], ["c", "KeyC", 67, "copy"]]) {
      await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: name, code, windowsVirtualKeyCode: keyCode, modifiers: 2, commands: [command] });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: keyCode, modifiers: 2 });
      await sleep(500);
    }
    return ev("window.__copied");
  };
  await click(EDITOR_TEXT);
  const word = await copyAll();
  check("Word: Ctrl+A, Ctrl+C menyalin isi termasuk ketikan", word.includes("MATI") && word.length > 800 && !(await has("Cannot copy")), `${word.length}: ${word.slice(0, 120)}`);
  const tab = (name) => `[...document.querySelectorAll('[role="tab"]')].find((e) => e.textContent.includes("${name}"))`;
  await click(tab("List.csv"));
  await click(`document.querySelector('[data-cell="B2"]')`);
  await click(`document.querySelector('textarea[aria-label="Cell value"]')`);
  const cell = await copyAll();
  check("CSV: Ctrl+A, Ctrl+C di kotak Cell value menyalin isi sel", cell.includes("z") && cell.includes("a"), cell);

  await ev(`location.hash = "#/settings?section=desktop"`);
  check("Settings terbuka tanpa backend, ada Restart Works", await waitFor(() => ev(`!!(${button("Restart Works")})`), 60_000));
  await click(button("Restart Works"));
  await waitFor(() => ev(`!!(${button("Restart")})`), 10_000);
  await click(button("Restart"));
  check("dialog Restart muncul lagi", nativeDialog(electron.pid, "mati-restart.png") === "Restart Works");
  await sleep(1500);
  check("Cancel: suntingan tetap", (await unsaved()) === 2);

  // Pengguna membuang suntingan: tidak ada lagi yang menahan Restart.
  await ev(`location.hash = "#/chat"`);
  for (const name of ["List.csv", "Plain.docx"]) {
    await click(tab(name));
    await key("w", "KeyW", 87, 2);
    await waitFor(() => ev(`!!(${button("Don't save")})`), 30_000);
    await click(button("Don't save"));
  }
  check("dibuang: tidak ada yang belum disimpan", await waitFor(async () => (await unsaved()) === 0, 10_000));
  await ev(`location.hash = "#/settings?section=desktop"`);
  await waitFor(() => ev(`!!(${button("Restart Works")})`), 60_000);
  await click(button("Restart Works"));
  await waitFor(() => ev(`!!(${button("Restart")})`), 10_000);
  await ev("window.__old = 1");
  await click(button("Restart"));
  page.close();
  await sleep(5000);
  await attach(deadPort);
  check("Restart berjalan, backend hidup lagi", (await api("/api/bot-teams")).status === 200);
  check("berkas di disk tidak berubah", sha(plain) === plainDead);
  await stop();

  console.log("Disetujui (dijawab buang)");
  const port = await launch("0");
  check("ada suntingan", await dirtyPlan("BUANG "));
  const planBefore = sha(plan);
  await ev("(window.__old = 1, void setTimeout(() => location.reload(), 0), true)");
  check("muat ulang disetujui: halaman dimuat ulang", await ready());
  check("berkas di disk tidak berubah", (await unsaved()) === 0 && sha(plan) === planBefore);
  check("ada suntingan lagi", await dirtyPlan("BUANG-LAGI "));
  await ev("(window.__old = 1, void setTimeout(() => window.works.desktop.restartBackend(), 0), true)");
  page.close();
  await sleep(3000);
  await attach(port);
  check("restart disetujui: aplikasi kembali, suntingan dibuang", (await unsaved()) === 0 && sha(plan) === planBefore);

  console.log("Jendela macet tidak menahan Quit");
  check("ada suntingan", await dirtyPlan("MACET "));
  await ev("void setTimeout(() => { window.works.desktop.quit(); const end = Date.now() + 90000; while (Date.now() < end); }, 0)");
  const hungAt = Date.now();
  const code = await Promise.race([exited, sleep(40_000).then(() => "masih jalan")]);
  check("aplikasi keluar walau jendela macet", code !== "masih jalan", code);
  console.log(`    keluar sesudah ${Date.now() - hungAt} ms (kode ${code})`);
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
