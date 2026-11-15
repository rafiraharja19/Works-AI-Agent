/**
 * Uji kinerja/interaksi L7.3 (virtualisasi thread 300 pesan, build produksi) di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTARA.
 * Satu jendela, berurutan. Metrik: node DOM saat diam/gulir, kestabilan tinggi gulir, anchor id pesan, waktu frame saat gulir.
 *
 *   node test/l7-3-virtualisasi-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l73-"));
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
const outDir = process.env.L73_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `l7-3-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 40_000);
  await sleep(800);
  const row = `[...document.querySelectorAll("[data-sidebar-recents] button")].find((b) => b.innerText.includes("Perf · 300"))`;
  check("buka percakapan Perf · 300 pesan", await waitFor(() => click(row), 20_000));
  await waitFor(() => ev(`document.querySelectorAll("[data-chat-viewport]").length >= 300`), 30_000);
  await sleep(2500);
  const total = await ev(`document.querySelectorAll("[data-chat-viewport]").length`);
  const idle = await nodes();
  console.log(`  metrik: pembungkus=${total}, node DOM diam=${idle}, terlepas=${await ev(`document.querySelectorAll("[data-virtualized]").length`)}`);
  check("long-300 diam di bawah: < 5.000 node DOM", idle < 5000, String(idle));
  await shot(`${theme}-1-bawah`);
  const h0 = await ev(`${scroller}.scrollHeight`);

  // Gulir ke atas bertahap sambil mengukur node dan waktu frame.
  await ev(`(() => { window.__frames = []; let last = performance.now(); const tick = (t) => { window.__frames.push(t - last); last = t; window.__raf = requestAnimationFrame(tick); }; window.__raf = requestAnimationFrame(tick); })()`);
  let maxNodes = idle;
  const steps = 40;
  for (let i = 1; i <= steps; i++) {
    await ev(`${scroller}.scrollTop = Math.max(0, ${scroller}.scrollHeight * (1 - ${i} / ${steps}) - ${scroller}.clientHeight * (${i} / ${steps}))`);
    await sleep(120);
    maxNodes = Math.max(maxNodes, await nodes());
  }
  const frames = await ev(`(cancelAnimationFrame(window.__raf), window.__frames.slice(5))`);
  const sorted = [...frames].sort((a, b) => a - b);
  const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
  console.log(`  metrik: node maks saat gulir=${maxNodes}, frame p95=${p95.toFixed(1)} ms (${frames.length} frame)`);
  check("gulir 300 pesan ke atas: node DOM tetap < 5.000", maxNodes < 5000, String(maxNodes));
  const h1 = await ev(`${scroller}.scrollHeight`);
  check("tinggi gulir stabil (±3%) setelah menyapu seluruh thread", Math.abs(h1 - h0) / h0 < 0.03, `${h0} → ${h1}`);
  await shot(`${theme}-2-atas`);

  // Anchor: setiap pesan punya elemen id (terpasang atau penampung); scrollIntoView ke pesan tengah memasang isinya.
  const ids = await ev(`(() => { const all = [...document.querySelectorAll("[id^=msg-]")]; return all.length; })()`);
  check("setiap pesan tetap punya elemen id msg-* (anchor/sorot)", ids >= 295, String(ids));
  const target = await ev(`(() => { const all = [...document.querySelectorAll("[data-virtualized]")]; const el = all[Math.floor(all.length / 2)]; el?.scrollIntoView({ block: "center" }); return el?.id ?? null; })()`);
  await sleep(600);
  check("scrollIntoView ke penampung memasang isinya (tidak lagi kosong)", Boolean(target) && (await ev(`(() => { const el = document.getElementById(${JSON.stringify(target)}); return !!el && !el.hasAttribute("data-virtualized") && el.innerText.trim().length > 10; })()`)));
  await shot(`${theme}-3-tengah`);
  // Gulir halus (seperti roda tetikus): 600 px per 40 ms dari atas ke bawah; mengukur waktu frame.
  await ev(`${scroller}.scrollTop = 0`);
  await sleep(500);
  await ev(`(() => { window.__frames = []; let last = performance.now(); const tick = (t) => { window.__frames.push(t - last); last = t; window.__raf = requestAnimationFrame(tick); }; window.__raf = requestAnimationFrame(tick); })()`);
  for (let y = 0; y < h1; y += 600) {
    await ev(`${scroller}.scrollTop = ${y}`);
    await sleep(40);
  }
  const smooth = (await ev(`(cancelAnimationFrame(window.__raf), window.__frames.slice(5))`)).sort((x, y) => x - y);
  const sp95 = smooth[Math.floor(smooth.length * 0.95)] ?? 0;
  console.log(`  metrik: gulir halus frame p95=${sp95.toFixed(1)} ms, maks=${(smooth.at(-1) ?? 0).toFixed(1)} ms (${smooth.length} frame)`);
  check("gulir halus 300 pesan: frame p95 < 100 ms", sp95 < 100, sp95.toFixed(1));
  // Kembali ke bawah: gulir kembali tanpa lompat besar, node tetap kecil.
  await ev(`${scroller}.scrollTop = ${scroller}.scrollHeight`);
  await sleep(1200);
  const back = await nodes();
  check("kembali ke bawah: node DOM < 5.000 dan pesan terakhir terlihat", back < 5000 && (await ev(`(() => { const r = ${scroller}.getBoundingClientRect(); const last = [...document.querySelectorAll("[data-chat-viewport]")].pop(); const b = last.getBoundingClientRect(); return b.bottom > r.top && b.top < r.bottom; })()`)), String(back));
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of (process.env.L73_THEMES ?? "light,dark").split(",")) await suite(theme);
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
