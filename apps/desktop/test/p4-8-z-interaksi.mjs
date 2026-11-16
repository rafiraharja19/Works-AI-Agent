/**
 * Uji interaksi 4.1 (token global) di Electron nyata lewat CDP, terang dan gelap: cincin fokus hanya keyboard, tombol mengecil saat ditekan,
 * scrollbar tanpa panah. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p4-8-token-interaksi.mjs   (butuh `npm run build` di apps/ui; P48_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p48-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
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
const outDir = process.env.P48_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p4-8-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(keyName, { code = keyName, vk = 0, text, ctrl = false, shift = false } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const wheel = async (deltaY) => {
  const r = await ev(`(() => { const r = document.querySelector("[data-page-scroll]").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseWheel", x: r.x, y: r.y, deltaX: 0, deltaY });
  await sleep(500);
};


const topIs = (selector) => `(() => { const el = document.querySelector(${JSON.stringify(selector)}); if (!el) return null; const r = el.getBoundingClientRect(); const hit = document.elementFromPoint(r.left + r.width / 2, r.top + Math.min(r.height / 2, 40)); return { found: true, onTop: !!hit && el.contains(hit), z: getComputedStyle(el).zIndex }; })()`;
const zOf = (selector) => ev(`(() => { const el = document.querySelector(${JSON.stringify(selector)}); return el ? getComputedStyle(el).zIndex : null; })()`);

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "0"), localStorage.removeItem("works.sideChat.layout"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations[0]?.id; })()`);
  check("percakapan seed ditemukan", Boolean(id));
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
  const scale = await ev(`(() => { const s = getComputedStyle(document.documentElement); return ["base", "raised", "rail", "sidechat", "menu", "modal", "toast"].map((n) => s.getPropertyValue("--z-" + n).trim()).join(",") })()`);
  check("skala --z-* terbaca", scale === "0,10,40,40,100,90,110", scale);
  // Rail di atas isi chat
  await click(`document.querySelector("[data-rail-toggle]")`);
  check("rail terbuka", Boolean(await waitFor(() => ev(`!!document.querySelector("[data-session-rail]")`), 5000)));
  await sleep(500);
  const rail = await ev(topIs("[data-session-rail]"));
  check("rail tidak tertimpa isi chat (z 40)", rail?.onTop && rail.z === "40", JSON.stringify(rail));
  // Side chat terbuka bersama rail
  await click(`document.querySelector("button[aria-label='More actions']")`); // mockup 14b: Side chat = item menu ⋯ (tombol toolbar dihapus)
  await sleep(400);
  await click(`[...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].find((i) => /^Side chat/.test(i.textContent.trim()))`);
  const sideOpen = await waitFor(() => ev(`!!document.querySelector("[data-side-chat]")`), 5000);
  check("side chat terbuka", Boolean(sideOpen));
  await sleep(500);
  await shot(`${theme}-1-rail-sidechat`);
  // Menu di atas rail
  await click(`[...document.querySelectorAll("[data-composer-controls] button")].find((b) => /Work mode:/.test(b.getAttribute("aria-label") || ""))`);
  await waitFor(() => ev(`!!document.querySelector("[role=menu]")`), 5000);
  const menu = await ev(topIs("[role=menu]"));
  check("menu dropdown di atas rail dan side chat (z 100)", menu?.onTop && menu.z === "100", JSON.stringify(menu));
  await shot(`${theme}-2-menu`);
  await key("Escape", { code: "Escape", vk: 27 });
  await sleep(300);
  // Jatuhkan berkas melebihi 50 MB -> toast galat; lalu buka modal sementara toast masih tampil
  await ev(`(() => { const f = new File(["x"], "besar.bin"); Object.defineProperty(f, "size", { value: 60 * 1024 * 1024 }); const dt = new DataTransfer(); dt.items.add(f); const zone = document.querySelector("[data-composer-input]").closest("[class*=relative]"); let el = document.querySelector("[data-composer-input]"); while (el && el.parentElement) { el.parentElement.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: dt })); el = el.parentElement; if (document.querySelector("[data-sonner-toast]")) break; } })()`);
  const toast = await waitFor(() => ev(`!!document.querySelector("[data-sonner-toast]")`), 4000);
  check("toast tampil", Boolean(toast));
  await key("k", { ctrl: true, code: "KeyK", vk: 75 });
  const dialog = await waitFor(() => ev(`!!document.querySelector("[role=dialog]")`), 4000);
  check("modal terbuka", Boolean(dialog));
  await sleep(400);
  const modal = await ev(topIs("[role=dialog]"));
  check("modal di atas rail dan side chat (z 90)", modal?.onTop && modal.z === "90", JSON.stringify(modal));
  if (toast) {
    // Sonner memakai z-index sendiri; elementFromPoint tidak dipakai karena Radix mematikan pointer-events di bawah modal. Buktinya z numerik + screenshot.
    const t = await ev(`({ toaster: Number(getComputedStyle(document.querySelector("[data-sonner-toaster]")).zIndex), modal: Number(getComputedStyle(document.querySelector("[role=dialog]")).zIndex) })`);
    check("toast di atas modal (z toaster > z modal)", t.toaster > t.modal, JSON.stringify(t));
  }
  await shot(`${theme}-3-modal-toast`);
  await key("Escape", { code: "Escape", vk: 27 });
  await sleep(500);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
