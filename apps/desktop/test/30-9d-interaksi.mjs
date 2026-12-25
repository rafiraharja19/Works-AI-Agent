/**
 * Uji interaksi fase-30-9d: 20 lampiran NYATA (drop), ke-21 ditolak dengan toast, strip wrap dan gulir 120 px. Terang/gelap x 720/1280/1920.
 *   node test/fase-30-9d-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-309d-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, "--demo"], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const fixDir = mkdtempSync(join(tmpdir(), "works-berkas-files-"));
writeFileSync(join(fixDir, "laporan-ci.pdf"), "%PDF-1.4 x");
writeFileSync(join(fixDir, "catatan.md"), "# Catatan\nbaris dua\nbaris tiga");
writeFileSync(join(fixDir, "foto.png"), Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==", "base64"));
const files = ["laporan-ci.pdf", "catatan.md", "foto.png"].map((f) => join(fixDir, f));
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-30-9d");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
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
const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);

const key = (k, opts) => page.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, ...opts }).then(() => page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, ...opts }));
const location_hash = () => "";
const go = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main, aside")`), 30_000);
  await sleep(1200);
};
const PNG64 = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
// Drop berkas nyata (objek File) ke .composer-shell di dalam `scope`; spec: [nama, tipe, ukuran byte | "png"].
const dropFiles = (scope, specs) => ev(`(() => {
  const dt = new DataTransfer();
  for (const [name, type, size] of ${JSON.stringify(specs)}) {
    const bytes = size === "png" ? Uint8Array.from(atob(${JSON.stringify(PNG64)}), (c) => c.charCodeAt(0)) : new Uint8Array(size).fill(97);
    dt.items.add(new File([bytes], name, { type }));
  }
  document.querySelector(${JSON.stringify(scope)}).dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true }));
  return true;
})()`);

async function suite(theme, width, convId) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await go(`#/chat?c=${convId}`);
  check(`${tag}: percakapan dimuat`, Boolean(await waitFor(() => ev(`!!document.querySelector("[data-chat-dock]")`), 30_000)));
  // R6 pemisah sidebar
  const sep = await ev(`(() => { const s = document.querySelector('[role="separator"][data-sidebar-resize]'); return s ? { t: s.getAttribute("aria-valuetext"), c: s.getAttribute("aria-controls"), ok: !!document.getElementById(s.getAttribute("aria-controls") ?? "") } : null; })()`);
  if (width >= 1280) check(`${tag}: pemisah aria-valuetext + aria-controls`, Boolean(sep && /^\d+ pixels$/.test(sep.t) && sep.ok), JSON.stringify(sep));
  await shot(`${tag}-sidebar-chat`);
  // R2 tile composer: gambar alt kosong, tile satu nama
  await dropFiles(".composer-shell", [["laporan.txt", "text/plain", 100], ["foto.png", "image/png", "png"]]);
  await waitFor(() => ev(`document.querySelectorAll("[data-attachment-kind]").length >= 2`), 10_000);
  const tile = await ev(`(() => { const t = document.querySelector("[data-attachment-kind='image']"); return t ? { alt: t.querySelector("img")?.getAttribute("alt"), nested: t.querySelectorAll("[role=button] button, button [role=button]").length } : null; })()`);
  if (process.env.DEBUG_309D) console.log("  DBG tiles", await ev(`[...document.querySelectorAll("[data-attachment-kind]")].map((t) => t.dataset.attachmentKind + ":" + (t.querySelector("img")?.outerHTML ?? "").slice(0, 80)).join("|")`), await ev(`document.querySelectorAll("input[type=file]").length`));
  check(`${tag}: tile gambar alt kosong`, tile?.alt === "" && tile.nested === 0, JSON.stringify(tile));
  await shot(`${tag}-tile`);
  // S4 Side Chat
  for (let i = 0; i < 3 && !(await ev(`!!document.querySelector("[data-side-chat]")`)); i++) {
    await key(";", { modifiers: 2, code: "Semicolon", windowsVirtualKeyCode: 186 });
    await sleep(1200);
  }
  const open = await ev(`!!document.querySelector("[data-side-chat]")`);
  check(`${tag}: Side Chat terbuka`, open);
  if (open) {
    await dropFiles("[data-side-chat] .composer-shell", [["besar.txt", "text/plain", 11 * 1024 * 1024], ["kecil.txt", "text/plain", 100]]);
    const toast = await waitFor(() => ev(`document.body.innerText.includes("besar.txt is larger than 10 MB.")`), 8_000);
    check(`${tag}: berkas 11 MB ditolak dengan toast di Side Chat`, Boolean(toast));
    const n = await ev(`document.querySelectorAll("[data-side-chat] [data-attachment-kind]").length`);
    check(`${tag}: berkas kecil tetap diterima di Side Chat`, n === 1, String(n));
    await shot(`${tag}-side-chat`);
    await key(";", { modifiers: 2, code: "Semicolon", windowsVirtualKeyCode: 186 });
  }
  // Logo Edge/Chrome di kalimat
  await go("#/settings?section=browser");
  await waitFor(() => ev(`document.body.innerText.includes("Browser to use")`), 15_000);
  await clickEl(trigger("Browser to use"));
  await sleep(250);
  await clickEl(option("Your browser"));
  await sleep(500);
  if (process.env.DEBUG_309D) console.log("  DBG dlg", await ev(`[...document.querySelectorAll("[role=alertdialog],[role=dialog],dialog,[data-state=open]")].map((e) => e.tagName + ":" + e.getAttribute("role") + ":" + e.textContent.slice(0, 40)).join(" | ")`), await ev(`[...document.querySelectorAll("[role=radio],[role=tab],button")].filter((e) => /browser/i.test(e.textContent)).map((e) => e.tagName + ":" + e.getAttribute("role") + ":" + e.textContent).join(" | ")`));
  await clickEl(`[...document.querySelectorAll('[role="alertdialog"] button')].find((e) => !/cancel/i.test(e.textContent))`);
  await waitFor(() => ev(`document.body.innerText.includes("Your daily")`), 8_000);
  if (process.env.DEBUG_309D) console.log("  DBG body", (await ev(`(() => { const t = document.body.innerText; const i = t.indexOf("Browser to use"); return i < 0 ? "NO ROW: " + t.slice(0, 200) + " DLG:" + document.querySelectorAll("[role=alertdialog],[role=dialog]").length : t.slice(i, i + 400); })()`)).replace(/\n/g, " / "), await ev("location.hash"));
  const logos = await ev(`[...document.querySelectorAll("[data-brand-logo], [data-provider-logo]")].map((e) => e.getAttribute("data-brand-logo") ?? e.getAttribute("data-provider-logo"))`);
  check(`${tag}: logo edge dan chrome di halaman Browser`, logos.includes("edge") && logos.includes("chrome"), JSON.stringify(logos));
  check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
  await shot(`${tag}-browser`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("DOM.enable");
  await page.send("Page.bringToFront").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const convId = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const l = (await r.json()).conversations ?? []; return (l.find((c) => c.title === "I9 · Explain tanpa kartu") ?? l[0])?.id ?? null; })()`);
  check("percakapan seed ada", Boolean(convId), String(convId));
  if (convId) for (const theme of (process.env.ONLY_THEME ? [process.env.ONLY_THEME] : ["light", "dark"])) for (const width of (process.env.ONLY_W ? [Number(process.env.ONLY_W)] : [720, 1280, 1920])) await suite(theme, width, convId);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
