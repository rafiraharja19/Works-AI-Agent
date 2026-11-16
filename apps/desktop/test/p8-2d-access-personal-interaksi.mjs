/**
 * Uji interaksi 8.2d (pane Access dan Personal) di Electron nyata lewat CDP: Add folder, switch Outside allowed folders, Learning di Personal dan tidak di Approvals, terang+gelap, 1280/1712.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P82D_OUT>/p8-2d-<P82D_TAG>-<tema>-<keadaan>.png
 *
 *   P82D_TAG=sesudah node test/p8-2d-icon-button-interaksi.mjs   (butuh `npm run build` di apps/ui; P82D_UI_DIR = dist lain bila perlu)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p82d-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P82D_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P82D_TAG ?? "sesudah";
const outDir = process.env.P82D_OUT ?? join(here, "out", "shots");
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
const shot = async (theme, name) => writeFileSync(join(outDir, `p8-2d-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
const BUTTONS = `[...document.querySelectorAll("button[data-variant='plain']")].filter((b) => b.getBoundingClientRect().width > 0)`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const key = (k, code) => page.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code: code ?? k, windowsVirtualKeyCode: k === "Escape" ? 27 : 9 }).then(() => page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: code ?? k }));
  const modal = `document.querySelector("[role=dialog]")`;
  const openPane = async (label) => {
    await ev(`(() => { const m = ${modal}; [...m.querySelectorAll("nav a")].find((a) => a.textContent.trim().startsWith(${JSON.stringify(label)})).click(); })()`);
    await sleep(900);
  };
  const cards = () => ev(`[...${modal}.querySelectorAll("h2")].map((h) => h.textContent.trim()).filter((t) => t !== "Settings")`);
  for (const theme of ["light", "dark"]) {
    console.log(`
== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/chat")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    await ev(`[...document.querySelectorAll("a")].find((a) => a.getAttribute("href")?.includes("/settings")).click()`);
    check(`${theme}: modal terbuka`, !!(await waitFor(() => ev(`!!${modal}`), 10_000)));
    const clickBtn = (name) => ev(`[...${modal}.querySelectorAll("button")].find((b) => b.textContent.trim() === ${JSON.stringify(name)}).click()`);
    const sw = (label) => `${modal}.querySelector('button[role=switch][aria-label=${JSON.stringify(label)}]')`;

    await openPane("Access");
    const titles = await cards();
    check(`${theme}: kartu Allowed folders lalu Outside allowed folders`, titles[0].startsWith("Allowed folders") && titles[1].startsWith("Outside allowed folders"), JSON.stringify(titles));
    check(`${theme}: Add folder membuka form`, (await clickBtn("Add folder"), await sleep(300), await ev(`!!${modal}.querySelector("form #allowed-folder-path")`)));
    const before = await ev(`${sw("Outside allowed folders")}.getAttribute("aria-checked")`);
    await ev(`${sw("Outside allowed folders")}.click()`); await sleep(900);
    const after = await ev(`${sw("Outside allowed folders")}.getAttribute("aria-checked")`);
    check(`${theme}: switch Outside allowed folders berubah`, before !== after, `${before} -> ${after}`);
    check(`${theme}: baris status tampil saat nyala`, after === "true" ? await ev(`${modal}.innerText.includes("Each outside read still needs your approval and is logged.")`) : true);
    for (const w of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      check(`${theme} ${w}: Access tanpa gulir horizontal`, !(await ev(`document.documentElement.scrollWidth > innerWidth`)));
      await shot(theme, `access-${w}`);
    }
    await page.send("Emulation.clearDeviceMetricsOverride");
    await ev(`${sw("Outside allowed folders")}.click()`); await sleep(600); // kembalikan

    await openPane("Personal");
    const pt = await cards();
    check(`${theme}: Learning ada di Personal`, pt.some((t) => t.startsWith("Learning")) && (await ev(`/[0-9]+ lessons? this week/.test(${modal}.innerText)`)), JSON.stringify(pt));
    for (const w of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      check(`${theme} ${w}: Personal tanpa gulir horizontal`, !(await ev(`document.documentElement.scrollWidth > innerWidth`)));
      await shot(theme, `personal-${w}`);
    }
    await page.send("Emulation.clearDeviceMetricsOverride");

    await openPane("Approvals");
    check(`${theme}: Learning tidak ada di Approvals`, !(await cards()).some((t) => t.startsWith("Learning")) && !(await ev(`!!${sw("Learn from my work in the background")}`)));
    await shot(theme, "approvals");
    await ev(`${modal}.querySelector("button").click()`);
    await sleep(500);
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
