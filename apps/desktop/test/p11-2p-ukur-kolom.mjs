/**
 * Uji interaksi 4.6 (kartu rail) di Electron nyata lewat CDP, terang dan gelap: ikon depan, chevron paling akhir dan berputar,
 * body animasi buka/tutup, hover header. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p5-8-token-interaksi.mjs   (butuh `npm run build` di apps/ui; P58_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112p-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const outDir = process.env.P112P_OUT ?? join(repoRoot, "docs", "status", "uji-14b", "p11-2p");
mkdirSync(outDir, { recursive: true });
let page;
const sleep2 = sleep;
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch { /* ulangi */ } await sleep2(150); }
  return null;
}
const ev = (e) => page.evaluate(e);
const frame = () => page.send("Page.captureScreenshot", { format: "jpeg", quality: 5 });
const settle = async (ms) => { const end = Date.now() + ms; while (Date.now() < end) { await frame(); await sleep(60); } };
/** Ukur kolom, dock, rail relatif area chat; PNG hanya bila `png`. */
const geo = () => ev(`(() => {
  const q = (s) => document.querySelector(s);
  const b = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right) }; };
  return { vw: innerWidth, area: b(q("[data-chat-area]")), col: b(q("[data-chat-column]")), rail: b(q("[data-session-rail]")), cmp: b(q("[data-composer-input]")?.closest("[data-dock]") && q("[data-composer-input]").closest("[data-composer], form, div")), railOpen: !!q("[data-session-rail]"), sw: document.documentElement.scrollWidth };
})()`);
const rows = [];
const theme = process.env.P112P_THEME ? [process.env.P112P_THEME] : ["light", "dark"];
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable"); await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const th of theme) for (const width of [1280, 1488, 1712]) for (const side of ["hidden", "rail", "expanded"]) for (const rail of [false, true]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(th)}), localStorage.setItem("works.sessionRail", ${rail ? '"1"' : '"0"'}), localStorage.setItem("works.sidebarCollapsed", ${side === "hidden" ? '"1"' : '"0"'}), localStorage.setItem("works.sidebarRail", ${side === "rail" ? '"1"' : '"0"'}), window.works.desktop.setTheme(${JSON.stringify(th)}))`);
    const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const j = await r.json(); return j.conversations[0]?.id; })()`);
    await ev(`location.hash = "#/chat?c=${id}"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
    await sleep(1200); await settle(700);
    const g = await geo();
    const colW = g.col.r - g.col.l;
    const center = g.col.l + colW / 2 - g.area.l;
    const shift = Math.round(((g.area.r - g.area.l) / 2) - center);
    const gap = g.rail ? g.rail.l - g.col.r : null;
    rows.push({ th, width, side, rail, areaW: g.area.r - g.area.l, colL: g.col.l, colR: g.col.r, shift, railL: g.rail?.l ?? null, gap, sw: g.sw - g.vw });
    console.log(JSON.stringify(rows.at(-1)));
    if (side === "hidden" || (side === "expanded" && width === 1280 && rail)) writeFileSync(join(outDir, `${th}-${width}-${side}-${rail ? "rail" : "norail"}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  }
} catch (error) { console.log("GALAT", error.stack); } finally { electron.kill(); }
writeFileSync(join(outDir, "ukur.json"), JSON.stringify(rows, null, 1));
process.exit(0);
