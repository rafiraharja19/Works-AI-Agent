/**
 * Uji 5.2 (baris nav sidebar) di Electron nyata lewat CDP, terang dan gelap, lebar 1280 dan 1712: tinggi baris 34 px, aktif tidak tebal,
 * hint Ctrl K hanya di expanded, dan screenshot expanded + rail. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p5-2-baris-nav-interaksi.mjs   (butuh `npm run build` di apps/ui; P52_OUT = folder screenshot)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p52-"));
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
const outDir = process.env.P52_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function suite(theme, width) {
  console.log(`\n== tema ${theme} lebar ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sidebarCollapsed", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations[0]?.id; })()`);
  for (const rail of ["0", "1"]) {
    await ev(`localStorage.setItem("works.sidebarRail", ${JSON.stringify(rail)})`);
    await ev(`location.hash = "#/chat?c=${id}"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
    await sleep(1000);
    const label = rail === "1" ? "rail" : "expanded";
    const info = await ev(`(() => {
      const nav = document.querySelector('nav[aria-label="Main"]');
      const rows = [...nav.querySelectorAll("a, button")];
      const r = rows[0].getBoundingClientRect();
      const inbox = [...nav.querySelectorAll("a")].find((a) => a.textContent.includes("Inbox"));
      return { rowH: Math.round(r.height), inboxWeight: getComputedStyle(inbox).fontWeight, hint: [...nav.querySelectorAll("span")].some((s) => s.textContent.trim() === "Ctrl K") };
    })()`);
    if (rail === "0") {
      check(`${theme} ${width} expanded: baris 34 px`, info.rowH === 34, String(info.rowH));
      check(`${theme} ${width} expanded: hint Ctrl K tampil`, info.hint === true);
    } else {
      check(`${theme} ${width} rail: hint Ctrl K tidak tampil`, info.hint === false);
    }
    check(`${theme} ${width} ${label}: teks baris tidak tebal`, Number(info.inboxWeight) < 600, info.inboxWeight);
    await shot(`p5-2-${label}-${theme}-${width}`);
  }
  await ev(`localStorage.setItem("works.sidebarRail", "0")`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
