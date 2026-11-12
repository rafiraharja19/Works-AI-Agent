/**
 * Uji interaksi R11 di Electron nyata lewat CDP, terang dan gelap, lebar 1280. Data seed SEMENTARA (WORKS_DATA_DIR sementara, port acak).
 *  - N14b-41: Esc pertama pada popover Explain (percakapan seed "I9 · Explain tanpa kartu") menutup popover, bukan tooltip.
 *  - N14b-89: baris tugas latar (`delegation-rows.tsx`, `GET /api/background`) berubah Running → Finished, juga pada giliran
 *    pertama percakapan baru (id percakapan baru datang lewat frame `status`).
 * Backend tanpa penyedia AI: hanya `POST /api/chat/stream` dan `GET /api/background` diganti di halaman.
 *
 *   npm run test:explain-latar-interaksi   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-explain-latar-"));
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
const shot = async (name) => writeFileSync(join(outDir, `explain-latar-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function key(keyName, { ctrl = false, shift = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  return true;
}

/** Pasang ulang setelah tiap reload: stream terkendali + GET /api/background yang statusnya diatur dari tes. */
async function installMocks() {
  await ev(`(() => {
    window.__sent = 0;
    window.__bgCalls = 0;
    window.__bgStatus = "running";
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      const json = (body) => Promise.resolve(new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } }));
      if (/\\/api\\/background(\\?|$)/.test(url) && (!init || !init.method || init.method === "GET")) {
        window.__bgCalls++;
        return json({ runs: [{ id: "bg-uji", kind: "delegate", title: "Uji latar", status: window.__bgStatus, conversation_id: null, source_conversation_id: "c", error: null, created_at: new Date().toISOString(), finished_at: null, seen_at: null }], max_active: 3 });
      }
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      window.__sent++;
      const enc = new TextEncoder();
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      init?.signal?.addEventListener("abort", () => { try { controller.error(new DOMException("Aborted", "AbortError")); } catch {} });
      window.__push = (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + String.fromCharCode(10, 10)));
      window.__close = () => { try { controller.close(); } catch {} };
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-latar" } }));
    };
  })()`);
}
const push = (frame) => ev(`window.__push(${JSON.stringify(frame)})`);
const rowInfo = () => ev(`(() => { const r = document.querySelector("[data-background-row]"); return r ? { status: r.getAttribute("data-status"), text: r.innerText.replace(/\\s+/g, " ").trim() } : null; })()`);

async function newChat() {
  for (let i = 0; i < 3; i++) {
    await key("O", { ctrl: true, shift: true, code: "KeyO", vk: 79 });
    await sleep(700);
    if (await ev(`!document.querySelector("[data-chat-column] [id^=msg-]")`)) return;
  }
}

async function setTheme(theme) {
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
}

async function explainSuite(theme, explainId) {
  console.log(`\n== Explain, tema ${theme} ==`);
  await setTheme(theme);
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${explainId}`)}`);
  await page.send("Page.reload");
  const marker = await waitFor(() => ev(`!!document.querySelector("[data-explain-marker]")`), 30_000);
  check("percakapan Explain memuat penanda catatan", Boolean(marker));
  if (!marker) return;
  await sleep(500);
  await ev(`document.querySelector("[data-explain-marker]").click()`);
  const opened = await waitFor(() => ev(`!!document.querySelector("[data-explain-card]")`), 5000);
  check("klik penanda membuka popover Explain", Boolean(opened));
  await sleep(500); // tooltip (bila ada) sempat tampil
  await shot(`${theme}-explain-terbuka`);
  const focusInCard = await ev(`(() => { const c = document.querySelector("[data-explain-card]"); return !!c && c.contains(document.activeElement); })()`);
  check("fokus awal berada di kartu (bukan tombol Copy)", focusInCard);
  await key("Escape", { code: "Escape", vk: 27 });
  await sleep(450);
  const stillOpen = await ev(`!!document.querySelector("[data-explain-card]")`);
  check("Esc pertama menutup popover Explain", !stillOpen);
  check("tidak ada tooltip tersisa setelah Esc pertama", await ev(`!document.querySelector("[role=tooltip]")`));
  await shot(`${theme}-explain-tertutup`);
}

async function latarSuite(theme) {
  console.log(`\n== Tugas latar, tema ${theme} ==`);
  await setTheme(theme);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-controls]")`), 30_000);
  await sleep(800);
  await newChat();
  await installMocks();
  await click(`document.querySelector("[data-composer-input]")`);
  await page.send("Input.insertText", { text: "uji tugas latar" });
  await key("Enter", { code: "Enter", vk: 13, text: "\r" });
  await waitFor(() => ev(`window.__sent >= 1 && typeof window.__push === "function"`), 8000);

  // Giliran pertama: id percakapan belum diketahui UI (frame status tanpa conversation_id).
  await push({ type: "status", stage: "generating" });
  await push({ type: "background_update", id: "bg-uji", title: "Uji latar", status: "running" });
  const shown = await waitFor(() => rowInfo(), 5000);
  check("baris tugas latar tampil dari frame background_update", Boolean(shown) && /Running in background · Uji latar/.test(shown?.text ?? ""), JSON.stringify(shown));
  await shot(`${theme}-latar-1-berjalan`);

  // Id percakapan tiba lewat frame status berikutnya, lalu server melaporkan selesai.
  const convId = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=1", { headers: { Authorization: "Bearer " + window.works.token } }); return (await r.json()).conversations?.[0]?.id ?? null; })()`);
  await ev(`window.__bgStatus = "completed"`);
  await push({ type: "status", stage: "generating", conversation_id: convId });
  const finished = await waitFor(async () => (await rowInfo())?.status === "completed", 9000);
  const after = await rowInfo();
  check("baris berubah ke Finished in background setelah id percakapan tersedia", Boolean(finished) && /Finished in background · Uji latar/.test(after?.text ?? ""), JSON.stringify(after));
  check("tombol Open result tampil pada baris selesai", await ev(`[...document.querySelectorAll("[data-background-row] button")].some((b) => /Open result/.test(b.innerText))`));
  const bgCalls = await ev(`window.__bgCalls`);
  check("GET /api/background dipanggil setelah id tersedia", bgCalls >= 1, `${bgCalls} panggilan`);
  await shot(`${theme}-latar-2-selesai`);
  await push({ type: "done", message: "ok" });
  await ev(`window.__close()`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Page.bringToFront").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {}); // jendela lain boleh mencuri fokus OS (N14b-50)
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  const explainId = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const rows = (await r.json()).conversations ?? []; return rows.find((row) => row.title === "I9 · Explain tanpa kartu")?.id ?? null; })()`);
  check("seed memuat percakapan \"I9 · Explain tanpa kartu\"", Boolean(explainId));
  for (const theme of ["light", "dark"]) {
    if (explainId) await explainSuite(theme, explainId);
    await latarSuite(theme);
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
