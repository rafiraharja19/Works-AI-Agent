/**
 * Uji Electron 29.1 (skala tombol 24/28/32/36): chat, settings, inbox, sidebar; terang dan gelap; 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Jalankan: node test/29-1-tombol-interaksi.mjs (butuh `npm run build -w @works/ui`; BTN291_OUT = folder screenshot).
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

const dataDir = mkdtempSync(join(tmpdir(), "works-btn291-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(manual, "seed_p9_9a.py"), "--data-dir", dataDir], { stdio: "pipe" });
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
const outDir = process.env.BTN291_OUT ?? join(here, "out", "shots");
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
    await sleep(200);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `btn-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const api = (path, init) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }); return { status: r.status, body: await r.text() }; })()`);
const goto = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await sleep(1500);
};
const SCALE = [24, 28, 32, 36];
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);
  check("backend menjawab", !!(await waitFor(async () => (await api("/api/inbox")).status === 200, 120_000)));
  const convs = JSON.parse((await api("/api/conversations")).body);
  const conv = (Array.isArray(convs) ? convs : convs.items ?? convs.conversations ?? [])[0];
  console.log("  INFO percakapan seed:", conv?.id);
  const routes = [["inbox", "#/inbox"], ["settings", "#/settings"], ["chat", conv ? `#/chat?c=${conv.id}` : "#/chat"]];
  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    for (const width of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      for (const [name, hash] of routes) {
        await goto(hash);
        await sleep(800);
        await shot(`${name}-${theme}-${width}`);
        check(`${name} ${theme} ${width}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
        const bad = await ev(`[...document.querySelectorAll("button[data-variant]")].filter((b) => b.offsetParent && b.getBoundingClientRect().height > 0).map((b) => ({ h: Math.round(b.getBoundingClientRect().height), t: (b.getAttribute("aria-label") || b.textContent || "").trim().slice(0, 30), c: b.className.includes("[--size-free]") })).filter((b) => ![${width <= 720 ? [...SCALE, 40] : SCALE}].includes(b.h) && !b.c)`);
        check(`${name} ${theme} ${width}: tinggi tombol = skala`, bad.length === 0, JSON.stringify(bad.slice(0, 6)));
      }
    }
  }
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} GAGAL dari ${results.length}` : `\nSemua ${results.length} pemeriksaan OK`);
process.exit(failed.length ? 1 : 0);
