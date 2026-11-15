/**
 * Uji interaksi L6.2 di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTARA (bukan DB nyata).
 * Skeleton riwayat dan buka percakapan: fetch ditahan dari halaman. Backend offline: /health ditolak dari halaman
 * (UI hanya melihat /health gagal; proses backend tidak dimatikan). Putus di tengah giliran: stream tiruan tanpa frame penutup.
 *
 *   node test/l6-2-skeleton-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l62-"));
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
const outDir = process.env.L62_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `l6-2-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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

/** Dipasang sebelum dokumen dimuat (bertahan lewat reload): riwayat ditahan 3 dtk bila sessionStorage.__holdList; buka percakapan
 *  ditahan sampai window.__release() bila window.__holdOpen; /health ditolak bila window.__healthDown; stream tiruan putus bila window.__dropStream. */
const HOOK = `(() => {
  if (window.__l62) return;
  window.__l62 = true;
  const realFetch = window.fetch.bind(window);
  const enc = new TextEncoder();
  const NL = String.fromCharCode(10);
  const sse = (id, frame) => "id: " + id + NL + "data: " + JSON.stringify(frame) + NL + NL;
  window.__sent = 0;
  window.__gate = null;
  window.__release = () => { window.__holdOpen = false; window.__gate?.(); };
  window.fetch = (input, init) => {
    const url = typeof input === "string" ? input : input.url;
    if (url.endsWith("/health") && window.__healthDown) return Promise.reject(new TypeError("Failed to fetch"));
    if (url.includes("/api/conversations?limit") && sessionStorage.getItem("__holdList")) return new Promise((r) => setTimeout(() => r(realFetch(input, init)), 3000));
    if (window.__holdOpen && /\\/api\\/conversations\\/[^/?]+(\\/(messages|active-path))?(\\?|$)/.test(url)) return new Promise((r) => { const prev = window.__gate; window.__gate = () => { prev?.(); r(realFetch(input, init)); }; });
    if (window.__dropStream && url.endsWith("/api/chat/stream")) {
      window.__sent++;
      const body = new ReadableStream({ start(c) { c.enqueue(enc.encode(sse(1, { type: "status", stage: "generating" }))); c.close(); } });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-rc" } }));
    }
    if (window.__dropStream && url.includes("/api/tasks/t-rc/events")) return new Promise(() => {});
    return realFetch(input, init);
  };
})()`;

async function reload() {
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 40_000);
  await sleep(600);
}

async function suite(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);

  // 1. Skeleton riwayat sidebar saat daftar dimuat
  await ev(`sessionStorage.setItem("__holdList", "1")`);
  await page.send("Page.reload");
  const sawList = await waitFor(() => ev(`!!document.querySelector("[data-recents-skeleton]")`), 20_000);
  check("memuat riwayat: skeleton sidebar tampil (5 bilah) dan teks 'No conversations yet.' tidak tampil", Boolean(sawList) && (await ev(`document.querySelectorAll("[data-recents-skeleton] [data-skeleton]").length === 5 && !/No conversations yet/.test(document.body.innerText)`)));
  await shot(`${theme}-1-skeleton-riwayat`);
  const gone = await waitFor(() => ev(`!document.querySelector("[data-recents-skeleton]") && document.querySelectorAll("[data-sidebar-recents] button").length > 2`), 20_000);
  check("riwayat tiba: skeleton hilang, baris percakapan tampil", Boolean(gone));
  await ev(`sessionStorage.removeItem("__holdList")`);

  // 2. Skeleton membuka percakapan
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 30_000);
  await ev(`window.__holdOpen = true`);
  const row = `[...document.querySelectorAll("[data-sidebar-recents] button")].find((b) => b.getAttribute("aria-current") !== "page" && b.innerText.trim().length > 3)`;
  check("klik percakapan lain di sidebar", await click(row));
  const sawOpen = await waitFor(() => ev(`!!document.querySelector("[data-chat-skeleton]")`), 8000);
  check("membuka percakapan: skeleton chat tampil, landing dan pesan lama tidak tampil", Boolean(sawOpen) && (await ev(`document.querySelectorAll("[data-chat-skeleton] [data-skeleton]").length === 8 && !document.querySelector("[data-chat-column] [id^=msg-]")`)));
  check("permukaan chat memuat hanya lewat skeleton (tanpa spinner berputar di dalamnya)", await ev(`document.querySelectorAll("[data-chat-skeleton]").length === 1 && !document.querySelector("[data-chat-skeleton] .animate-spin")`));
  await shot(`${theme}-2-skeleton-buka-percakapan`);
  await ev(`window.__release()`);
  const opened = await waitFor(() => ev(`!document.querySelector("[data-chat-skeleton]") && !!document.querySelector("[data-chat-column] [id^=msg-]")`), 20_000);
  check("pesan tiba: skeleton hilang, pesan tampil", Boolean(opened));
  await shot(`${theme}-2b-percakapan-terbuka`);

  // 3. Percakapan kosong: landing (keadaan kosong permukaan chat), tanpa skeleton
  await key("n", { ctrl: true, code: "KeyN", vk: 78 });
  await sleep(800);
  check("percakapan baru kosong: landing tampil, tanpa skeleton", await ev(`!document.querySelector("[data-chat-skeleton]") && !document.querySelector("[data-chat-column] [id^=msg-]") && !!document.querySelector("[data-composer-input]")`));
  await shot(`${theme}-3-kosong`);

  // 4. Backend offline di luar giliran: banner offline, tanpa Reconnecting
  await ev(`window.__healthDown = true`);
  const sawOffline = await waitFor(() => ev(`!!document.querySelector("[data-notice=offline]")`), 60_000);
  check("backend tak terjangkau di luar giliran: banner offline tampil, tanpa Reconnecting", Boolean(sawOffline) && (await ev(`/can't reach its local service/.test(document.querySelector("[data-notice=offline]").innerText) && !document.querySelector("[data-reconnecting]")`)));
  await shot(`${theme}-4-banner-offline`);

  // 5. Putus di tengah giliran (backend masih tak terjangkau): hanya Reconnecting, banner offline hilang
  await ev(`window.__dropStream = true`);
  await click(editorBox);
  await page.send("Input.insertText", { text: "uji putus" });
  for (let i = 0; i < 5 && !(await ev(`window.__sent >= 1`)); i++) {
    await key("Enter", { code: "Enter", vk: 13, text: String.fromCharCode(13) });
    await sleep(1200);
  }
  const sawRc = await waitFor(() => ev(`!!document.querySelector("[data-reconnecting]")`), 15_000);
  check("putus di tengah giliran: 'Reconnecting…' tampil dan banner offline tidak tampil bersamaan", Boolean(sawRc) && (await ev(`!document.querySelector("[data-notice=offline]")`)));
  await shot(`${theme}-5-reconnecting`);
  await ev(`(window.__dropStream = false, window.__healthDown = false)`);
  await reload();
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: HOOK });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await reload();
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
