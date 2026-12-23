/**
 * Uji interaksi 8.2c (pane Usage & budget) di Electron nyata lewat CDP: tiga kartu, ubah budget lalu simpan dan muat ulang, pane Data tanpa budget, terang+gelap, 1280/1712.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P82C_OUT>/p8-2c-<P82C_TAG>-<tema>-<keadaan>.png
 *
 *   P82C_TAG=sesudah node test/p8-2c-icon-button-interaksi.mjs   (butuh `npm run build` di apps/ui; P82C_UI_DIR = dist lain bila perlu)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p82c-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P82C_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P82C_TAG ?? "sesudah";
const outDir = process.env.P82C_OUT ?? join(here, "out", "shots");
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
const shot = async (theme, name) => writeFileSync(join(outDir, `p8-2c-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
  const modal = `document.querySelector("[data-settings-page]")`;
  const openPane = async (label) => {
    await ev(`(() => { const m = ${modal}; [...m.querySelectorAll("nav a")].find((a) => a.textContent.trim().startsWith(${JSON.stringify(label)})).click(); })()`);
    await sleep(900);
  };
  const cards = () => ev(`[...${modal}.querySelectorAll("h2")].map((h) => h.textContent.trim()).filter((t) => t !== "Settings")`);
  for (const theme of ["light", "dark"]) {
    console.log(`\n== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/chat")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    await ev(`[...document.querySelectorAll("a")].find((a) => a.getAttribute("href")?.includes("/settings")).click()`);
    check(`${theme}: modal terbuka`, !!(await waitFor(() => ev(`!!${modal}`), 10_000)));
    await openPane("Usage");
    const titles = await cards();
    check(`${theme}: kartu This month, Budget, By model berurutan di atas`, titles[0].startsWith("This month") && titles[1].startsWith("Budget") && titles[2].startsWith("By model"), JSON.stringify(titles));
    for (const w of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      const sx = await ev(`document.documentElement.scrollWidth > innerWidth`);
      check(`${theme} ${w}: tanpa gulir horizontal halaman`, !sx);
      await shot(theme, `usage-${w}`);
    }
    await page.send("Emulation.clearDeviceMetricsOverride");
    if (theme === "light") {
      // ubah budget bulanan dan simpan, lalu muat ulang: nilainya bertahan.
      const setInput = (label, value) => ev(`(() => { const i = ${modal}.querySelector('input[aria-label=${JSON.stringify(label)}]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
      const save = (label) => ev(`${modal}.querySelector('input[aria-label=${JSON.stringify(label)}]').closest("form").querySelector("button").click()`);
      await setInput("Per month", "12.5"); await sleep(200); await save("Per month"); await sleep(1200);
      await setInput("Per task", "75000"); await sleep(200); await save("Per task"); await sleep(1200);
      const hasBar = await ev(`!!${modal}.querySelector("[role=progressbar]")`);
      check("light: setelah isi batas bulanan, bar dan 'of $12.50' tampil", hasBar && (await ev(`${modal}.innerText.includes("of $12.50")`)));
      await shot("light", "usage-disimpan");
      await ev(`location.hash = "#/settings?section=usage"`); await ev(`window.__old = 1`); await page.send("Page.reload"); await waitFor(() => ev(`!window.__old`), 20_000);
      await waitFor(() => ev(`!!${modal}?.querySelector('input[aria-label="Per month"]')`), 20_000); await sleep(800);
      const vals = await ev(`[${modal}.querySelector('input[aria-label="Per month"]').value, ${modal}.querySelector('input[aria-label="Per task"]').value]`);
      check("light: nilai budget bertahan setelah muat ulang", vals[0] === "12.5" && vals[1] === "75000", JSON.stringify(vals));
    }
    await openPane("Data");
    const dataText = await ev(`${modal}.innerText`);
    check(`${theme}: pane Data tidak lagi memuat budget`, !/Token budget|Tokens per task|Per task/.test(dataText) && /Data cleanup/.test(dataText));
    await shot(theme, "data");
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
