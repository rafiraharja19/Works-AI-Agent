/**
 * Uji interaksi kontrol chat (14b.17d) di Electron nyata lewat CDP, terang dan gelap. Memakai data seed SEMENTARA (bukan DB nyata).
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   npm run test:kontrol-chat-interaksi   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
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

const dataDir = mkdtempSync(join(tmpdir(), "works-kontrol-chat-"));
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
const shot = async (name) => writeFileSync(join(outDir, `kontrol-chat-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

/** Tombol sungguhan lewat Input (melewati menu aplikasi Electron seperti pengguna). */
async function key(keyName, { ctrl = false, shift = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
const ctrlSemicolon = () => key(";", { ctrl: true, code: "Semicolon", vk: 186 });
const ctrlW = () => key("w", { ctrl: true, code: "KeyW", vk: 87 });
const enter = () => key("Enter", { code: "Enter", vk: 13, text: "\r" });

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
async function drag(selectorExpr, dx, dy) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  for (let i = 1; i <= 8; i++) await mouse("mouseMoved", rect.x + (dx * i) / 8, rect.y + (dy * i) / 8);
  await mouse("mouseReleased", rect.x + dx, rect.y + dy, 0);
  return true;
}

const byLabel = (label) => `[...document.querySelectorAll('[role=combobox]')].find((b) => b.getAttribute("aria-label") === ${JSON.stringify(label)})`;
const optionByText = (text) => `[...document.querySelectorAll('[role=listbox] [role=option]')].find((o) => o.textContent.trim().startsWith(${JSON.stringify(text)}))`;
const closed = () => waitFor(() => ev(`document.querySelectorAll("[role=listbox]").length === 0`), 4000);
const focusedIs = async (expr) => {
  await closed();
  await sleep(150);
  return ev(`document.activeElement === (${expr})`);
};

async function installFetchMock() {
  await ev(`(() => {
    if (window.__mocked) return;
    window.__mocked = true;
    window.__streams = [];
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      const enc = new TextEncoder();
      window.__streams.push({ send: (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + "\\n\\n")), end: () => controller.close() });
      init?.signal?.addEventListener("abort", () => { window.__aborted = (window.__aborted || 0) + 1; console.log("ABORT " + new Error().stack); try { controller.error(new DOMException("aborted", "AbortError")); } catch {} });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
  })()`);
}

const CALC = {
  variables: [
    { id: "m", symbol: "m", label: "Massa", value: 2, unit: "kg", units: [{ symbol: "g", factor: 0.001 }, { symbol: "lb", factor: 0.45359237 }] },
    { id: "v", symbol: "v", label: "Kecepatan", value: 3, unit: "m/s" },
    { id: "ek", symbol: "Ek", label: "Energi kinetik", unit: "J" },
  ],
  equations: [{ id: "e1", target: "ek", expr: "0.5*m*v^2", latex: "@{ek} = \\frac{1}{2}\\,@{m}\\,@{v}^{2}" }],
};
const ANSWER = "Energi kinetik:\n\n```calc\n" + JSON.stringify(CALC) + "\n```\n\n[[calc:e1]]\n\n" + Array.from({ length: 12 }, (_, i) => "Baris penjelasan " + (i + 1) + ".").join("\n\n");
const ACTION = { type: "action", id: "act1", operations: [{ id: "op1", kind: "create", summary: "Beli susu", payload: { title: "Beli susu", detail: "Dua liter" } }] };

async function run(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === 'Side chat · 3 tab')?.id; })()`);
  check("percakapan seed ditemukan", Boolean(id));
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(800);
  await installFetchMock();
  await click(`document.querySelector("[data-composer-input]")`);
  await page.send("Input.insertText", { text: "hitung energi kinetik" });
  await enter();
  await sleep(500);
  await shot(`${theme}-0-setelah-kirim`);
  await waitFor(() => ev(`window.__streams.length >= 1`));
  await ev(`window.__streams[0].send({ type: "status", stage: "generating" }); window.__streams[0].send({ type: "token", text: ${JSON.stringify(ANSWER)} }); window.__streams[0].send({ type: "artifacts", artifacts: [${JSON.stringify(ACTION)}] })`);
  await sleep(1200);
  check("tidak ada <select>/datetime-local bawaan di blok chat", (await ev(`document.querySelectorAll("[data-chat-column] select, [data-chat-column] input[type=datetime-local]").length`)) === 0);
  await shot(`${theme}-1-streaming`);

  // Satuan di kartu kalkulasi saat pesan masih streaming
  const unitLabel = "Unit";
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith("Massa"))`);
  await sleep(500);
  const hasUnit = await waitFor(() => ev(`!!(${byLabel(unitLabel)})`), 6000);
  check("pemilih satuan Works tampil (role=combobox)", Boolean(hasUnit));
  if (hasUnit) {
    const h = await ev(`(${byLabel(unitLabel)}).getBoundingClientRect().height`);
    check("tinggi pemilih satuan 28 px (sm)", Math.abs(h - 28) <= 1, String(h));
    await click(byLabel(unitLabel));
    const open = await waitFor(() => ev(`document.querySelectorAll('[role=listbox] [role=option]').length >= 2`), 3000);
    check("popover terbuka", Boolean(open));
    await ev(`window.__streams[0].send({ type: "token", text: " tambahan" })`);
    await sleep(500);
    check("popover tidak menutup karena streaming", await ev(`document.querySelectorAll('[role=listbox]').length === 1`));
    const clip = await ev(`(() => { const r = document.querySelector('[role=listbox]').getBoundingClientRect(); return { top: r.top, bottom: r.bottom, h: r.height, vh: innerHeight }; })()`);
    check("popover utuh di dalam jendela (tidak terpotong blok pesan)", clip.h > 20 && clip.top >= 0 && clip.bottom <= clip.vh + 1, JSON.stringify(clip));
    await shot(`${theme}-2-satuan-terbuka`);
    for (let i = 0; i < 4; i++) {
      await sleep(300);
      await click(optionByText("g"));
      await sleep(300);
      if (await ev(`document.querySelectorAll("[role=listbox]").length === 0`)) break;
    }
    await sleep(300);
    check("memilih satuan lewat mouse mengganti pemicu menjadi g", (await ev(`(${byLabel(unitLabel)}).textContent.trim()`)) === "g");
    await shot(`${theme}-2d-setelah-pilih`);
    check("fokus kembali ke pemicu setelah memilih", await focusedIs(byLabel(unitLabel)), String(await ev(`document.activeElement?.outerHTML.slice(0,120) + " aborted=" + window.__aborted`)));
    // Keyboard
    await key("ArrowDown", { code: "ArrowDown", vk: 40 });
    await waitFor(() => ev(`document.querySelectorAll('[role=listbox]').length === 1`), 3000);
    await key("ArrowDown", { code: "ArrowDown", vk: 40 });
    await enter();
    await sleep(300);
    const afterKey = await ev(`(${byLabel(unitLabel)}).textContent.trim()`);
    check("keyboard: ArrowDown membuka, panah memilih, Enter menetapkan", afterKey !== "g" && afterKey.length > 0, afterKey);
    await key("ArrowDown", { code: "ArrowDown", vk: 40 });
    await waitFor(() => ev(`document.querySelectorAll('[role=listbox]').length === 1`), 3000);
    await sleep(400);
    await key("Escape", { code: "Escape", vk: 27 });
    await sleep(300);
    check("Esc menutup popover dan fokus kembali ke pemicu", (await ev(`document.querySelectorAll('[role=listbox]').length === 0`)) && (await focusedIs(byLabel(unitLabel))), await ev(`"listbox=" + document.querySelectorAll('[role=listbox]').length + " active=" + document.activeElement?.outerHTML.slice(0,100) + " aborted=" + window.__aborted`));
  }

  await ev(`window.__streams[0].send({ type: "done", conversation_id: null, message_id: null, model: null, route: null, sources: null, web_sources: null, images: null, message: ${JSON.stringify(ANSWER)} }); window.__streams[0].end()`);
  await sleep(800);

  // Aksi artifact tersimpan (percakapan seed W7), tanpa streaming
  const w7 = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Widget · W7 Aksi dan kalkulasi")?.id; })()`);
  check("percakapan seed W7 ditemukan", Boolean(w7));
  await ev(`location.hash = "#/chat?c=${w7}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
  const editBtn = `[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Edit")`;
  const edit = await waitFor(() => ev(`!!(${editBtn})`), 8000);
  check("kartu aksi artifact tampil", Boolean(edit));
  if (edit) {
    await click(editBtn);
    await sleep(400);
    await ev(`(${byLabel("Category")})?.scrollIntoView({ block: "center" })`);
    await sleep(300);
    await shot(`${theme}-3a-setelah-edit`);
    check("kategori memakai Select Works", Boolean(await ev(`!!(${byLabel("Category")})`)));
    check("tidak ada <select> atau datetime-local bawaan", (await ev(`document.querySelectorAll("[data-chat-column] select, [data-chat-column] input[type=datetime-local]").length`)) === 0);
    const hCat = await ev(`(${byLabel("Category")}).getBoundingClientRect().height`);
    check("tinggi pemilih kategori 28 px", Math.abs(hCat - 28) <= 1, String(hCat));
    await click(byLabel("Category"));
    await waitFor(() => ev(`document.querySelectorAll('[role=listbox] [role=option]').length >= 2`), 3000);
    await sleep(300);
    await shot(`${theme}-3-kategori-terbuka`);
    await click(optionByText("Work"));
    await sleep(500);
    check("kategori Work terpilih", (await ev(`(${byLabel("Category")}).textContent.trim()`)) === "Work");
    check("fokus kembali ke pemicu kategori", await focusedIs(byLabel("Category")), await ev(`String(document.activeElement?.outerHTML.slice(0, 140))`));
    await click(`document.querySelector('input[aria-label="Due date"]')`);
    await page.send("Input.insertText", { text: "2026-11-05 14:30" });
    await key("Tab", { code: "Tab", vk: 9 });
    await sleep(300);
    check("ketik tenggat diterima", (await ev(`document.querySelector('input[aria-label="Due date"]').value`)) === "2026-11-05 14:30");
    await click(`document.querySelector('[aria-label="Choose date and time"]')`);
    const grid = await waitFor(() => ev(`!!document.querySelector('[role=grid]')`), 3000);
    check("kalender terbuka dari ikon dan utuh di jendela", Boolean(grid) && (await ev(`(() => { const r = document.querySelector('[role=grid]').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; })()`)));
    await sleep(300);
    await shot(`${theme}-4-kalender-terbuka`);
    await key("Escape", { code: "Escape", vk: 27 });
    await sleep(300);
  }
}

/** Mode KONTROL_BEFORE=1: hanya foto keadaan awal (dipakai sekali pada build sebelum 17d; tanpa pernyataan). */
async function runBefore(theme) {
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const find = (title) => ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === ${JSON.stringify(title)})?.id; })()`);
  const open = async (id) => {
    await ev(`location.hash = "#/chat?c=${id}"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
    await sleep(1500);
  };
  await open(await find("Widget · W7 Aksi dan kalkulasi"));
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Edit")`);
  await sleep(500);
  await ev(`document.querySelector("[data-chat-column] select")?.scrollIntoView({ block: "center" })`);
  await sleep(300);
  await shot(`${theme}-sebelum-aksi-diedit`);
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim().startsWith("Massa"))`);
  await sleep(500);
  await shot(`${theme}-sebelum-satuan`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  // Sesi lain boleh menjalankan Electron sendiri; paksa halaman ini merasa fokus agar uji fokus/Esc tidak bergantung jendela OS.
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Page.bringToFront").catch(() => undefined);
  const scale = Number(process.env.KONTROL_SCALE || 1);
  await page.send("Emulation.setDeviceMetricsOverride", { width: Number(process.env.KONTROL_W || 1280), height: Number(process.env.KONTROL_H || 800), deviceScaleFactor: scale, mobile: false });
  for (const theme of process.env.KONTROL_BEFORE ? [] : process.env.KONTROL_THEME ? [process.env.KONTROL_THEME] : ["dark", "light"]) await run(theme);
  if (process.env.KONTROL_BEFORE) for (const theme of ["dark", "light"]) await runBefore(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
  await sleep(1500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* dibiarkan bila masih terkunci */
  }
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
