/**
 * Uji 11.2r (strip tombol jendela ikut redup): Electron nyata; foto PrintWindow jendela asli (strip titleBarOverlay ikut terfoto).
 * Terang+gelap: polos, Settings, dialog konfirmasi (mode Auto), setelah ditutup, dan tema diganti saat Settings terbuka.
 * Data seed SEMENTARA. Foto: <P112R_OUT>/p11-2r-<tema>-<keadaan>.png.   node test/p11-2r-tombol-redup-interaksi.mjs
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";
import { option, trigger } from "./select.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p112r-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P112R_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P112R_TAG ?? "sesudah";
const outDir = process.env.P112R_OUT ?? join(here, "out", "shots");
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
const shot = async (theme, name) => writeFileSync(join(outDir, `p11-2r-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
const BUTTONS = `[...document.querySelectorAll("button[data-variant='plain']")].filter((b) => b.getBoundingClientRect().width > 0)`;

const PAGE_TOGGLE = `[...document.querySelectorAll("button[aria-label='Toggle sidebar']")].filter((b) => !b.closest("aside")).length`;
const ASIDE_W = `(() => { const a = document.querySelector("[data-settings-page]"); return a ? Math.round(a.getBoundingClientRect().width) : 0; })()`;
const shot2 = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

const stripColor = async (name, theme) => {
  await page.send("Page.bringToFront");
  await sleep(300);
  const file = join(outDir, `p11-2r-${theme}-${name}.png`);
  execFileSync("powershell", ["-NoProfile", "-File", join(here, "printwindow.ps1"), "-ProcId", String(electron.pid), "-Out", file]);
  return file;
};
const SETTINGS_LINK = `(() => { const l = [...document.querySelectorAll("a")].find((a) => a.getAttribute("href")?.includes("/settings")); l.click(); return true; })()`;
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
    await stripColor("1-polos", theme);
    await ev(SETTINGS_LINK);
    check(`${theme}: modal Settings terbuka`, !!(await waitFor(() => ev(`!!document.querySelector("[data-settings-page]")`), 10_000)));
    await sleep(700);
    await stripColor("2-settings", theme);
    // Ganti tema lewat UI (Appearance) saat Settings terbuka: strip harus mengikuti tema baru sambil tetap redup.
    const other = t === "light" ? "Dark" : "Light";
    const setThemeUi = (name) => ev(`(async () => { const m = ${trigger("Theme")}; if (!m) return false; m.click(); await new Promise((r) => setTimeout(r, 250)); const o = ${option(name)}; o?.click(); return !!o; })()`);
    const click = (text, sel) => ev(`(() => { const b = [...document.querySelectorAll(${JSON.stringify(sel)})].find((x) => (x.textContent?.trim() === ${JSON.stringify(text)} || x.getAttribute("aria-label") === ${JSON.stringify(text)})); if (!b) return false; b.click(); return true; })()`);
    check(`${theme}: pane Appearance`, await click("Appearance", "[data-settings-page] button, [data-settings-page] a"));
    await sleep(600);
    check(`${theme}: ganti tema ke ${other}`, await setThemeUi(other));
    await sleep(700);
    check(`${theme}: Settings masih terbuka setelah ganti tema`, await ev(`!!document.querySelector("[data-settings-page]")`));
    await stripColor("3-settings-tema-diganti", theme);
    await setThemeUi(t === "light" ? "Light" : "Dark");
    await sleep(500);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await waitFor(() => ev(`!document.querySelector("[data-settings-page]")`), 10_000);
    await sleep(800);
    await stripColor("4-setelah-ditutup", theme);
    await ev(`location.hash = "#/chat"`);
    await sleep(1500);
    const rect = await ev(`(() => { const r = document.querySelector("[data-mode-picker]").getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
    for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
    await sleep(400);
    const opened = await ev(`(() => { const b = [...document.querySelectorAll("[role=menuitemradio],[role=menuitem]")].find((x) => x.textContent?.trim().startsWith("Auto")); if (!b) return false; b.click(); return true; })()`);
    check(`${theme}: tombol mode Auto ditemukan`, opened);
    if (opened) {
      await waitFor(() => ev(`!!document.querySelector("[role=alertdialog]")`), 5_000);
      await sleep(700);
      await stripColor("5-konfirmasi", theme);
      await ev(`[...document.querySelectorAll("[role=alertdialog] button")].find((b) => b.textContent?.trim() === "Cancel")?.click()`);
      await sleep(800);
      await stripColor("6-konfirmasi-ditutup", theme);
    }
  }
} catch (error) {
  check("skrip tanpa galat", false, String(error?.stack ?? error));
} finally {
  page?.close?.();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} OK; foto di ${outDir}`);
process.exit(failed.length ? 1 : 0);
