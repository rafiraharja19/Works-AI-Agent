/**
 * Uji 34.18b-2 di Electron nyata lewat CDP: tab berkas untuk gambar, PDF, Word, Excel, dan PowerPoint.
 * Data dan folder uji SEMENTARA, berkas uji dibuat sendiri; tidak menyentuh %APPDATA%\Works.
 *
 *   node test/34-18b-2-media-interaksi.mjs        (butuh `npm run build -w @works/ui`; FP_OUT = folder tangkapan layar)
 *   FP_MEASURE="png-5 pdf-5 xlsx-5" node test/34-18b-2-media-interaksi.mjs   (ukur memori dan beku, satu berkas per aplikasi)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, realpathSync, rmSync, statSync, truncateSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { freemem, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { connectBrowser, freePort, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const measure = (process.env.FP_MEASURE ?? "").split(/\s+/).filter(Boolean);
const MIN_FREE_MB = 700;
const freeMb = () => Math.round(freemem() / 1048576);

const temp = realpathSync.native(mkdtempSync(join(tmpdir(), "works-fpm-ui-")));
const garden = join(temp, "Garden");
const outside = join(temp, "Backup");
for (const dir of [garden, outside]) mkdirSync(dir);
const generate = (dir, ...specs) => execFileSync(python, ["-I", join(here, "34-18b-2-media-berkas.py"), dir, ...specs], { stdio: ["ignore", "inherit", "inherit"] });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: !!ok });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};

async function waitFor(fn, timeout = 90_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(100);
  }
  throw new Error(`waktu tunggu habis: ${String(fn).slice(0, 200)}`);
}

/** Satu aplikasi Electron dengan data sementara sendiri; `run` mendapat halaman dan pembantunya. */
async function withApp(label, pick, run) {
  const dataDir = join(temp, `data-${label}`);
  mkdirSync(dataDir);
  const seed = `import sys; sys.path.insert(0, sys.argv[1])
from store import audit
audit.add_folder(sys.argv[2], "read")`;
  execFileSync(python, ["-I", "-c", seed, agentDir, garden], { env: { ...process.env, WORKS_DATA_DIR: dataDir } });
  const port = await freePort();
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_TEST_PICK_PATH: pick, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
  delete env.ELECTRON_RUN_AS_NODE;
  const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: process.env.FP_LOG ? "inherit" : "ignore" });
  const exited = new Promise((done) => electron.once("exit", done));
  // hanya pohon proses yang dijalankan skrip ini
  const stop = () => {
    if (electron.exitCode !== null) return;
    try {
      if (process.platform === "win32") execFileSync("taskkill", ["/pid", String(electron.pid), "/t", "/f"], { stdio: "ignore" });
      else electron.kill();
    } catch {
      /* taskkill gagal bila satu anak sudah mati lebih dulu; pohonnya tetap dimatikan */
    }
  };
  try {
    const page = await waitForPage(port);
    const ev = (expression) => page.evaluate(expression);
    await waitFor(() => ev("!!window.works?.desktop?.files && !!document.querySelector('button[aria-label=\"New tab\"]')"));

    const size = (width, height) => page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
    const clickAt = async (x, y) => {
      for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
    };
    const click = async (selector) => {
      const box = await waitFor(() => ev(`(() => { const e = ${selector}; if (!e) return null; const r = e.getBoundingClientRect(); return r.width ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; })()`), 20_000);
      await clickAt(box.x, box.y);
    };
    const button = (name) => `document.querySelector('button[aria-label=${JSON.stringify(name).replaceAll("\\", "\\\\")}]')`;
    const byText = (selector, text) => `[...document.querySelectorAll('${selector}')].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
    const hasText = (text) => ev(`document.body.innerText.includes(${JSON.stringify(text)})`);

    /** Buka lewat kotak "New tab": jalur diketik, lalu pilih "Open file". `before` jalan tepat sebelum klik. */
    const openFile = async (path, before) => {
      await click(`document.querySelector('[data-pane-group] button[aria-label="New tab"]')`);
      await waitFor(() => ev("document.activeElement?.tagName === 'INPUT'"), 10_000);
      await page.send("Input.insertText", { text: path });
      const option = `[...document.querySelectorAll('[role="option"], [role="menuitem"], button')].find((e) => e.textContent.includes(${JSON.stringify(`Open file: ${path}`)}))`;
      await waitFor(() => ev(`!!(${option})`), 10_000);
      await before?.();
      await click(option);
    };

    return await run({ port, page, ev, size, click, clickAt, button, byText, hasText, openFile, pid: electron.pid, stop });
  } finally {
    stop();
    await exited;
  }
}

/** Ekspresi yang benar bila berkas sudah tampil (atau ditolak dengan pesan). */
const shown = (name) => {
  const extension = name.split(".").pop();
  const label = JSON.stringify(name);
  const ready = {
    png: `[...document.images].some((i) => i.alt === ${label} && i.complete && i.naturalWidth)`,
    pdf: `!!document.querySelector('iframe[title=' + ${JSON.stringify(label)} + ']')`,
    docx: `!!document.querySelector('iframe[title=' + ${JSON.stringify(label)} + ']')`,
    xlsx: `!!document.querySelector('[data-pane-group] table td')`,
    pptx: `[...document.querySelectorAll('article h3')].some((h) => h.textContent === 'Slide 1')`,
  }[extension];
  return `(${ready}) || /too large to show|could not be previewed|can’t be shown|damaged/.test(document.body.innerText)`;
};

/** Sampel memori pohon proses Electron (MB) lewat satu PowerShell yang hidup selama pengukuran. */
function sampler(pid, onSample) {
  const script = `$root = ${pid}
while ($true) {
  $all = Get-CimInstance Win32_Process -Filter "Name='electron.exe'" -Property ProcessId,ParentProcessId,PrivatePageCount,WorkingSetSize
  $ids = @{}; $ids[[int]$root] = 1
  do { $added = 0; foreach ($p in $all) { if ($ids.ContainsKey([int]$p.ParentProcessId) -and -not $ids.ContainsKey([int]$p.ProcessId)) { $ids[[int]$p.ProcessId] = 1; $added = 1 } } } while ($added)
  $private = 0; $working = 0
  foreach ($p in $all) { if ($ids.ContainsKey([int]$p.ProcessId)) { $private += $p.PrivatePageCount; $working += $p.WorkingSetSize } }
  [Console]::Out.WriteLine("$([int]($private / 1MB)) $([int]($working / 1MB))")
  Start-Sleep -Milliseconds 100
}`;
  const child = spawn("powershell", ["-NoProfile", "-NonInteractive", "-Command", script], { windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
  createInterface({ input: child.stdout }).on("line", (line) => {
    const [priv, working] = line.split(" ").map(Number);
    if (priv) onSample({ priv, working, free: freeMb() });
  });
  return () => child.kill();
}

async function measureOne(spec) {
  if (freeMb() < MIN_FREE_MB) return { spec, note: `dilewati: bebas ${freeMb()} MB` };
  generate(garden, spec);
  const name = readdirSync(garden).find((file) => file.startsWith(`${spec}.`));
  const path = join(garden, name);
  const row = { spec, fileMb: +(statSync(path).size / 1048576).toFixed(1) };
  try {
    await withApp(spec, path, async ({ port, page, ev, openFile, pid, stop }) => {
      const browser = await connectBrowser(port);
      let base = null;
      let peak = null;
      let last = null;
      let minFree = Infinity;
      let aborted = false;
      const stopSampler = sampler(pid, (sample) => {
        last = sample;
        minFree = Math.min(minFree, sample.free);
        if (peak) peak = { priv: Math.max(peak.priv, sample.priv), working: Math.max(peak.working, sample.working) };
        if (sample.free < MIN_FREE_MB && !aborted) {
          aborted = true;
          stop();
        }
      });
      let pinging = false;
      let mainGap = 0;
      try {
        await sleep(6000); // aplikasi tenang
        await openFile(path, async () => {
          await waitFor(() => last, 20_000);
          base = { ...last };
          peak = { ...last };
          await ev(`(window.__gap = 0, window.__start = 0, (() => { let at = performance.now(); const tick = () => { const now = performance.now(); window.__gap = Math.max(window.__gap, now - at); at = now; setTimeout(tick, 16); }; tick(); })(), addEventListener("pointerdown", () => (window.__start = performance.now()), { once: true, capture: true }), new MutationObserver((_, o) => { if (${shown(name)}) { o.disconnect(); window.__done = performance.now(); } }).observe(document.body, { subtree: true, childList: true }), true)`);
          pinging = true;
          void (async () => {
            while (pinging) {
              const at = Date.now();
              await browser.send("Browser.getVersion").catch(() => (pinging = false));
              mainGap = Math.max(mainGap, Date.now() - at);
              await sleep(30);
            }
          })();
        });
        row.showMs = await waitFor(() => ev("window.__done && Math.round(window.__done - window.__start)"), 180_000);
        await sleep(6000); // tata letak iframe dan penampil PDF menyusul
        row.freezeMs = Math.round(await ev("window.__gap"));
        row.mainMs = mainGap;
        row.message = await ev(`(document.body.innerText.match(/This file is too large to show|could not be previewed|This file can’t be shown here|This file is damaged/) ?? [""])[0]`);
        if (process.env.FP_FAIL) writeFileSync(join(process.env.FP_FAIL, `${spec}.png`), Buffer.from((await page.send("Page.captureScreenshot")).data, "base64"));
      } catch (error) {
        row.note = aborted ? `dihentikan: bebas di bawah ${MIN_FREE_MB} MB` : String(error.message).slice(0, 120);
        if (process.env.FP_FAIL && !aborted) writeFileSync(join(process.env.FP_FAIL, `${spec}.png`), Buffer.from((await page.send("Page.captureScreenshot")).data, "base64"));
      } finally {
        pinging = false;
        stopSampler();
        browser.close();
        if (base && peak) {
          row.addPrivateMb = peak.priv - base.priv;
          row.addWorkingMb = peak.working - base.working;
        }
        row.minFreeMb = minFree;
      }
    });
  } finally {
    rmSync(path, { force: true });
  }
  return row;
}

try {
  if (measure.length) {
    for (const spec of measure) console.log(`UKUR ${JSON.stringify(await measureOne(spec))}`);
  } else {
    await interact();
  }
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  try {
    rmSync(temp, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch (error) {
    console.log(`folder sementara tersisa: ${temp} (${error.code})`);
  }
  const bad = results.filter((r) => !r.ok).length;
  if (results.length) console.log(`\n${results.length - bad}/${results.length} lulus`);
  process.exit(bad ? 1 : 0);
}

async function interact() {
  throw new Error("belum ada");
}
