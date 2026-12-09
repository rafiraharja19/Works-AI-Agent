/**
 * Uji interaksi Fase 30.6 (resize tepi sidebar 245 px, 190-360, tersimpan, sinkron; accordion Bots/Recents) di Electron nyata lewat CDP.
 * Data seed sementara; terang/gelap x 720/1280/1920; screenshot ke docs/design/screenshots/fase-30-6-sidebar/.
 *
 *   node test/30-6-sidebar-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-sb306-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, "--demo"], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-30-6-sidebar");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
let subId;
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
const shot = async (name) => writeFileSync(join(shotDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function clickAt(x, y) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}
async function clickEl(expr) {
  const rect = await ev(`(() => { const el = ${expr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await clickAt(rect.x, rect.y);
  return true;
}


const aside = () => ev(`(() => { const a = document.querySelector("aside[data-sidebar-mode]"); if (!a) return null; const r = a.getBoundingClientRect(); return { w: Math.round(r.width), sep: a.querySelector('[role="separator"]')?.getAttribute("aria-valuenow") ?? null }; })()`);
const drag = async (fromX, toX) => {
  const y = 400;
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: fromX, y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: fromX, y, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= 8; i += 1) await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: fromX + ((toX - fromX) * i) / 8, y, button: "left", buttons: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: toX, y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(600);
};
const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
const view = (width) => page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await ev(`localStorage.removeItem("works.sidebarWidth"); localStorage.removeItem("works.sidebarSections")`);
  await setTheme(theme);
  await view(width);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.body && !!document.querySelector("[data-chat-column]")`), 30_000);
  await sleep(500);
  const bg = await ev(`getComputedStyle(document.body).backgroundColor`);
  check(`${tag}: tema ${theme} (latar ${bg})`, (await ev(`document.documentElement.dataset.theme ?? document.documentElement.className`)).includes(theme));
  check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  if (width < 900) {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", modifiers: 2, key: "\\", code: "Backslash", windowsVirtualKeyCode: 220 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: "\\", code: "Backslash", windowsVirtualKeyCode: 220 });
    const open = await waitFor(() => ev(`!!document.querySelector('[role="dialog"][aria-label="Main navigation"]')`), 5000);
    check(`${tag}: overlay terbuka, tanpa pegangan resize`, Boolean(open) && (await ev(`!document.querySelector('[role="dialog"] [role="separator"]')`)));
    check(`${tag}: accordion Bots dan Recents di overlay`, await ev(`[...document.querySelectorAll('[role="dialog"] button[aria-expanded]')].map((b) => b.innerText.trim()).filter((t) => t === "Bots" || t === "Recents").join() === "Bots,Recents"`));
    await shot(`${tag}-overlay`);
    return;
  }
  const first = await waitFor(() => aside());
  check(`${tag}: lebar bawaan 245`, first?.w === 245 && first?.sep === "245", JSON.stringify(first));
  await shot(`${tag}-1-bawaan`);
  const hx = () => ev(`(() => { const r = document.querySelector('[role="separator"]').getBoundingClientRect(); return r.left + r.width / 2; })()`);
  const h0 = await hx();
  await drag(h0, h0 + 85);
  const grown = await aside();
  check(`${tag}: tarik ke kanan ~330`, grown && grown.w > 300 && grown.w < 345, JSON.stringify(grown));
  await shot(`${tag}-2-lebar-330`);
  await drag(await hx(), 1800);
  check(`${tag}: batas atas 360`, (await aside())?.w === 360);
    await drag(await hx(), 0);
  check(`${tag}: batas bawah 190`, (await aside())?.w === 190);
  await shot(`${tag}-3-lebar-190`);
  await page.send("Page.reload");
  await sleep(2500);
  await waitFor(() => ev(`!!document.querySelector("[role=separator]")`), 20_000);
  await waitFor(() => aside());
  { const sv = await aside(); check(`${tag}: tersimpan setelah muat ulang`, sv?.w === 190, JSON.stringify(sv)); }
  await ev(`window.dispatchEvent(new StorageEvent("storage", { key: "works.sidebarWidth" }))`);
  await ev(`localStorage.setItem("works.sidebarWidth", "300"); window.dispatchEvent(new StorageEvent("storage", { key: "works.sidebarWidth" }))`);
  await sleep(600);
  { const sy = await aside(); check(`${tag}: sinkron lintas jendela (event storage)`, sy?.w === 300, JSON.stringify(sy)); }
  await ev(`document.querySelector('[role="separator"]').dispatchEvent(new MouseEvent("dblclick", { bubbles: true }))`);
  await sleep(600);
  { const dc = await aside(); check(`${tag}: klik ganda reset 245`, dc?.w === 245, JSON.stringify(dc)); }
  await ev(`document.querySelector('[role="separator"]').focus()`);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await sleep(600);
  check(`${tag}: panah kanan +16`, (await aside())?.w === 261);
  const exp = await ev(`[...document.querySelectorAll("aside button[aria-expanded]")].filter((b) => ["Bots", "Recents"].includes(b.innerText.trim())).map((b) => b.innerText.trim() + ":" + b.getAttribute("aria-expanded")).join()`);
  check(`${tag}: Bots dan Recents terbuka bawaan`, exp === "Bots:true,Recents:true", exp);
  await clickEl(`[...document.querySelectorAll("aside button[aria-expanded]")].find((b) => b.innerText.trim() === "Bots")`);
  await sleep(200);
  await shot(`${tag}-4-bots-terlipat`);
  check(`${tag}: Bots terlipat dan tersimpan`, (await ev(`JSON.parse(localStorage.getItem("works.sidebarSections") ?? "{}").bots`)) === false);
  await clickEl(`[...document.querySelectorAll("aside button[aria-expanded]")].find((b) => b.innerText.trim() === "Recents")`);
  await sleep(200);
  check(`${tag}: Recents terlipat menyembunyikan daftar`, await ev(`!document.querySelector("aside [data-sidebar-recents]")`));
  await shot(`${tag}-5-recents-terlipat`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  page.on((event) => {
    if (event.method === "Runtime.exceptionThrown") pageErrors.push((event.params?.exceptionDetails?.exception?.description ?? "exception").split(String.fromCharCode(10))[0]);
  });
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await ev(`location.hash = "#/chat"`);
  for (const theme of ["light", "dark"]) for (const width of [720, 1280, 1920]) await suite(theme, width);
  check("tanpa galat halaman", pageErrors.length === 0, pageErrors.join(" | "));
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
