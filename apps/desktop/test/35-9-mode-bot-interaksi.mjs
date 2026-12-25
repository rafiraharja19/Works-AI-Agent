/**
 * Fase 35.9 (C1 butir 5) — petunjuk mode Bot di formulir jadwal: Electron nyata, terang/gelap, 1280 dan 720 px.
 *
 * Penggunaan: node apps/desktop/test/35-9-mode-bot-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-35-9-temuan"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend not found (set WORKS_PYTHON)");

// Isolated temp WORKS_DATA_DIR — never touch %APPDATA%\Works\works.db
const dataDir = mkdtempSync(join(tmpdir(), "works-35-9-"));
const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"),
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;
const seed = [
  "import sys; sys.path.insert(0, sys.argv[1])",
  "from store import db, bot_teams, bots, jobs",
  "db.reset()",
  "team = bot_teams.create_team('alpha', 'Alpha', default_work_mode='manual')",
  "bot = bots.create_bot(team['id'], 'one', 'One')",
  "print(jobs.create_job('Bot digest', 'Summarize new files.', 'daily', {'time': '07:00'}, team_id=team['id'], bot_id=bot['id'], mode='auto')['id'])",
].join("\n");
const jobId = execFileSync(python, ["-c", seed, join(repoRoot, "services", "agent")], { env }).toString().trim().split(/\r?\n/).pop();
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, consoleErrors: [] };
const failures = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  if (!ok) failures.push(name);
  console.log(ok ? "ok  " : "FAIL", name, JSON.stringify(detail ?? ""));
};
const shot = async (name) => {
  await sleep(300); // animasi dialog
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
async function waitFor(expr, timeout = 10_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await ev(expr);
      if (value) return value;
    } catch {}
    await sleep(100);
  }
  return false;
}
const q = (sel) => `document.querySelector(${JSON.stringify(sel)})`;
const setTheme = async (theme) => {
  await ev(`(() => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
  await sleep(300);
};
const viewport = async (width, height) => {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await sleep(500);
};
const background = () => ev(`getComputedStyle(document.body).backgroundColor`);
try {
  page = await waitForPage(port, { urlIncludes: "app://works/", timeout: 90_000 });
  await page.send("Runtime.enable");
  await waitFor("!!window.works", 30_000);
  await ev(`location.hash = "#/tasks/job/${jobId}"`);
  const hint = "This Bot is set to Manual, so its mode applies.";
  check("hint shown", await waitFor(`document.body.textContent.includes(${JSON.stringify(hint)})`, 30_000));
  const backgrounds = [];
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    backgrounds.push(await background());
    for (const width of [1280, 720]) {
      await viewport(width, 800);
      await ev(`[...document.querySelectorAll("*")].find((el) => !el.children.length && el.textContent === ${JSON.stringify(hint)})?.scrollIntoView({ block: "center" })`);
      check(`no horizontal scroll ${theme} ${width}`, await ev("document.documentElement.scrollWidth <= document.documentElement.clientWidth"));
      await shot(`jadwal-mode-bot-${theme === "light" ? "terang" : "gelap"}-${width}`);
    }
  }
  check("theme changes background", backgrounds[0] !== backgrounds[1], backgrounds);
} finally {
  killProcessTree(electron.pid);
  await sleep(1000);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
}
if (failures.length) process.exit(1);
process.exit(0);
