/**
 * Uji interaksi 7.8 (kartu berkas inline di jawaban bot) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712:
 * kartu W8 Berkas tampil (ikon 20px, nama 13px, "Markdown · N KB" 12px, max-width 340px), tombol Preview dan klik kartu membuka preview.
 * Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p7-8-kartu-berkas-interaksi.mjs   (butuh `npm run build` di apps/ui; P78_OUT = folder screenshot)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p78-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P78_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p7-8-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const api = (path) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + window.works.token } }); return { status: r.status, body: await r.json().catch(() => null) }; })()`);
const card = `document.querySelector("[data-file-result]")`;
const panel = `document.querySelector("aside[aria-labelledby]")`;

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const conv = (await api("/api/conversations?limit=100")).body.conversations.find((c) => c.title.includes("W8 Berkas"));
  check("percakapan seed W8 Berkas ditemukan", Boolean(conv));
  if (!conv) return;
  await ev(`location.hash = "#/chat?c=${conv.id}"`);
  await page.send("Page.reload");
  const found = await waitFor(() => ev(`!!${card}`), 20_000);
  check("kartu berkas tampil", Boolean(found));
  if (!found) return;
  await sleep(1500);
  await waitFor(() => ev(`!!${card}`), 10_000);
  const geo = await ev(`(() => { const c = ${card}; const r = c.getBoundingClientRect(); const ps = c.querySelectorAll("p"); const svg = c.querySelector("svg").getBoundingClientRect(); const b = [...c.querySelectorAll("button")].find((x) => x.textContent.trim() === "Preview"); /* L5.7: tombol Open (L5.7) mendahului Preview */ return { w: Math.round(r.width), name: ps[0].textContent, nameFs: getComputedStyle(ps[0]).fontSize, meta: ps[1].textContent, metaFs: getComputedStyle(ps[1]).fontSize, ico: svg.width, btn: b.textContent, btnFs: getComputedStyle(b).fontSize, radius: getComputedStyle(c).borderRadius }; })()`);
  console.log("  geo:", JSON.stringify(geo));
  check("nama ci-report.md 13px", geo.name === "ci-report.md" && geo.nameFs === "13px", `${geo.name} ${geo.nameFs}`);
  check("meta 'Markdown · N KB' 12px", /^Markdown · [\d.]+ KB$/.test(geo.meta) && geo.metaFs === "12px", `${geo.meta} ${geo.metaFs}`);
  check("ikon 20px, lebar ≤ 340px, radius 12px", geo.ico === 20 && geo.w <= 340 && geo.radius === "12px", `${geo.ico} ${geo.w} ${geo.radius}`);
  check("tombol Preview 12px", geo.btn === "Preview" && geo.btnFs === "12px", `${geo.btn} ${geo.btnFs}`);
  await shot(`${tag}-1-kartu`);
  await click(`[...${card}.querySelectorAll("button")].find((x) => x.textContent.trim() === "Preview")`);
  const opened = await waitFor(() => ev(`${panel} && ${panel}.innerText.includes("Laporan CI")`), 8000);
  check("tombol Preview membuka preview dengan isi berkas", Boolean(opened));
  await sleep(500);
  await shot(`${tag}-2-preview`);
  await click(`document.querySelector('[aria-label="Close file preview"]')`);
  const closed = await waitFor(() => ev(`!${panel}`), 4000);
  check("tombol Close menutup preview", Boolean(closed));
  await click(`${card}.querySelector("p")`);
  const opened2 = await waitFor(() => ev(`${panel} && ${panel}.innerText.includes("Laporan CI")`), 8000);
  check("klik badan kartu membuka preview", Boolean(opened2));
  await click(`document.querySelector('[aria-label="Close file preview"]')`);
  await sleep(300);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of (process.env.P78_THEMES ?? "light,dark").split(",")) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
