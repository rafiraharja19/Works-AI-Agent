/**
 * Uji 11.2i di Electron nyata: tombol Folder/Terminal toolbar chat selalu aktif; landing dan percakapan tanpa folder kerja membuka folder home
 * (ditentukan proses utama), percakapan dengan folder kerja membuka folder itu. Efek nyata dibuktikan dari jendela File Explorer
 * (Shell.Application, hanya yang baru dibuka) dan proses PowerShell anak; tombol diklik lewat input mouse sungguhan. Data SEMENTARA.
 *
 *   node test/p11-2i-folder-terminal-interaksi.mjs   (butuh `npm run build` di apps/ui; P112I_OUT = folder screenshot)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p112i-"));
// Folder sementara di bawah Temp ditolak backend ("protected"); pakai folder di dalam repo (dibuang di akhir).
const folder = mkdtempSync(join(desktopDir, "test", "out", "kerja i "));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P112I_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
async function waitFor(fn, timeout = 30_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(200);
  }
  return null;
}
const ps = (script) => execFileSync("powershell.exe", ["-NoProfile", "-Command", script], { stdio: "pipe" }).toString().trim();
const retry = (fn) => { for (let i = 0; ; i++) try { return fn(); } catch (e) { if (i >= 3) throw e; } }; // Shell.Application kadang gagal RPC saat Explorer sibuk
const explorerWindows = () => retry(() => ps(`$s = New-Object -ComObject Shell.Application; foreach ($w in $s.Windows()) { if ($w.LocationURL) { '' + $w.HWND + '|' + [uri]::UnescapeDataString($w.LocationURL) } }`).split(/\r?\n/).filter(Boolean));
const toUrl = (p) => "file:///" + p.replaceAll("\\", "/");
const psTerminals = () => ps(`Get-CimInstance Win32_Process -Filter "Name='powershell.exe'" | Where-Object { $_.CommandLine -like '*WORKS_CWD*' -and $_.CommandLine -notlike '*Get-CimInstance*' } | ForEach-Object { $_.ProcessId }`).split(/\r?\n/).filter(Boolean).map(Number);

let page;
const terminalPids = new Set();
const preHwnd = new Set();
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => page.evaluate(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const ev = (e) => page.evaluate(e);
  const api = (path, init = "") => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + window.works.token, "content-type": "application/json" }${init ? ", " + init : ""} }); return r.json(); })()`);
  for (const line of explorerWindows()) preHwnd.add(line.split("|")[0]);
  const preTerms = new Set(psTerminals());

  const convs = (await api("/api/conversations?limit=100")).conversations;
  const [convA, convB] = [convs[0].id, convs[1].id];
  console.log("  PUT work-folder:", JSON.stringify(await api(`/api/conversations/${convB}/work-folder`, `method: "PUT", body: JSON.stringify({ path: ${JSON.stringify(folder)} })`)));
  const wfA = (await api(`/api/conversations/${convA}/work-folder`)).work_folder;
  const wfB = (await api(`/api/conversations/${convB}/work-folder`)).work_folder;
  const home = homedir();
  console.log(`  A work_folder=${wfA} B work_folder=${wfB}`);

  const center = (label) => ev(`(() => { const el = document.querySelector('button[aria-label=${JSON.stringify(label)}]'); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  async function click(label) {
    const rect = await center(label);
    if (!rect) return false;
    for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
    return true;
  }
  async function hoverTip(label) {
    const rect = await center(label);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x - 40, y: rect.y + 120 });
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y });
    await sleep(900);
    return ev(`document.querySelector('[role=tooltip]')?.textContent ?? null`);
  }

  async function state(name, hash, tipFolder, tipTerm) {
    console.log(`\n== ${name} ==`);
    await ev(`location.hash = ${JSON.stringify(hash)}`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector('button[aria-label="Open work folder"]')`));
    await sleep(1500);
    const disabled = await ev(`['Open work folder','Open terminal'].map((l) => document.querySelector('button[aria-label="' + l + '"]').getAttribute("aria-disabled"))`);
    check("kedua tombol aktif (tanpa aria-disabled)", disabled.every((v) => v === null), JSON.stringify(disabled));
    check("tooltip Folder", (await hoverTip("Open work folder")) === tipFolder, tipFolder);
    check("tooltip Terminal", (await hoverTip("Open terminal")) === tipTerm, tipTerm);
    for (const theme of ["light", "dark"]) {
      await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
      await sleep(800);
      await hoverTip("Open work folder");
      const r = await center("Open work folder");
      const png = await page.send("Page.captureScreenshot", { format: "png", clip: { x: Math.max(0, r.x - 280), y: Math.max(0, r.y - 30), width: 420, height: 110, scale: 2 } });
      writeFileSync(join(outDir, `p11-2i-${name}-${theme}.png`), Buffer.from(png.data, "base64"));
    }
  }

  // Klik tombol sungguhan; Explorer baru harus menunjuk expectDir, dan terminal PowerShell baru harus hidup.
  async function clicks(name, expectDir) {
    const before = new Set(explorerWindows().map((l) => l.split("|")[0]));
    const termBefore = new Set(psTerminals());
    check(`${name}: klik Folder`, await click("Open work folder"));
    await sleep(2500);
    const fresh = explorerWindows().filter((l) => !before.has(l.split("|")[0]) && !preHwnd.has(l.split("|")[0]));
    check(`${name}: Explorer baru terbuka di ${expectDir}`, fresh.some((l) => l.split("|")[1].toLowerCase() === toUrl(expectDir).toLowerCase()), fresh.join(" ; ") || "tidak ada jendela baru");
    check(`${name}: klik Terminal`, await click("Open terminal"));
    const terms = (await waitFor(() => { const t = psTerminals().filter((p) => !termBefore.has(p) && !preTerms.has(p)); return t.length ? t : null; }, 10_000)) ?? [];
    for (const pid of terms) terminalPids.add(pid);
    check(`${name}: PowerShell anak baru hidup`, terms.length === 1, terms.join(","));
    await sleep(8000); // 11.2o: stdin NUL membuat PowerShell keluar sendiri 1-3 detik; harus tetap hidup >= 8 detik
    check(`${name}: PowerShell masih hidup 8 detik setelah klik`, terms.length === 1 && psTerminals().includes(terms[0]), terms.join(","));
  }

  await state("landing", "#/chat", "Open home folder", "Open terminal in home");
  await clicks("landing (home)", home);
  await state("tanpa-folder", `#/chat?c=${convA}`, wfA ? "Open work folder" : "Open home folder", wfA ? "Open terminal" : "Open terminal in home");
  await clicks("percakapan tanpa folder", wfA || home);
  await state("dengan-folder", `#/chat?c=${convB}`, "Open work folder", "Open terminal");
  await clicks("percakapan dengan folder", folder);

  console.log("\n== penolakan tetap ==");
  const call = (expr) => ev(`(async () => { try { return { ok: await ${expr} }; } catch (e) { return { err: String(e.message ?? e) }; } })()`);
  for (const [name, arg] of [["null", "null"], ["kosong", `""`], ["relatif", `"relatif"`], ["UNC", `"\\\\\\\\server\\\\share"`], ["objek", "{}"]]) {
    check(`openFolder menolak ${name}`, Boolean((await call(`window.works.desktop.openFolder(${arg})`)).err));
    check(`openTerminal menolak ${name}`, Boolean((await call(`window.works.desktop.openTerminal(${arg})`)).err));
  }
} catch (error) {
  failed++;
  console.log("  GAGAL galat tak terduga —", error?.stack?.split("\n").slice(0, 3).join(" | ") ?? error);
} finally {
  for (const pid of terminalPids) try { execFileSync("taskkill", ["/PID", String(pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* sudah tutup */ }
  try {
    const pre = [...preHwnd].map((h) => `'${h}'`).join(",") || "''";
    ps(`$s = New-Object -ComObject Shell.Application; $pre = @(${pre}); foreach ($w in $s.Windows()) { if ($w.LocationURL -and ($pre -notcontains ('' + $w.HWND))) { $w.Quit() } }`);
  } catch { /* abaikan */ }
  try { page?.close?.(); } catch { /* abaikan */ }
  electron.kill();
  try { execFileSync("taskkill", ["/PID", String(electron.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* sudah tutup */ }
}
console.log(failed ? `\n${failed} GAGAL` : "\nsemua OK");
process.exit(failed ? 1 : 0);
