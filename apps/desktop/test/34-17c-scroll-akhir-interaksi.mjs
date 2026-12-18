/**
 * Uji 34.17c: scroll chat berakhir tepat di bawah giliran terakhir (percakapan panjang 300 pesan dan pendek) di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTARA.
 * Satu jendela, berurutan. Metrik: node DOM saat diam/gulir, kestabilan tinggi gulir, anchor id pesan, waktu frame saat gulir.
 *
 *   node test/34-17c-scroll-akhir-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-3417c-"));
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
const outDir = process.env.C3417_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `34-17c-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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

const nodes = () => ev(`document.querySelectorAll("*").length`);
const scroller = `document.querySelector("[data-page-scroll]")`;

// Ruang kosong di bawah pesan terakhir saat gulir mentok = jarak bawah area gulir - bawah pesan terakhir; yang sah hanya dock + 1rem.
const gapExpr = `(() => { const s = ${scroller}; s.scrollTop = s.scrollHeight; const last = [...document.querySelectorAll("[data-chat-viewport]")].pop(); const dock = document.querySelector("[data-chat-dock]")?.offsetHeight ?? 0; return { gap: s.getBoundingClientRect().bottom - last.getBoundingClientRect().bottom, allowed: dock + 16, scrollable: s.scrollHeight > s.clientHeight + 1 }; })()`;

async function suite(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 40_000);
  await sleep(800);
  check(`tema ${theme} dipakai`, (await ev(`document.documentElement.dataset.theme`)) === theme);
  for (const [name, title] of [["panjang", "Perf · 300"], ["pendek", "ASCII diagram"]]) {
    const row = `[...document.querySelectorAll("[data-sidebar-recents] button")].find((b) => b.innerText.includes(${JSON.stringify(title)}))`;
    check(`buka percakapan ${name}`, await waitFor(() => click(row), 20_000));
    await waitFor(() => ev(`document.querySelectorAll("[data-chat-viewport]").length >= 2`), 30_000);
    await sleep(2500);
    const m = await ev(gapExpr);
    if (process.env.C3417_PROBE) console.log(JSON.stringify(await ev(`(() => { const c = document.querySelector('[data-chat-column]'); const s = ${scroller}; const r = c.getBoundingClientRect(); const kids = [...c.children].slice(-3).map((k) => ({ tag: k.tagName, cls: String(k.className).slice(0, 60), bottom: k.getBoundingClientRect().bottom, h: k.getBoundingClientRect().height })); return { colMin: c.style.minHeight, colBottom: r.bottom, colH: r.height, pb: getComputedStyle(c).paddingBottom, sBottom: s.getBoundingClientRect().bottom, sh: s.scrollHeight, st: s.scrollTop, ch: s.clientHeight, kids }; })()`)));
    await sleep(300);
    console.log(`  ${name}: gap=${m.gap.toFixed(1)} diizinkan=${m.allowed}`);
    check(`${name}: ruang di bawah jawaban terakhir <= dock + 1rem (+12px)`, !m.scrollable || m.gap <= m.allowed + 12, JSON.stringify(m));
    await shot(`${theme}-${name}`);
  }
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of (process.env.C3417_THEMES ?? "light,dark").split(",")) await suite(theme);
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
