/**
 * Uji 14b-L L5.4 di Electron nyata lewat CDP, terang dan gelap, 1280: menu tata letak side chat (250 px, ikon kiri, centang kanan) terbuka dan tiap pilihan
 * (Left, Top, Bottom, Right, Fill, Split, Float). Data SEMENTARA (seed audit).
 *
 *   node test/l5-4-menu-side-chat-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l54-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(repoRoot, "docs", "status", "uji-14b-l", "l5-4");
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
const shotPrefix = "l5-4";
const shot = async (name) => writeFileSync(join(outDir, `${shotPrefix}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

/** Tombol sungguhan lewat Input (melewati menu aplikasi Electron seperti pengguna). */
async function key(keyName, { ctrl = false, shift = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
const ctrlSemicolon = () => key(";", { ctrl: true, code: "Semicolon", vk: 186 });
const ctrlW = () => key("w", { ctrl: true, code: "KeyW", vk: 87 });
const enter = () => key("Enter", { code: "Enter", vk: 13, text: "\r" });

async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  return true;
}
async function drag(selectorExpr, dx, dy) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  for (let i = 1; i <= 8; i++) await mouse("mouseMoved", rect.x + (dx * i) / 8, rect.y + (dy * i) / 8);
  await mouse("mouseReleased", rect.x + dx, rect.y + dy, 0);
  return true;
}

const PANEL = `document.querySelector("[data-side-chat-wrapper]")`;
const layoutMode = () => ev(`document.querySelector("[data-side-chat-layout]")?.getAttribute("data-side-chat-layout")`);
const TRIGGER = `document.querySelector('[data-side-chat] [aria-label="Side Chat layout"]')`;
const item = (label) => `[...document.querySelectorAll('[role=menuitemradio]')].find((el) => el.textContent.trim() === "${label}")`;
const frames = async () => { for (let i = 0; i < 8; i++) { await page.send("Page.captureScreenshot", { format: "jpeg", quality: 5 }); await sleep(60); } };
const openMenu = async () => {
  await frames();
  await click(TRIGGER);
  return Boolean(await waitFor(() => ev(`!!document.querySelector('[role=menu]')`), 3000));
};
const checked = () => ev(`[...document.querySelectorAll('[role=menuitemradio][aria-checked=true]')].map((el) => el.textContent.trim())`);
const menuInfo = () => ev(`(() => { const m = document.querySelector('[role=menu]'); const r = m.getBoundingClientRect(); const on = m.querySelector('[role=menuitemradio][aria-checked=true]'); const ck = on?.querySelector(':scope > svg:last-of-type'); const off = m.querySelector('[role=menuitemradio][aria-checked=false]'); return { w: m.offsetWidth, ckVisible: ck ? getComputedStyle(ck).visibility : null, ckX: ck ? Math.round(ck.getBoundingClientRect().left - r.left) : null, offVisible: off ? getComputedStyle(off.querySelector(':scope > svg:last-of-type')).visibility : null, dotHidden: on ? getComputedStyle(on.firstElementChild).display : null }; })()`);
const pick = async (label) => {
  await openMenu();
  await click(item(label));
  await sleep(350);
};

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  mkdirSync(outDir, { recursive: true });

  for (const theme of ["light", "dark"]) {
    console.log(`
== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.removeItem("works.sideChat.layout"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Side chat · 3 tab")?.id; })()`);
    await ev(`location.hash = "#/chat?c=${id}"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
    await sleep(1500);
    await ctrlSemicolon();
    check("panel terbuka (split kanan)", Boolean(await waitFor(() => ev(`document.querySelectorAll("[data-side-chat-tab]").length > 0`))) && (await layoutMode()) === "split");
    check("menu terbuka", await openMenu());
    const info = await menuInfo();
    check("lebar menu 250 px", info.w === 250, JSON.stringify(info));
    check("centang di kanan, terlihat pada pilihan aktif saja", info.ckVisible === "visible" && info.offVisible === "hidden" && info.ckX > 180, JSON.stringify(info));
    check("titik radio bawaan disembunyikan", info.dotHidden === "none");
    check("terpilih: Right + Split", JSON.stringify((await checked()).sort()) === JSON.stringify(["Right", "Split"]), JSON.stringify(await checked()));
    await shot(`${theme}-menu`);
    await key("Escape", { code: "Escape", vk: 27 });
    await sleep(250);

    for (const [label, expect] of [["Left", "Left"], ["Top", "Top"], ["Bottom", "Bottom"], ["Right", "Right"], ["Fill", "Fill"], ["Split", "Split"], ["Float", "Float"]]) {
      await pick(label);
      const mode = await layoutMode();
      const wantMode = label === "Fill" ? "fill" : label === "Float" ? "float" : "split";
      check(`pilih ${label}: mode ${wantMode}`, mode === wantMode, String(mode));
      await openMenu();
      check(`${label}: tercentang di menu`, (await checked()).includes(expect), JSON.stringify(await checked()));
      await shot(`${theme}-${label.toLowerCase()}`);
      await key("Escape", { code: "Escape", vk: 27 });
      await sleep(250);
    }
  }
} catch (error) {
  check("uji berjalan sampai selesai", false, String(error?.stack ?? error));
} finally {
  page?.close?.();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
