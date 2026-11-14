/**
 * Uji 11.2s (toggle sidebar di toolbar halaman): di Electron nyata lewat CDP, tombol "Toggle sidebar" di AppToolbar Inbox/Tasks/Knowledge
 * tidak ada pada lebar >= 900 px (1280) dan ada pada < 900 px (800, membuka overlay). Terang+gelap, foto PNG.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P112S_OUT>/p11-2s-<halaman>-<lebar>-<tema>[-overlay].png
 *
 *   node test/p11-2s-toggle-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112s-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P112S_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P112S_TAG ?? "sesudah";
const outDir = process.env.P112S_OUT ?? join(here, "out", "shots");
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
const shot = async (theme, name) => writeFileSync(join(outDir, `p11-2s-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
const BUTTONS = `[...document.querySelectorAll("button[data-variant='plain']")].filter((b) => b.getBoundingClientRect().width > 0)`;

const PAGE_TOGGLE = `[...document.querySelectorAll("button[aria-label='Toggle sidebar']")].filter((b) => !b.closest("aside")).length`;
const ASIDE_W = `(() => { const a = document.querySelector("[role=dialog]"); return a ? Math.round(a.getBoundingClientRect().width) : 0; })()`;
const shot2 = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["terang", "gelap"]) {
    const t = theme === "terang" ? "light" : "dark";
    console.log(`
== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(t)}), window.works.desktop.setTheme(${JSON.stringify(t)}), location.hash = "#/inbox")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    for (const [w, h] of [[1280, 800], [800, 600]]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      for (const name of ["inbox", "tasks", "knowledge"]) {
        await ev(`location.hash = "#/${name}"`);
        await waitFor(() => ev(`!!document.querySelector("header.app-toolbar h1")`), 15_000);
        await sleep(900);
        const n = await ev(PAGE_TOGGLE);
        const want = w >= 900 ? 0 : 1;
        check(`${theme} ${w} ${name}: tombol toolbar ${want ? "ada" : "tidak ada"}`, n === want, String(n));
        const title = await ev(`(() => { const r = document.querySelector("header.app-toolbar h1").getBoundingClientRect(); const h = document.querySelector("header.app-toolbar").getBoundingClientRect(); return { left: Math.round(r.left - h.left), hh: Math.round(h.height) }; })()`);
        check(`${theme} ${w} ${name}: toolbar 48 px`, title.hh === 48, JSON.stringify(title));
        await shot2(`p11-2s-${name}-${w}-${theme}`);
        if (w < 900) {
          check(`${theme} ${w} ${name}: sidebar tertutup sebelum klik`, (await ev(ASIDE_W)) === 0, String(await ev(ASIDE_W)));
          await ev(`[...document.querySelectorAll("button[aria-label='Toggle sidebar']")].find((b) => !b.closest("aside")).click()`);
          await sleep(600);
          const aw = await ev(ASIDE_W);
          check(`${theme} ${w} ${name}: klik membuka overlay`, aw > 0, String(aw));
          if (name === "tasks") await shot2(`p11-2s-${name}-${w}-${theme}-overlay`);
          await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
          await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
          await sleep(500);
        }
      }
    }
    await page.send("Emulation.clearDeviceMetricsOverride");
  }
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  try { page?.close?.(); } catch {}
  electron.kill();
  const failed = results.filter((r) => !r.ok);
  console.log(`
${results.length - failed.length}/${results.length} lulus`);
  for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
  process.exit(failed.length ? 1 : 0);
}
