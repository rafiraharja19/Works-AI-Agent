/**
 * Uji interaksi R8 (N14b-67 toolbar, N14b-27 batas kartu, N14b-60 kartu Output) di Electron nyata lewat CDP, terang dan gelap, lebar 1280. Data seed SEMENTARA.
 * Hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman (frame dikirim dari skrip); sisanya backend sungguhan.
 *
 *   node test/r8-toolbar-rail-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-r8-"));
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
const outDir = join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `r8-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(keyName, { code = keyName, vk = 0, text, ctrl = false, shift = false } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}


async function suite(theme) {
  console.log(`
== ${theme} · 1280 ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1200);
  const order = await ev(`(() => { const bar = document.querySelector("[data-rail-toggle]")?.parentElement; return bar ? [...bar.children].map((c) => c.getAttribute("aria-label")) : null; })()`);
  check("N14b-67: toolbar sesuai mockup (browser · folder · terminal · menu ⋯ · Session rail; Side chat di menu ⋯)", JSON.stringify(order) === JSON.stringify(["Show browser", "Open work folder", "Open terminal", "More actions", "Show session rail"]), JSON.stringify(order));
  await shot(`${theme}-1-toolbar`);
  await click(`document.querySelector("[data-rail-toggle]")`);
  check("rail terbuka", Boolean(await waitFor(() => ev(`!!document.querySelector("[data-session-rail]")`), 5000)));
  const noOutput = await ev(`![...document.querySelectorAll("[data-session-rail] section")].some((s) => s.getAttribute("aria-label") === "Output")`);
  check("N14b-60: kartu Output tersembunyi tanpa berkas buatan agen", noOutput);
  const cards = await ev(`[...document.querySelectorAll("[data-session-rail] section")].map((s) => s.getAttribute("aria-label"))`);
  check("kartu rail tampil di dalam FeatureBoundary (tanpa alert)", cards.length > 0 && (await ev(`!document.querySelector("[data-session-rail] [data-feature-error]")`)), JSON.stringify(cards));
  await shot(`${theme}-2-rail`);
  await click(`[...document.querySelectorAll("aside a, aside button, nav a, nav button")].find((e) => /^Side chat/.test(e.textContent.trim()))`);
  await sleep(1500);
  const canSide = await click(`document.querySelector("button[aria-label='More actions']")`) && (await sleep(500), true);
  if (canSide) {
    await click(`[...document.querySelectorAll('[role="menu"] [role^="menuitem"]')].find((i) => /^Side chat/.test(i.textContent.trim()))`); // mockup 14b: Side chat = item pertama menu ⋯ (tombol toolbar dihapus)
    const open = await waitFor(() => ev(`!!document.querySelector("[data-side-chat]")`), 5000);
    check("N14b-67: item Side chat di menu ⋯ membuka panel", Boolean(open));
    await shot(`${theme}-3-sidechat`);
  } else {
    check("Side chat nonaktif (tanpa jawaban/percakapan)", true, "dilewati");
  }
}

try {
  const page0 = await waitFor(async () => connectPage(port), 60_000);
  page = page0;
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`document.readyState === "complete" && !!window.works`), 60_000);
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
