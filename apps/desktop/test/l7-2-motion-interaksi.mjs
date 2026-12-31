/**
 * Uji interaksi L7.2 (sapuan motion: token durasi/kurva, reduced motion) di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTARA.
 * Probe elemen memakai kelas yang sama dengan UI; yang diperiksa adalah gaya terhitung (computed) di build produksi.
 *
 *   node test/l7-2-motion-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-l72-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.L72_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `l7-2-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function key(keyName, { ctrl = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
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
const editorBox = `document.querySelector("[data-composer-input]")`;

const probe = `(() => {
  document.querySelector("#__probe")?.remove();
  const box = document.createElement("div");
  box.id = "__probe";
  box.innerHTML = '<button class="transition-colors" id="p-colors">a</button><span class="transition-opacity" id="p-opacity">b</span><span class="animate-pulse" id="p-pulse">c</span><span class="animate-spin" id="p-spin">d</span><span class="msg-highlight" id="p-hl">e</span><span class="status-icon status-icon--question"><span class="status-icon__glyph" id="p-lamp"><svg></svg></span></span>';
  document.body.appendChild(box);
  const g = (id, prop) => getComputedStyle(document.getElementById(id))[prop];
  return {
    colorsDur: g("p-colors", "transitionDuration"), colorsEase: g("p-colors", "transitionTimingFunction"), opacityDur: g("p-opacity", "transitionDuration"),
    pulseDur: g("p-pulse", "animationDuration"), pulseIter: g("p-pulse", "animationIterationCount"), pulseEase: g("p-pulse", "animationTimingFunction"),
    spinDur: g("p-spin", "animationDuration"), spinIter: g("p-spin", "animationIterationCount"),
    hlDur: g("p-hl", "animationDuration"), hlEase: g("p-hl", "animationTimingFunction"),
    lampDur: g("p-lamp", "animationDuration"), lampIter: g("p-lamp", "animationIterationCount"),
  };
})()`;

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  for (const mode of ["full", "reduced"]) {
    await ev(`document.documentElement.setAttribute("data-motion", ${JSON.stringify(mode)})`);
    await ev(`location.hash = "#/chat"`);
    await sleep(300);
    const p = await ev(probe);
    if (mode === "full") {
      check("transition bawaan (tanpa durasi eksplisit) = token: 150 ms + kurva standar", p.colorsDur === "0.15s" && p.opacityDur === "0.15s" && /cubic-bezier\(0\.2, 0, 0, 1\)/.test(p.colorsEase), JSON.stringify([p.colorsDur, p.colorsEase]));
      check("animate-pulse = skeleton 1,2 dtk ease-in-out tak berhingga", p.pulseDur === "1.2s" && p.pulseIter === "infinite" && /ease-in-out|cubic-bezier\(0\.4, 0, 0\.6, 1\)/.test(p.pulseEase) && p.pulseEase !== "cubic-bezier(0.4, 0, 0.6, 1)", JSON.stringify([p.pulseDur, p.pulseEase]));
      check("spinner 1 dtk tak berhingga; ikon status 2,4 dtk; sorot pesan 1,5 dtk kurva standar", p.spinDur === "1s" && p.spinIter === "infinite" && p.lampDur === "2.4s" && p.hlDur === "1.5s" && /cubic-bezier\(0\.2, 0, 0, 1\)/.test(p.hlEase), JSON.stringify([p.spinDur, p.lampDur, p.hlDur, p.hlEase]));
      await shot(`${theme}-1-full`);
    } else {
      check("reduced motion: durasi 0,01 ms dan loop berhenti (iterasi 1) untuk spin, pulse, ikon status", p.spinDur === "1e-05s" && p.spinIter === "1" && p.pulseIter === "1" && p.lampIter === "1" && p.colorsDur === "1e-05s", JSON.stringify([p.spinDur, p.spinIter, p.pulseIter, p.lampIter, p.colorsDur]));
      await shot(`${theme}-2-reduced`);
    }
  }
  await ev(`(document.documentElement.removeAttribute("data-motion"), document.querySelector("#__probe")?.remove())`);
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 40_000);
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
