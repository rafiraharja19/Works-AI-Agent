/**
 * Uji interaksi 2.5 (scroll jawaban terakhir) dan 2.6 (lebar sidebar 240) di Electron nyata lewat CDP, terang dan gelap.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Hanya `POST /api/chat/stream` diganti stream terkendali; sisanya backend sungguhan.
 *
 *   node test/p2-5-scroll-sidebar-interaksi.mjs   (butuh `npm run build` di apps/ui; P25_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p25-"));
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
const outDir = process.env.P25_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p2-5-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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
const editorBox = `document.querySelector("[data-composer-input]")`;
const NL = String.fromCharCode(10);

async function installStream() {
  await ev(`(() => {
    window.__sent = [];
    window.__push = null;
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      window.__sent.push(1);
      const enc = new TextEncoder();
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      window.__push = (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + String.fromCharCode(10, 10)));
      window.__close = () => controller.close();
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-p25" } }));
    };
  })()`);
}
const push = (frame) => ev(`window.__push(${JSON.stringify(frame)})`);
const SCROLL = `(() => { const s = document.querySelector("[data-page-scroll]"); const c = document.querySelector("[data-chat-column]"); return { top: Math.round(s.scrollTop * 100) / 100, sh: s.scrollHeight, ch: s.clientHeight, rest: Math.round((s.scrollHeight - s.clientHeight - s.scrollTop) * 100) / 100, minH: c.style.minHeight || null }; })()`;

async function newChat() {
  for (let i = 0; i < 3; i++) {
    await key("O", { ctrl: true, shift: true, code: "KeyO", vk: 79 });
    await sleep(700);
    if (await ev(`!document.querySelector("[data-chat-column] [id^=msg-]")`)) return;
  }
}

async function turn(label, text, paragraphs, theme) {
  await click(editorBox);
  await page.send("Input.insertText", { text: `uji ${label}` });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  await waitFor(() => ev(`typeof window.__push === "function"`), 8000);
  await push({ type: "status", stage: "generating" });
  await sleep(1200); // alignTurnStart selesai (smooth scroll)
  let full = "";
  for (let i = 0; i < paragraphs; i++) {
    const part = `${text} ${i + 1}.${NL}${NL}`;
    full += part;
    await push({ type: "token", text: part });
  }
  await sleep(600);
  const before = await ev(SCROLL);
  check(`${theme}/${label}: saat stream spacer aktif (minHeight terpasang)`, before.minH !== null, JSON.stringify(before));
  await push({ type: "done", conversation_id: "conv-p25", message_id: null, model: null, route: null, sources: null, web_sources: null, images: null, message: full, duration_ms: 1000 });
  await ev(`window.__close()`);
  await sleep(900);
  const after = await ev(SCROLL);
  console.log("   sebelum", JSON.stringify(before), "sesudah", JSON.stringify(after));
  check(`${theme}/${label}: tidak ada lompatan scroll saat spacer dikecilkan`, Math.abs(after.top - before.top) <= 1, `top ${before.top} -> ${after.top}`);
  return { before, after };
}

async function suite(theme) {
  console.log(`\n== tema ${theme} · 1280 ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-controls]")`), 30_000);
  await sleep(800);

  // Jawaban pendek
  await newChat();
  await installStream();
  const short = await turn("pendek", "Jawaban singkat nomor", 1, theme);
  check(`${theme}/pendek: di posisi akhir sisa gulir <= 1px`, short.after.rest <= 1, JSON.stringify(short.after));
  await shot(`${theme}-1-pendek`);
  await wheel(600);
  const down = await ev(SCROLL);
  check(`${theme}/pendek: menggulir ke bawah tidak masuk ruang kosong`, Math.abs(down.top - short.after.top) <= 1 && down.rest <= 1, JSON.stringify(down));
  await shot(`${theme}-2-pendek-gulir-bawah`);
  await wheel(-3000);
  const up = await ev(SCROLL);
  check(`${theme}/pendek: gulir ke atas melepas spacer (atau sudah di puncak)`, up.top <= 1 || up.minH === null, JSON.stringify(up));
  await shot(`${theme}-3-pendek-gulir-atas`);

  // Jawaban panjang (melebihi layar)
  await newChat();
  await installStream();
  await turn("panjang", "Paragraf jawaban panjang nomor", 40, theme);
  await ev(`(() => { const s = document.querySelector("[data-page-scroll]"); s.scrollTop = s.scrollHeight; })()`);
  await sleep(500);
  const bottom = await ev(SCROLL);
  check(`${theme}/panjang: spacer hilang dan sisa gulir di dasar <= 1px`, bottom.minH === null && bottom.rest <= 1, JSON.stringify(bottom));
  await shot(`${theme}-4-panjang-dasar`);

  // Jawaban sedang
  await newChat();
  await installStream();
  const mid = await turn("sedang", "Jawaban sedang nomor", 8, theme);
  check(`${theme}/sedang: sisa gulir <= 1px di posisi akhir`, mid.after.rest <= 1, JSON.stringify(mid.after));
  await shot(`${theme}-5-sedang`);
}

async function sidebarSuite(theme) {
  for (const [width, expected] of [[1488, "medium"], [1712, "wide"]]) {
    console.log(`\n== sidebar ${theme} · ${width} ==`);
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sidebarRail", "0"), localStorage.removeItem("works.sidebarCollapsed"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await ev(`location.hash = "#/chat"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("aside[data-sidebar-mode]") && document.readyState === "complete"`));
    await sleep(1000);
    const m = await ev(`(() => { const a = document.querySelector("aside[data-sidebar-mode]").getBoundingClientRect().width; return { aside: a, area: window.innerWidth - a, wide: matchMedia("(min-width: 1520px)").matches, medium: matchMedia("(min-width: 1008px)").matches }; })()`);
    const real = m.area >= 1280 ? "wide" : m.area >= 768 ? "medium" : "mobile";
    check(`${theme}/${width}: lebar sidebar nyata = 240`, m.aside === 240, JSON.stringify(m));
    check(`${theme}/${width}: mode dari area chat nyata (${real}) = ${expected} = query kode (240)`, real === expected && (expected === "wide" ? m.wide : !m.wide && m.medium), JSON.stringify(m));
    await shot(`${theme}-sidebar-${width}`);
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["dark", "light"]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await suite(theme);
    await sidebarSuite(theme);
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
