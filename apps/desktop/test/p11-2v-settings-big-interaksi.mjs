/**
 * Uji 11.2v (Settings Big di bawah strip tombol jendela 48 px): klik segmented "Settings size" di Appearance di Electron nyata lewat CDP, ukur modal (px), atribut data-settings-size, persistensi setelah reload, terang+gelap, 1280x800 / 1712x900 / 1024x700 (Big menyusut).
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P112V_OUT>/p11-2v-<P112V_TAG>-<tema>-<ukuran>-<lebar>.png
 *
 *   node test/p11-2v-ukuran-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112l-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P112V_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P112V_TAG ?? "sesudah";
const outDir = process.env.P112V_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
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
const shot = async (theme, name) => writeFileSync(join(outDir, `p11-2v-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
const BUTTONS = `[...document.querySelectorAll("button[data-variant='plain']")].filter((b) => b.getBoundingClientRect().width > 0)`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const rect = `(() => { const r = document.querySelector("[role=dialog]").getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), top: Math.round(r.top), bottom: Math.round(r.bottom) }; })()`;
  const sizes = { small: [760, 520, "Small"], medium: [900, 600, "Medium"], large: [1100, 760, "Big"] };
  const views = [[1600, 1020], [1280, 800], [1100, 560]];
  for (const theme of ["light", "dark"]) {
    console.log(`
== tema ${theme} ==`);
    await ev(`(localStorage.removeItem("works.appearance"), localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    for (const [w, h] of views) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await ev(`location.hash = "#/chat"`); await sleep(500);
      await ev(`location.hash = "#/settings?section=appearance"`);
      await waitFor(() => ev(`!!document.querySelector("[role=dialog] [role=radiogroup][aria-label='Settings size']")`), 10_000);
      await sleep(800);
      for (const [key, [sw, sh, label]] of Object.entries(sizes)) {
        await ev(`[...document.querySelectorAll("[role=dialog] [role=radiogroup][aria-label='Settings size'] [role=radio]")].find((b) => b.textContent.trim() === ${JSON.stringify(label)}).click()`);
        await sleep(500);
        const r = await ev(rect);
        const attr = await ev(`document.documentElement.getAttribute("data-settings-size")`);
        const big = key === "large";
        const ew = Math.min(sw, w - 32), eh = big ? Math.min(sh, h - 64) : Math.min(sh, h - 32);
        const etop = big ? 56 : Math.round((h - eh) / 2);
        check(`${theme} ${w}x${h} ${key}: modal ${ew}x${eh}`, r.w === ew && r.h === eh, `${r.w}x${r.h}`);
        check(`${theme} ${w}x${h} ${key}: tepi atas ${etop}${big ? " (strip 48 + 8)" : ""}`, Math.abs(r.top - etop) <= 1, String(r.top));
        if (big) check(`${theme} ${w}x${h} ${key}: tepi bawah di dalam jendela`, r.bottom <= h - 8 + 1, String(r.bottom));
        const close = await ev(`(() => { const r = document.querySelector("[role=dialog] button svg.lucide-x")?.closest("button").getBoundingClientRect(); return r ? { top: Math.round(r.top), right: Math.round(r.right) } : null; })()`);
        if (big) check(`${theme} ${w}x${h} ${key}: tombol × di bawah strip (>= 48)`, !!close && close.top >= 48, JSON.stringify(close));
        check(`${theme} ${w}x${h} ${key}: atribut`, attr === (key === "medium" ? null : key), String(attr));
        const checked = await ev(`document.querySelector("[role=dialog] [role=radiogroup][aria-label='Settings size'] [aria-checked=true]")?.textContent.trim()`);
        check(`${theme} ${w}x${h} ${key}: segmented terpilih`, checked === label, String(checked));
        await shot(theme, `${key}-${w}`);
      }
      // persistensi: Big + reload tetap Big
      await ev(`[...document.querySelectorAll("[role=dialog] [role=radiogroup][aria-label='Settings size'] [role=radio]")].find((b) => b.textContent.trim() === "Big").click()`);
      await page.send("Page.reload");
      await waitFor(() => ev(`!!document.querySelector("[role=dialog] [role=radiogroup][aria-label='Settings size']")`), 20_000);
      await sleep(800);
      const rr = await ev(rect);
      check(`${theme} ${w}x${h}: Big bertahan setelah reload`, rr.w === Math.min(1100, w - 32) && rr.h === Math.min(760, h - 64) && rr.top === 56, `${rr.w}x${rr.h}`);
      await ev(`localStorage.removeItem("works.appearance")`);
      await page.send("Page.reload");
      await waitFor(() => ev(`!!document.querySelector("[role=dialog]")`), 20_000);
      await sleep(500);
    }
    await page.send("Emulation.clearDeviceMetricsOverride");
  }
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  try { page?.close?.(); } catch {}
  electron.kill();
  console.log(`
GAGAL: ${results.filter((r) => !r.ok).length} dari ${results.length}`);
  process.exit(results.some((r) => !r.ok) ? 1 : 0);
}
