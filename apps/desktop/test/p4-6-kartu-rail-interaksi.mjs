/**
 * Uji interaksi 4.6 (kartu rail) di Electron nyata lewat CDP, terang dan gelap: ikon depan, chevron paling akhir dan berputar,
 * body animasi buka/tutup, hover header. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p4-6-token-interaksi.mjs   (butuh `npm run build` di apps/ui; P46_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p46-"));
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
const outDir = process.env.P46_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p4-6-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations[0]?.id; })()`);
  check("percakapan seed ditemukan", Boolean(id));
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
  check("rail terbuka", Boolean(await waitFor(() => ev(`!!document.querySelector("[data-session-rail]")`), 5000)));
  await sleep(500);
  await shot(`${theme}-1-rail`);
  const info = await ev(`(() => [...document.querySelectorAll("[data-session-rail] section[aria-label]")].map((s) => { const h = s.querySelector("button"); const k = [...h.children]; return { title: s.getAttribute("aria-label"), h: Math.round(h.getBoundingClientRect().height), firstSvg: k[0]?.tagName === "svg", lastSvg: k.at(-1)?.tagName === "svg", icon: k[0]?.tagName === "svg" ? Math.round(k[0].getBoundingClientRect().width) : null }; }))()`);
  console.log("  kartu:", JSON.stringify(info));
  check("ada kartu di rail", info.length > 0);
  check("header 38px dan chevron paling akhir", info.every((c) => c.h === 38 && c.lastSvg), JSON.stringify(info.map((c) => [c.title, c.h])));
  const iconless = info.filter((c) => !c.firstSvg).map((c) => c.title);
  console.log("  kartu tanpa ikon depan:", JSON.stringify(iconless));
  // Buka/tutup kartu pertama: tinggi body beranimasi
  const sel = `document.querySelector("[data-session-rail] section[aria-label] button")`;
  const bodyH = () => ev(`document.querySelector("[data-session-rail] section[aria-label]").children[1].getBoundingClientRect().height`); // 11.1i: tombol dibungkus div.relative; badan = anak kedua section
  const before = await bodyH();
  await click(sel);
  await sleep(80);
  const mid = await bodyH();
  await sleep(500);
  const after = await bodyH();
  console.log(`  tinggi body: ${before} -> ${mid} (tengah animasi) -> ${after}`);
  check("buka/tutup mengubah tinggi body", before !== after);
  check("tinggi body beranimasi (nilai tengah ada)", mid !== before && mid !== after, `${before}/${mid}/${after}`);
  check("chevron berputar 90° saat terbuka", await ev(`(() => { const s = document.querySelector("[data-session-rail] section[aria-label]"); const open = s.dataset.state === "open"; const cs = getComputedStyle(s.querySelector("button").lastElementChild); const m = new DOMMatrix(cs.transform); const deg = cs.rotate && cs.rotate !== "none" ? parseFloat(cs.rotate) : Math.atan2(m.b, m.a) * 180 / Math.PI; /* Tailwind 4: rotate-90 = properti rotate, bukan transform */ return open === (Math.abs(Math.round(deg)) === 90); })()`));
  await click(sel);
  await sleep(500);
  await shot(`${theme}-2-rail-toggle`);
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
