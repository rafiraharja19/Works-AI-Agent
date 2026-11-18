/**
 * Sapuan UI (14b.T, K11): menyalakan Electron + backend dengan data seed SEMENTARA, lalu memeriksa tata letak di Chromium nyata lewat CDP.
 *
 *   npm run test:ui-sweep -- [--tier quick|full|kontras] [--scope nama,nama] [--widths 720,1280,1920] [--themes light,dark] [--fullscreen] [--shots] [--strict-known] [--list]
 *
 * Prasyarat: `npm run build` di apps/ui dan Python backend (WORKS_PYTHON atau services/agent/.venv). Tidak butuh internet.
 * Keluaran: ringkasan di konsol dan JSON di test/out/ (gitignore). Kode keluar 0 bila semua kegagalan tercatat di ui-sweep-known.json
 * (dengan --strict-known, entri yang tidak lagi muncul juga membuat sapuan gagal, supaya entri dihapus bersama perbaikannya).
 * Klaim layout hanya dibuktikan di sini; vitest hanya memeriksa semantik (jsdom tidak punya rect).
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectBrowser, connectPage, listTargets } from "./cdp.mjs";
import { PAGE_HELPERS, SCENARIOS, widthsFor } from "./ui-sweep-scenarios.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = join(here, "out");
const sleep = (ms) => new Promise((resolveSleep) => setTimeout(resolveSleep, ms));

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name, fallback) => {
  const index = args.indexOf(`--${name}`);
  return index >= 0 && args[index + 1] && !args[index + 1].startsWith("--") ? args[index + 1] : fallback;
};
const tier = option("tier", "quick");
const scope = option("scope", "all");
const fullscreen = flag("fullscreen");
const shots = flag("shots");
const strictKnown = flag("strict-known");
if (!["quick", "full", "kontras"].includes(tier)) {
  console.error("--tier harus quick, full, atau kontras");
  process.exit(2);
}

const wanted = (scenario) => scenario.tiers.includes(tier) && (scope === "all" || scope.split(",").some((name) => scenario.name === name || scenario.name.startsWith(`${name}:`)));
const scenarios = SCENARIOS.filter(wanted);
if (flag("list")) {
  for (const scenario of SCENARIOS) console.log(`${scenario.tiers.join("/").padEnd(10)} ${scenario.name}`);
  process.exit(0);
}
if (scenarios.length === 0) {
  console.error(`tidak ada skenario untuk --tier ${tier} --scope ${scope}`);
  process.exit(2);
}
if (!existsSync(join(repoRoot, "apps", "ui", "dist", "index.html"))) {
  console.error("UI belum dibangun: jalankan `npm run build` di apps/ui.");
  process.exit(2);
}

const pythonCandidates = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].filter(Boolean);
const python = pythonCandidates.find((candidate) => existsSync(candidate));
if (!python) {
  console.error("Python backend tidak ditemukan: isi WORKS_PYTHON atau buat services/agent/.venv.");
  process.exit(2);
}

const dataDir = mkdtempSync(join(tmpdir(), "works-ui-sweep-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

const debugPort = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(debugPort), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electronPath = createRequire(import.meta.url)("electron");
const electron = spawn(electronPath, [desktopDir], { env, stdio: "ignore", windowsHide: false });
let exited = false;
electron.once("exit", () => {
  exited = true;
});

async function waitFor(check, { timeout = 90_000, interval = 300, label = "kondisi" } = {}) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    try {
      const value = await check();
      if (value) return value;
    } catch {
      // coba lagi
    }
    await sleep(interval);
  }
  throw new Error(`timeout menunggu ${label}`);
}

const failures = [];
const metrics = [];
let page;
let problems = [];
let a11yWarnings = 0;

async function attach() {
  page?.close();
  page = await connectPage(debugPort);
  await page.send("Runtime.enable");
  await page.send("Log.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {}); // jendela lain boleh mencuri fokus OS (N14b-50)
  page.on((event) => {
    if (event.method === "Log.entryAdded" && event.params.entry.level === "error") problems.push(event.params.entry.text.slice(0, 240));
    if (event.method === "Runtime.exceptionThrown") problems.push(`exception: ${(event.params.exceptionDetails.exception?.description ?? event.params.exceptionDetails.text ?? "").slice(0, 240)}`);
    if (event.method === "Runtime.consoleAPICalled" && event.params.type === "error") problems.push(`console.error: ${event.params.args.map((arg) => arg.value ?? arg.description ?? "").join(" ").slice(0, 240)}`);
  });
}

/** Renderer yang mati menutup koneksi CDP: catat sebagai crash, sambungkan ulang ke halaman baru, dan lanjutkan. */
async function recover() {
  await sleep(1500);
  await waitFor(async () => {
    await attach();
    return page.evaluate("document.readyState === 'complete'");
  }, { timeout: 30_000, label: "halaman pulih setelah crash" });
}

