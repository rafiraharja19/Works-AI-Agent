/**
 * Skrip uji audit kelompok B (14b.10b blok konten, 14b.10c side chat) di Electron nyata lewat CDP.
 * Meniru side-chat-interaksi.mjs: WORKS_DATA_DIR sementara + seed_ui_audit.py, WORKS_DEBUG_PORT acak, setFocusEmulationEnabled.
 * Jalankan dari akar repo: node docs/status/uji-14b/audit-b/audit-b-uji.mjs
 * Keluaran: screenshot ke docs/status/uji-14b/14b-10b dan 14b-10c, metrik ke x.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "../../../../apps/desktop/test/cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..", "..");
const desktopDir = join(repoRoot, "apps", "desktop");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-audit-b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const out10b = join(here, "..", "14b-10b");
const out10c = join(here, "..", "14b-10c");
mkdirSync(out10b, { recursive: true });
mkdirSync(out10c, { recursive: true });
const hasil = { data: dataDir, konsol: [], blok: {}, sidechat: {} };
let page;
const ev = (e) => page.evaluate(e);
const shot = async (dir, name) => writeFileSync(join(dir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(150); }
  return null;
}
async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(expr) {
  const r = await ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!r) return false;
  await mouse("mouseMoved", r.x, r.y, 0); await mouse("mousePressed", r.x, r.y); await mouse("mouseReleased", r.x, r.y, 0);
  return true;
}
async function openConv(title) {
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === ${JSON.stringify(title)})?.id; })()`);
  if (!id) return false;
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
  await sleep(1500);
  return true;
}
async function setViewport(w, h = 800) {
  await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await sleep(400);
}
async function setTheme(theme) {
  for (let i = 0; i < 6; i++) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await sleep(500);
    const actual = await ev(`document.documentElement.dataset.theme`);
    (hasil.temaLog ??= []).push({ want: theme, got: actual, ls: await ev(`localStorage.getItem("works.theme")`), i });
    if (actual === theme) return true;
  }
  hasil.temaGagal = (hasil.temaGagal ?? 0) + 1;
  return false;
}


try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable"); await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`window.works.desktop.setTheme("light")`);
  const r = {};
  const KEY = "works.sideChat.layout";
  for (const theme of ["light", "dark"]) {
    await setTheme(theme);
    await openConv("Side chat · 3 tab");
    await ev(`localStorage.removeItem(${JSON.stringify(KEY)})`);
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers: 2, key: ";", code: "Semicolon", windowsVirtualKeyCode: 186 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: ";", code: "Semicolon", windowsVirtualKeyCode: 186 });
    await waitFor(() => ev(`!!document.querySelector("[data-side-chat-wrapper]")`), 4000);
    await sleep(600);
    await click(`document.querySelector('[aria-label="Side Chat layout"]')`);
    await sleep(500);
    r[theme + "_menu"] = await ev(`[...document.querySelectorAll("[role=menu] [role^=menuitem], [role=menu] [role=separator]")].map((e) => (e.getAttribute("role") === "separator" ? "---" : e.textContent.trim() + (e.getAttribute("aria-checked") === "true" ? " (aktif)" : "")))`);
    await shot(out10c, `menu-${theme}`);
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(300);
  }
  // Fill: main inert?
  await ev(`(localStorage.setItem(${JSON.stringify(KEY)}, JSON.stringify({ position: "right", fill: true, width: 380, height: 320, float: { x: 48, y: 64, width: 420, height: 480 } })), window.dispatchEvent(new StorageEvent("storage", { key: ${JSON.stringify(KEY)}, newValue: localStorage.getItem(${JSON.stringify(KEY)}) })))`);
  await sleep(500);
  r.fillInert = await ev(`({ inertEl: !!document.querySelector("[inert]"), mainComposerReachable: (() => { const t = document.querySelectorAll("[data-composer-input]"); return t.length; })() })`);
  // Float: ubah ukuran semua sisi/sudut dan batas area
  await ev(`(localStorage.setItem(${JSON.stringify(KEY)}, JSON.stringify({ position: "float", fill: false, width: 380, height: 320, float: { x: 300, y: 150, width: 420, height: 400 } })), window.dispatchEvent(new StorageEvent("storage", { key: ${JSON.stringify(KEY)}, newValue: localStorage.getItem(${JSON.stringify(KEY)}) })))`);
  await sleep(600);
  const box = () => ev(`(() => { const r = document.querySelector("[data-side-chat-wrapper]").getBoundingClientRect(); return [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)]; })()`);
  r.floatStart = await box();
  r.handles = await ev(`[...document.querySelectorAll("[data-resize-handle]")].map((e) => e.getAttribute("data-resize-handle"))`);
  async function dragEl(sel, dx, dy) {
    const p = await ev(`(() => { const r = document.querySelector(${JSON.stringify(sel)}).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
    await mouse("mouseMoved", p.x, p.y, 0); await mouse("mousePressed", p.x, p.y);
    for (let i = 1; i <= 6; i++) await mouse("mouseMoved", p.x + (dx * i) / 6, p.y + (dy * i) / 6);
    await mouse("mouseReleased", p.x + dx, p.y + dy, 0);
    await sleep(250);
  }
  for (const [edge, dx, dy] of [["e", 60, 0], ["s", 0, 40], ["w", -50, 0], ["n", 0, -30], ["nw", -20, -20], ["ne", 20, -20], ["sw", -20, 20], ["se", 20, 20]]) {
    await dragEl(`[data-resize-handle="${edge}"]`, dx, dy);
    (r.floatResize ??= {})[edge] = await box();
  }
  await dragEl('[aria-label^="Move Side Chat window"]', 2000, 2000);
  r.floatDiPojok = await box();
  r.viewport = [1280, 800];
  await dragEl('[data-resize-handle="se"]', 3000, 3000);
  r.floatMaks = await box();
  // 4 posisi: ukuran seret di batas
  hasil.r = r;
} catch (e) { hasil.galat = e.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "); }
finally { writeFileSync(join(here, "audit-b-hasil-4.json"), JSON.stringify(hasil, null, 1)); electron.kill(); }
console.log(JSON.stringify(hasil.r ?? hasil.galat).slice(0, 3000));
process.exit(0);
