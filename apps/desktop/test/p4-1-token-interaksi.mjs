/**
 * Uji interaksi 4.1 (token global) di Electron nyata lewat CDP, terang dan gelap: cincin fokus hanya keyboard, tombol mengecil saat ditekan,
 * scrollbar tanpa panah. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p4-1-token-interaksi.mjs   (butuh `npm run build` di apps/ui; P41_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p41-"));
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
const outDir = process.env.P41_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p4-1-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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

const FOCUS = `(() => { const e = document.activeElement; const c = getComputedStyle(e); return { tag: e.tagName.toLowerCase(), label: (e.getAttribute("aria-label") || e.textContent || e.placeholder || "").trim().slice(0, 30), fv: e.matches(":focus-visible"), w: c.outlineWidth, st: c.outlineStyle, off: c.outlineOffset, col: c.outlineColor }; })()`;

// Chromium membulatkan lebar garis ke piksel perangkat (2px CSS di layar 125% = 1.6px terhitung).
const near = (value, css) => Math.abs(parseFloat(value) - css) <= 0.5;
const rgbNear = (rgbText, hex) => { const m = rgbText.match(/[\d.]+/g).slice(0, 3).map(Number); const h = hex.replace("#", ""); const t = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)); return m.every((v, i) => Math.abs(v - t[i]) <= 12); };

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/settings?section=models"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && document.querySelector("button")`));
  await sleep(1200);
  await sleep(500);
  const accent = await ev(`getComputedStyle(document.documentElement).getPropertyValue("--accent").trim()`);
  // Klik mouse: tidak ada cincin
  await click(`[...document.querySelectorAll("button")].find((b) => b.getAttribute("aria-label") === "Collapse sidebar")`);
  await sleep(200);
  const clicked = await ev(FOCUS);
  // Fokus setelah klik bisa dialihkan ke komposer (div contenteditable: :focus-visible selalu true, tetapi tanpa outline — works-design.md Lampiran A A6); yang diuji: tidak ada outline tergambar.
  check(`${theme}: klik mouse pada tombol tidak menampilkan cincin`, clicked.st === "none" && (clicked.tag !== "button" || !clicked.fv), JSON.stringify(clicked));
  // Tab: cincin 2px offset 2 pada tombol dan input
  const seen = new Map();
  for (let i = 0; i < 60; i++) {
    await key("Tab", { code: "Tab", vk: 9 });
    await sleep(900);
    const f = await ev(FOCUS);
    const kind = f.tag === "button" || f.tag === "input" || f.tag === "textarea" ? f.tag : null;
    if (kind && f.fv && !seen.has(kind)) seen.set(kind, f);
    if (seen.has("button")) break;
  }
  await key("Escape", { code: "Escape", vk: 27 });
  await key("k", { ctrl: true, code: "KeyK", vk: 75 });
  await sleep(900);
  const sf = await ev(FOCUS);
  if (sf.tag === "input" || sf.tag === "textarea") seen.set("input", sf);
  await sleep(300);
  seen.set("input", await ev(FOCUS));
  for (const kind of ["button", "input"]) {
    const f = seen.get(kind);
    check(`${theme}: Tab menampilkan cincin 2px offset 2 --accent di ${kind}`, !!f && near(f.w, 2) && f.st === "solid" && near(f.off, 2) && rgbNear(f.col, accent), JSON.stringify(f));
    if (f && kind === "button") await shot(`${theme}-tab-${kind}`);
  }
  check(`${theme}: --accent terbaca`, !!accent, accent);
  await shot(`${theme}-tab-input`);
  await key("Escape", { code: "Escape", vk: 27 });
  await sleep(1000);
  await ev(`location.hash = "#/settings?section=models"`); // 8.1: Settings = modal; Esc menutupnya, buka lagi untuk uji tekan
  await sleep(1500);
  // Tekan: skala .98
  const rect = await ev(`(() => { const b = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Add provider"); b.setAttribute("data-p41", ""); const r = b.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
  await sleep(400);
  const pressed = await ev(`getComputedStyle(document.querySelector("[data-p41]")).transform`);
  await shot(`${theme}-tekan`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", buttons: 0, clickCount: 1 });
  await sleep(400);
  const released = await ev(`getComputedStyle(document.querySelector("[data-p41]")).transform`);
  check(`${theme}: tombol mengecil saat ditekan (matrix .98) dan kembali`, pressed.startsWith("matrix(0.98") && released === "none", `${pressed} -> ${released}`);
  // Scrollbar: tanpa panah, lebar 8, hover thumb --muted
  await ev(`(() => { const d = document.createElement("div"); d.id = "p41-scroll"; d.style.cssText = "position:fixed;right:40px;top:80px;width:240px;height:200px;overflow:auto;background:var(--bg);border:1px solid var(--border)"; d.innerHTML = "<div style='height:900px;padding:8px'>isi gulir</div>"; document.body.appendChild(d); })()`);
  const sb = await ev(`(() => { const d = document.getElementById("p41-scroll"); const g = (p) => getComputedStyle(d, p); return { w: g("::-webkit-scrollbar").width, btn: g("::-webkit-scrollbar-button").display, track: g("::-webkit-scrollbar-track").backgroundColor, thumb: g("::-webkit-scrollbar-thumb").borderRadius, tb: g("::-webkit-scrollbar-thumb").borderTopWidth, sw: getComputedStyle(d).scrollbarWidth, client: d.offsetWidth - d.clientWidth }; })()`);
  check(`${theme}: scrollbar 8px, tanpa tombol panah, thumb radius 8 border 2, scrollbar-width auto`, near(sb.w, 8) && sb.btn === "none" && near(sb.thumb, 8) && near(sb.tb, 2) && sb.sw === "auto" && sb.client >= 8 && sb.client <= 11, JSON.stringify(sb));
  await shot(`${theme}-scrollbar`);
  await ev(`document.getElementById("p41-scroll").remove()`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) {
    await page.send("Emulation.clearDeviceMetricsOverride");
    await suite(theme);
  }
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
