/**
 * Uji 11.2j: baris Updates (Settings > Desktop) pada aplikasi TERPAKET (stage-app / win-unpacked) dengan feed LOKAL tiruan (bukan R2):
 * server HTTP di 127.0.0.1 melayani latest.yml (versi 99.0.0) + "installer" uji yang SHA-512-nya cocok. Isinya bukan program sungguhan, jadi
 * "Restart and install" tidak memasang apa pun ke Windows. Data SEMENTARA (WORKS_DATA_DIR); instalasi Works pemilik tidak disentuh.
 * Alur: idle -> Check for updates (server menahan latest.yml: "Checking…") -> dialog OS "Download" (diklik lewat UI Automation) -> unduhan
 * ditahan di ~40% ("Downloading…") -> dilepas -> "Ready to install" -> dialog "Install when I quit" -> tombol Settings "Restart and install" -> "Installing…".
 * Tiap keadaan: PNG terang+gelap di 1280 dan 1712 px.
 *
 *   P112J_EXE=<...>\Works.exe P112J_OUT=<folder> node test/p11-2j-update-interaksi.mjs   (hanya Windows)
 */
import { createHash, randomBytes } from "node:crypto";
import { spawn, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const exe = process.env.P112J_EXE;
if (process.platform !== "win32" || !exe || !existsSync(exe)) {
  console.log("dilewati: butuh Windows dan P112J_EXE=<Works.exe hasil stage-app/win-unpacked>");
  process.exit(0);
}
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const outDir = process.env.P112J_OUT ?? join(here, "out", "p11-2j");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push(ok);
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

// --- feed tiruan --------------------------------------------------------------------------------------------------------------------
const VERSION = "99.0.0";
const installer = Buffer.concat([Buffer.from("bukan-installer-sungguhan:"), randomBytes(12 * 1024 * 1024)]); // 12 MB agar "X of Y MB" terbaca
const sha512 = createHash("sha512").update(installer).digest("base64");
const gate = { yml: false, download: false }; // true = lepaskan
const feed = createServer(async (request, response) => {
  const path = (request.url ?? "").split("?")[0];
  if (path.endsWith("/latest.yml")) {
    while (!gate.yml) await sleep(100); // menahan balasan -> app tampil "Checking…"
    response.writeHead(200, { "Content-Type": "text/yaml" });
    response.end(`version: ${VERSION}\nfiles:\n  - url: Works-Setup-${VERSION}.exe\n    sha512: ${sha512}\n    size: ${installer.length}\npath: Works-Setup-${VERSION}.exe\nsha512: ${sha512}\nreleaseDate: '2026-01-01T00:00:00.000Z'\n`);
  } else if (path.endsWith(`Works-Setup-${VERSION}.exe`)) {
    response.writeHead(200, { "Content-Type": "application/octet-stream", "Content-Length": installer.length });
    const chunk = 256 * 1024;
    for (let offset = 0; offset < installer.length; offset += chunk) {
      if (offset >= installer.length * 0.4) while (!gate.download) await sleep(100); // tahan di ~40%
      if (!response.write(installer.subarray(offset, offset + chunk))) await new Promise((resolve) => response.once("drain", resolve));
      await sleep(150); // ~1,7 MB/s: electron-updater melaporkan progres paling cepat ~1x/detik
    }
    response.end();
  } else {
    response.writeHead(404);
    response.end();
  }
});
await new Promise((resolve) => feed.listen(0, "127.0.0.1", resolve));
const feedUrl = `http://127.0.0.1:${feed.address().port}/works/`;

// --- aplikasi -----------------------------------------------------------------------------------------------------------------------
// Build hasil stage-app tidak punya app-update.yml (dibuat electron-builder); tanpa itu unduhan gagal ENOENT. Isinya tidak dipakai: sumber dari WORKS_UPDATE_FEED.
const appUpdate = join(dirname(exe), "resources", "app-update.yml");
if (!existsSync(appUpdate)) writeFileSync(appUpdate, ["provider: generic", "url: https://updates.invalid/works/", "updaterCacheDirName: works-updater-p112j-test", ""].join(String.fromCharCode(10)));
const dataDir = mkdtempSync(join(tmpdir(), "works-p112j-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_UPDATE_FEED: feedUrl };
for (const name of ["WORKS_PYTHON", "WORKS_UI_URL", "WORKS_UI_DIR", "WORKS_DEBUG_PORT", "GEMINI_API_KEY", "ELECTRON_RUN_AS_NODE"]) delete env[name];
const child = spawn(exe, [`--remote-debugging-port=${port}`], { env, stdio: "ignore" });
const cleanup = () => {
  spawnSync("taskkill", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  feed.close();
  feed.closeAllConnections?.();
};
process.on("exit", cleanup);

/**
 * Klik tombol dialog OS bernama `name` dengan MOUSE NYATA, HANYA di jendela milik proses Works yang diuji (bukan aplikasi lain di mesin):
 * UI Automation menemukan elemen tombol (Pane/Button bernama sama dengan labelnya) dan petak-nya; klik hanya dilakukan bila jendela di titik
 * itu milik proses Works tadi. Invoke/DoDefaultAction pada Pane tidak memilih tombol, jadi tidak dipakai.
 */
function answerDialog(name) {
  const script = [
    "Add-Type -AssemblyName UIAutomationClient, UIAutomationTypes",
    "Add-Type -Namespace W -Name U -MemberDefinition '[DllImport(\"user32.dll\")] public static extern bool SetProcessDPIAware(); [DllImport(\"user32.dll\")] public static extern bool SetWindowPos(IntPtr h, IntPtr after, int x, int y, int w, int ht, uint f); [DllImport(\"user32.dll\")] public static extern bool SetCursorPos(int x, int y); [DllImport(\"user32.dll\")] public static extern void mouse_event(uint f, uint dx, uint dy, uint d, UIntPtr e); [DllImport(\"user32.dll\")] public static extern IntPtr WindowFromPoint(long pt); [DllImport(\"user32.dll\")] public static extern uint GetWindowThreadProcessId(IntPtr h, out uint pid);'",
    "[void][W.U]::SetProcessDPIAware()",
    `$pids = @(Get-CimInstance Win32_Process -Filter "Name='Works.exe'" | Where-Object { $_.ExecutablePath -eq '${exe.replaceAll("'", "''")}' } | ForEach-Object { $_.ProcessId })`,
    "$root = [System.Windows.Automation.AutomationElement]::RootElement",
    "$nc = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::NameProperty, $NAME)",
    "$deadline = (Get-Date).AddSeconds(30)",
    "while ((Get-Date) -lt $deadline) {",
    "  foreach ($id in $pids) { $mh = (Get-Process -Id $id -ErrorAction SilentlyContinue).MainWindowHandle; if ($mh -and $mh -ne [IntPtr]::Zero) { [void][W.U]::SetWindowPos($mh, [IntPtr](-1), 0, 0, 0, 0, 0x43) } }",
    "  foreach ($id in $pids) {",
    "    $pc = New-Object System.Windows.Automation.PropertyCondition([System.Windows.Automation.AutomationElement]::ProcessIdProperty, [int]$id)",
    "    foreach ($w in $root.FindAll([System.Windows.Automation.TreeScope]::Children, $pc)) {",
    "      foreach ($e in $w.FindAll([System.Windows.Automation.TreeScope]::Descendants, $nc)) {",
    "        $t = $e.Current.ControlType.ProgrammaticName",
    "        if ($t -ne 'ControlType.Button' -and $t -ne 'ControlType.Pane') { continue }",
    "        $r = $e.Current.BoundingRectangle",
    "        if ($r.Width -le 0 -or $r.Height -le 0 -or $e.Current.IsOffscreen) { continue }",
    "        $x = [int]($r.X + $r.Width / 2); $y = [int]($r.Y + $r.Height / 2)",
    "        $owner = [uint32]0; [void][W.U]::GetWindowThreadProcessId([W.U]::WindowFromPoint([long]($x + ([long]$y -shl 32))), [ref]$owner)",
    "        if ($pids -notcontains [int]$owner) { [Console]::Out.WriteLine('BUKAN-WORKS di ' + $x + ',' + $y + ' pid=' + $owner + ' ' + (Get-Process -Id $owner -ErrorAction SilentlyContinue).ProcessName); continue }",
    "        [void][W.U]::SetCursorPos($x, $y); Start-Sleep -Milliseconds 200",
    "        [W.U]::mouse_event(2, 0, 0, 0, [UIntPtr]::Zero); Start-Sleep -Milliseconds 80; [W.U]::mouse_event(4, 0, 0, 0, [UIntPtr]::Zero)",
    "        [Console]::Out.WriteLine('CLICKED'); exit 0",
    "      }",
    "    }",
    "  }",
    "  Start-Sleep -Milliseconds 300",
    "}",
    "exit 1",
  ].join(String.fromCharCode(10));
  const full = `$NAME = '${name}'${String.fromCharCode(10)}${script}`;
  const r = spawnSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", full], { encoding: "utf8", windowsHide: true });
  const ok = /CLICKED/.test(String(r.stdout));
  if (!ok) console.log(`  (tombol dialog "${name}" tidak diklik: ${String(r.stdout).trim().slice(0, 200) || String(r.stderr).slice(0, 300)})`);
  return ok;
}

let page;
for (let attempt = 0; attempt < 120 && !page; attempt += 1) {
  try {
    page = await connectPage(port);
  } catch {
    await sleep(500);
  }
}
if (!page) {
  console.log("GAGAL: jendela Works tidak muncul");
  process.exit(1);
}
const ev = (expression) => page.evaluate(expression);
const until = async (fn, timeout = 30_000) => {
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
};
const updatesRow = `[...document.querySelectorAll('label')].find((l) => l.textContent === 'Updates')?.parentElement`;
const rowText = () => ev(`(${updatesRow})?.textContent ?? ''`);
const updatesButton = `[...document.querySelectorAll('button')].find((b) => /Check for updates|Restart and install/.test(b.textContent))`;
const buttonLabel = () => ev(`${updatesButton}?.textContent ?? null`);
const buttonDisabled = () => ev(`${updatesButton}?.disabled`);
const bar = () => ev(`(() => { const p = document.querySelector('[role=progressbar]'); return p ? { now: p.getAttribute('aria-valuenow'), h: p.getBoundingClientRect().height } : null; })()`);

async function shots(state, fast = false) {
  for (const theme of ["light", "dark"]) {
    await ev(`window.works.desktop.setTheme(${JSON.stringify(theme)})`);
    for (const width of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(fast ? 80 : 350);
      await ev(`(${updatesRow})?.scrollIntoView({ block: 'center' })`);
      await sleep(fast ? 40 : 250);
      writeFileSync(join(outDir, `p11-2j-${state}-${theme}-${width}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    }
  }
  await page.send("Emulation.clearDeviceMetricsOverride");
}

await ev(`location.hash = "#/settings?section=desktop"`);
await until(() => ev(`[...document.querySelectorAll('label')].some((l) => l.textContent === 'Updates')`), 40_000);
const bridgeOk = await ev(`["getUpdateStatus", "onUpdateStatus", "installUpdate"].every((name) => typeof window.works.desktop[name] === "function")`);
check("jembatan preload memuat getUpdateStatus/onUpdateStatus/installUpdate", bridgeOk);

// 1. idle
let text = await rowText();
check("idle: baris Updates menampilkan Works <versi> (belum dicek) dan tombol Check for updates aktif", /Works 1\.9\.8$/.test(text.replace("Updates", "")) && (await buttonLabel()) === "Check for updates" && (await buttonDisabled()) === false, text);
check("idle: tanpa bar progres", (await bar()) === null);
await shots("1-idle");

// 2. checking (feed menahan latest.yml)
await ev(`${updatesButton}.click()`);
check("checking: status 'Checking…' dan tombol nonaktif", Boolean(await until(async () => (await rowText()).includes("Checking…") && (await buttonDisabled()) === true, 10_000)), await rowText());
await shots("2-checking");
gate.yml = true;

// 3. dialog "Works 99.0.0 is available" -> Download
await sleep(3000); // dialog butuh waktu muncul
check("dialog OS 'Download' diklik", answerDialog("Download"));
const downloading = await until(async () => /Downloading 99\.0\.0 · \d+% · [\d.]+ of 12\.\d MB/.test(await rowText()) && (await bar()), 40_000);
await sleep(1500); // beri waktu mencapai titik tahan ~40%
text = await rowText();
const b = await bar();
check("downloading: 'Downloading 99.0.0 · N% · X of Y MB' + bar tipis determinate", Boolean(downloading) && Boolean(b) && Number(b.now) > 0 && Number(b.now) < 100 && b.h <= 6, `${text} bar=${JSON.stringify(b)}`);
check("downloading: tombol nonaktif (tidak ada pemeriksaan ganda)", (await buttonDisabled()) === true);
await shots("3-downloading");
gate.download = true;

// 4. ready
check("ready: 'Ready to install' + tombol Restart and install (nonaktif selama dialog OS terbuka)", Boolean(await until(async () => (await rowText()).includes("Ready to install") && (await buttonLabel()) === "Restart and install", 40_000)), await rowText());
check("dialog OS 'Install when I quit' diklik (status tetap ready)", answerDialog("Install when I quit"));
await sleep(500);
check("ready bertahan setelah memilih 'Install when I quit', tombol Restart and install aktif", (await rowText()).includes("Ready to install") && (await buttonDisabled()) === false, `${await rowText()} | main=${JSON.stringify(await ev("window.works.desktop.getUpdateStatus()"))}`);
await shots("4-ready"); // keadaan istirahat: dialog sudah dijawab, tombol Restart and install aktif

// 5. installing (tombol Settings)
await until(async () => (await buttonLabel()) === "Restart and install" && (await buttonDisabled()) === false); // kartu bisa dimuat ulang sesaat
await ev(`${updatesButton}.click()`);
const installing = await until(async () => (await rowText()).includes("Installing…"), 8000);
if (installing) writeFileSync(join(outDir, "p11-2j-5-installing-sekali.png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" }).catch(() => ({ data: "" }))).data, "base64"));
if (installing) await shots("5-installing", true).catch(() => {}); // jendela segera menutup: ambil cepat, sebisanya
check("installing: 'Installing…' tampil", Boolean(installing), await rowText().catch(() => "(jendela sudah menutup)"));

cleanup();
await sleep(1500);
try {
  const log = readFileSync(join(dataDir, "desktop", "logs", "desktop.log"), "utf8").split(String.fromCharCode(10)).filter((line) => /updat/i.test(line));
  if (results.includes(false)) console.log(`  log desktop (pembaruan): ${log.slice(-14).join(" | ")}`);
} catch {
  /* tanpa log */
}
rmSync(dataDir, { recursive: true, force: true });
rmSync(join(process.env.LOCALAPPDATA ?? "", "works-updater-p112j-test"), { recursive: true, force: true }); // cache unduhan uji (nama khusus, bukan milik Works pemilik)
const gagal = results.filter((ok) => !ok).length;
console.log(`\n${results.length - gagal} lulus, ${gagal} gagal. PNG di ${outDir}`);
process.exit(gagal ? 1 : 0);
