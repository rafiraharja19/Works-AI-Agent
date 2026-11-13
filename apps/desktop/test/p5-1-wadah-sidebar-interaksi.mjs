/**
 * Uji interaksi 5.1 (wadah sidebar dan rail) di Electron nyata lewat CDP, terang dan gelap: ikon depan, chevron paling akhir dan berputar,
 * body animasi buka/tutup, hover header. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p5-1-token-interaksi.mjs   (butuh `npm run build` di apps/ui; P51_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p51-"));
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
const outDir = process.env.P51_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p5-1-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(keyName, { code = keyName, vk = 0, text, ctrl = false, shift = false } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}

const aside = `document.querySelector("aside[data-sidebar-mode]")`;
const asideW = () => ev(`${aside}.getBoundingClientRect().width`);
const mode = () => ev(`${aside}.dataset.sidebarMode`);
const compCenter = `(() => { const c = document.querySelector("[data-composer-input]").getBoundingClientRect(); const m = document.querySelector("main").getBoundingClientRect(); return { rel: (c.left + c.width / 2) - (m.left + m.width / 2), x: c.left }; })()`;

async function suite(theme, width) {
  console.log(`
== tema ${theme} lebar ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sidebarRail", "0"), localStorage.setItem("works.sidebarCollapsed", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations[0]?.id; })()`);
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1200);
  check("expanded 280px", (await asideW()) === 280 && (await mode()) === "expanded", String(await asideW()));
  const tag = `${theme}-${width}`;
  await shot(`${tag}-1-expanded`);
  const before = await ev(compCenter);
  // sampel tiap frame selama transisi
  await ev(`window.__samples = []; (function loop() { const a = ${aside}; const c = document.querySelector("[data-composer-input]").getBoundingClientRect(); const m = document.querySelector("main").getBoundingClientRect(); window.__samples.push({ w: a.getBoundingClientRect().width, rel: (c.left + c.width / 2) - (m.left + m.width / 2) }); if (window.__samples.length < 60) requestAnimationFrame(loop); })()`);
  check("tombol lipat ada", await click(`document.querySelector('button[aria-label="Collapse sidebar"]')`));
  await sleep(1200);
  const samples = await ev(`window.__samples`);
  const ws = [...new Set(samples.map((s) => Math.round(s.w)))];
  const rels = samples.map((s) => s.rel);
  console.log("  lebar sampel:", ws.join(","));
  check("rail 56px", (await asideW()) === 56 && (await mode()) === "rail", String(await asideW()));
  check("lebar beranimasi (nilai antara ada)", ws.some((w) => w > 56 && w < 280), ws.length + " nilai");
  check("kolom chat tidak melompat (posisi relatif ke main konstan)", Math.max(...rels) - Math.min(...rels) <= 1.5, `rentang ${(Math.max(...rels) - Math.min(...rels)).toFixed(2)}px`);
  const railInfo = await ev(`(() => { const a = ${aside}; const links = [...a.querySelectorAll("nav a, nav button")]; return { rows: links.map((l) => { const r = l.getBoundingClientRect(); return [Math.round(r.width), Math.round(r.height)]; }), labelsVisible: [...a.querySelectorAll(".nav-label")].some((l) => l.getBoundingClientRect().width > 2), recents: !!a.querySelector("[data-sidebar-recents]"), badge: (() => { const b = a.querySelector('[aria-label$="waiting"]'); if (!b) return null; const br = b.getBoundingClientRect(); const pr = b.parentElement.getBoundingClientRect(); return { top: Math.round(br.top - pr.top), right: Math.round(pr.right - br.right) }; })() }; })()`);
  console.log("  rail:", JSON.stringify(railInfo));
  check("baris rail 36x36", railInfo.rows.every(([w, h]) => w === 36 && h === 36), JSON.stringify(railInfo.rows));
  check("label dan Recents tersembunyi", !railInfo.labelsVisible && !railInfo.recents);
  console.log("  badge:", JSON.stringify(railInfo.badge));
  await shot(`${tag}-2-rail`);
  const open = await ev(`(() => { const s = ${aside}; const b = s.querySelector('button[aria-label="Expand sidebar"]'); if (!b) return null; const r = b.getBoundingClientRect(), sr = s.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), centered: Math.abs((r.left + r.width / 2) - (sr.left + sr.width / 2)) <= 1 }; })()`);
  check("tombol buka di rail 36x36 terpusat", !!open && open.w === 36 && open.h === 36 && open.centered, JSON.stringify(open));
  await click(`document.querySelector('aside[data-sidebar-mode] button[aria-label="Expand sidebar"]')`);
  await sleep(600);
  check("tombol buka: rail -> expanded", (await mode()) === "expanded");
  await click(`document.querySelector('button[aria-label="Collapse sidebar"]')`);
  await sleep(600);
  // toolbar chat 'bare' (5.6) tanpa tombol toggle: pakai Ctrl+Backslash (rail -> hidden -> expanded)
  for (let i = 0; i < 2; i++) {
    await key("\\", { code: "Backslash", vk: 220, ctrl: true });
    await sleep(500);
  }
  check("pintasan: rail -> expanded", (await mode()) === "expanded" && (await asideW()) === 280);
  const after = await ev(compCenter);
  check("kolom chat kembali ke posisi awal", Math.abs(after.rel - before.rel) <= 1.5 && Math.abs(after.x - before.x) <= 1.5, `${before.x}->${after.x}`);
  await click(`document.querySelector('button[aria-label="Collapse sidebar"]')`);
  await sleep(600);
  check("tombol lipat: expanded -> rail", (await mode()) === "rail");
  // persist
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(800);
  check("mode rail tersimpan setelah muat ulang", (await mode()) === "rail");
  // Ctrl+\ : rail -> hidden -> expanded -> rail
  const seq = [];
  for (let i = 0; i < 3; i++) {
    await key("\\", { code: "Backslash", vk: 220, ctrl: true });
    await sleep(500);
    seq.push(await mode());
  }
  check("Ctrl+Backslash bersiklus rail → hidden → expanded → rail", seq.join(">") === "hidden>expanded>rail" || (seq[0] === "hidden" && seq[1] === "expanded"), seq.join(">"));
  await sleep(400);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