async function main() {
  await waitFor(async () => (await listTargets(debugPort)).some((target) => target.url.startsWith("app://works/")), { label: "halaman app://works" });
  await attach();
  await waitFor(() => page.evaluate(`typeof window.works === "object" && !!window.works.apiBase`), { label: "window.works" });

  const conversations = await page.evaluate(`(async () => {
    const response = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } });
    const body = await response.json();
    if (!Array.isArray(body.conversations)) throw new Error("GET /api/conversations " + response.status + " " + JSON.stringify(body).slice(0, 200));
    return body.conversations.map((row) => ({ id: row.id, title: row.title }));
  })()`);
  const byTitle = new Map(conversations.map((row) => [row.title, row.id]));

  const browser = await connectBrowser(debugPort);
  const setViewport = async (width, height, scale) => {
    if (fullscreen) return;
    await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false });
  };
  if (fullscreen) {
    // Domain Browser tidak selalu tersedia di Electron; bila gagal, sapuan tetap mengukur ukuran jendela nyata saat ini (maksimalkan jendela secara manual).
    try {
      const { windowId } = await browser.send("Browser.getWindowForTarget", { targetId: page.targetId });
      await browser.send("Browser.setWindowBounds", { windowId, bounds: { windowState: "fullscreen" } });
    } catch (error) {
      console.log(`  peringatan: layar penuh lewat CDP tidak tersedia (${error.message}); memakai ukuran jendela nyata`);
    }
    await sleep(1000);
  }

  const probe = option("probe", null);
  if (probe) {
    // Alat bantu: buka skenario pertama pada --width x --height lalu cetak hasil ekspresi JS (untuk menyelidiki selektor/ukuran).
    const scenario = scenarios[0];
    const id = scenario.title ? byTitle.get(scenario.title) : undefined;
    await setViewport(Number(option("width", 1280)), Number(option("height", 800)), 1);
    await page.evaluate(`location.hash = ${JSON.stringify(scenario.route ?? `#/chat?c=${id}`)}`);
    await page.send("Page.reload");
    await sleep(3000);
    await page.evaluate(PAGE_HELPERS);
    console.log(JSON.stringify(await page.evaluate(probe), null, 2));
    return;
  }

  // tier "kontras" (19e): alat ukur kontras, terang + gelap, satu lebar (1280), skala 1; bukan gerbang CI.
  const themes = tier === "full" || tier === "kontras" ? ["light", "dark"] : ["dark"];
  const themeOption = option("themes", "");
  const themesUsed = themeOption ? themeOption.split(",") : themes;
  const scales = tier === "full" && !themeOption ? [1, 1.25] : [1];
  const widthOption = option("widths", "");
  const widths = fullscreen ? [0] : widthOption ? widthOption.split(",").map(Number) : tier === "kontras" ? [1280] : widthsFor(tier);

  for (const scenario of scenarios) {
    const conversationId = scenario.title ? byTitle.get(scenario.title) : undefined;
    if (scenario.title && !conversationId) {
      failures.push({ scenario: scenario.name, kind: "seed-missing", detail: `percakapan "${scenario.title}" tidak ada di seed` });
      continue;
    }
    const route = scenario.route ?? `#/chat?c=${conversationId}`;
    const scenarioWidths = scenario.quickWidths && tier === "quick" ? scenario.quickWidths : widths;
    for (const theme of themesUsed) {
      for (const scale of scales) {
        await page.evaluate(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
        let needsReload = true;
        for (const height of scenario.heights) {
          for (const width of scenarioWidths) {
            const where = { scenario: scenario.name, width: fullscreen ? "fullscreen" : width, height, theme, scale };
            problems = [];
            try {
            await setViewport(width, height, scale);
            if (needsReload) {
              await page.evaluate(`location.hash = ${JSON.stringify(route)}`);
              await page.send("Page.reload");
              await sleep(900);
              await waitFor(() => page.evaluate(`document.readyState === "complete" && document.body.innerText.length > 20`), { timeout: 30_000, label: "halaman termuat" }).catch(() => {});
              needsReload = false;
            } else {
              await sleep(250);
            }
            await page.evaluate(PAGE_HELPERS);
            await sleep(500);
            if (scenario.prepare) {
              await page.evaluate(scenario.prepare);
              await sleep(150);
            }
            const found = [];
            const crashed = await page.evaluate(`(() => {
              const text = document.body.innerText;
              return text.length < 20 || /something went wrong|could not be shown|unexpected application error/i.test(text);
            })()`);
            const updateDepth = problems.some((text) => /Maximum update depth/i.test(text));
            if (crashed || updateDepth) found.push({ kind: "crash", detail: updateDepth ? "Maximum update depth exceeded" : "halaman kosong atau layar galat" });
            for (const selector of crashed || updateDepth ? [] : scenario.required) {
              const count = await page.evaluate(`document.querySelectorAll(${JSON.stringify(selector)}).length`);
              if (count === 0) found.push({ kind: "missing-selector", detail: selector });
            }
            if (!crashed) {
              const layout = await page.evaluate(`(() => ({
                column: window.__sweep.column(),
                overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
                pageHeight: document.documentElement.scrollHeight,
                a11y: window.__sweep.a11y(),
              }))()`);
              if (layout.column && (layout.column.left < 0 || layout.column.right > layout.column.viewport)) {
                found.push({ kind: "column-outside-viewport", detail: layout.column });
              }
              if (layout.overflowX > 1) found.push({ kind: "page-overflow-x", detail: `${layout.overflowX} px` });
              a11yWarnings += Object.entries(layout.a11y).filter(([key, value]) => key !== "h1" && value > 0).length;
              const extra = JSON.parse(JSON.stringify(await page.evaluate(scenario.check)));
              for (const item of extra) {
                if (item.kind === "metric") metrics.push({ ...where, ...item.detail });
                else found.push(item);
              }
            }
            const consoleErrors = problems.filter((text) => !/ERR_|Failed to load resource|invalid\.example\.invalid/.test(text) && !/Maximum update depth/.test(text));
            if (consoleErrors.length && !crashed && !updateDepth) found.push({ kind: "console-error", detail: consoleErrors.slice(0, 3) });
            if (shots) {
              mkdirSync(join(outDir, "shots"), { recursive: true });
              const { data } = await page.send("Page.captureScreenshot", { format: "png" });
              writeFileSync(join(outDir, "shots", `${scenario.name.replace(/[^\w-]+/g, "_")}-${theme}-${where.width}x${height}.png`), Buffer.from(data, "base64"));
            }
            for (const item of found) failures.push({ ...where, ...item });
            if (found.some((item) => item.kind === "crash")) needsReload = true;
            } catch (error) {
              failures.push({ ...where, kind: "crash", detail: `renderer mati atau tidak merespons: ${error.message}` });
              await recover();
              await page.evaluate(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`).catch(() => {});
              needsReload = true;
            }
          }
        }
      }
    }
    const own = failures.filter((item) => item.scenario === scenario.name);
    const kinds = [...new Set(own.map((item) => item.kind))].join(", ");
    process.stdout.write(`  ${scenario.name}: ${own.length} kegagalan${kinds ? ` (${kinds})` : ""}\n`);
  }
}

let failedToRun = null;
try {
  console.log(`ui-sweep tier=${tier} scope=${scope}${fullscreen ? " fullscreen" : ""}\ndata: ${dataDir}`);
  await main();
} catch (error) {
  failedToRun = error;
} finally {
  page?.close();
  if (!exited) electron.kill();
  await sleep(1500);
  try {
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch {
    // Windows: backend (supervisor) masih memegang folder sementara; sisa folder tidak memengaruhi hasil
  }
}

if (failedToRun) {
  console.error(`sapuan tidak selesai: ${failedToRun.message}`);
  process.exit(2);
}

// --- bandingkan dengan kegagalan yang dikenal ---------------------------------------------------------------------
const knownPath = join(here, "ui-sweep-known.json");
// Entri kind "kontras-pengecualian" bukan kegagalan yang dikenal: itu daftar pengecualian skenario kontras-render (dibaca ui-sweep-scenarios.mjs).
const known = (existsSync(knownPath) ? JSON.parse(readFileSync(knownPath, "utf8")) : []).filter((entry) => entry.kind !== "kontras-pengecualian");
const scenarioMatches = (entry, scenarioName) => entry.scenario === scenarioName || (entry.scenario.endsWith("*") && scenarioName.startsWith(entry.scenario.slice(0, -1)));
const matches = (entry, failure) => scenarioMatches(entry, failure.scenario) && entry.kind === failure.kind;
const fresh = failures.filter((failure) => !known.some((entry) => matches(entry, failure)));
const reproduced = known.filter((entry) => failures.some((failure) => matches(entry, failure)));
const inScope = (entry) => scenarios.some((scenario) => scenarioMatches(entry, scenario.name));
const stale = known.filter((entry) => inScope(entry) && !failures.some((failure) => matches(entry, failure)));

mkdirSync(outDir, { recursive: true });
for (const m of metrics.filter((item) => item.kontras)) {
  console.log(`  kontras ${m.scenario.replace("kontras-render:", "")} ${m.theme}: ${m.kontras.checked} teks diukur (${m.kontras.skipped} dilewati: animasi/opasitas < 1), ${m.kontras.findings.length} di bawah ambang`);
  for (const f of m.kontras.findings) console.log(`    ${f.ratio}:1 (perlu ${f.need}) ${f.el} "${f.text}" ${f.color}`);
}
const reportPath = join(outDir, `ui-sweep-${tier}-${new Date().toISOString().replace(/[:.]/g, "-")}.json`);
writeFileSync(reportPath, JSON.stringify({ tier, scope, fullscreen, failures, metrics, a11yWarnings, known: { reproduced: reproduced.map((entry) => entry.id), stale: stale.map((entry) => entry.id) } }, null, 2));

console.log(`\nkegagalan baru: ${fresh.length} · dikenal dan masih muncul: ${reproduced.map((entry) => entry.id).join(", ") || "-"} · entri dikenal yang tidak muncul: ${stale.map((entry) => entry.id).join(", ") || "-"}`);
console.log(`catatan a11y (tidak membuat gagal): ${a11yWarnings} · laporan: ${reportPath}`);
for (const failure of fresh.slice(0, 20)) console.log(`  BARU ${failure.scenario} ${failure.width}x${failure.height} ${failure.theme} ×${failure.scale}: ${failure.kind} ${JSON.stringify(failure.detail)}`);
if (stale.length) console.log(strictKnown ? "  (--strict-known) hapus entri yang sudah tidak muncul dari ui-sweep-known.json" : "  perbaikan terdeteksi: hapus entri tersebut dari ui-sweep-known.json");
process.exit(fresh.length === 0 && !(strictKnown && stale.length) ? 0 : 1);
