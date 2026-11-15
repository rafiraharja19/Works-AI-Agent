/**
 * Uji interaksi 14b-L L3.4 (setelan Tool activity Collapsed/Expanded) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA.
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   node test/l3-4-tool-activity-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l3-4-"));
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
const shot = async (name) => writeFileSync(join(outDir, `l3-4-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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


const editorBox = `document.querySelector("[data-composer-input]")`;
async function type(text) {
  await page.send("Input.insertText", { text });
}
async function installFetchMock() {
  await ev(`(() => {
    if (window.__mocked) return;
    window.__mocked = true;
    window.__sent = [];
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/api/chat/stream") || window.__realStream) return realFetch(input, init);
      window.__sent.push([...init.body.entries()].filter(([, v]) => typeof v === "string"));
      const enc = new TextEncoder();
      const body = new ReadableStream({ start(c) { c.enqueue(enc.encode("data: " + JSON.stringify({ type: "done", message: "ok" }) + String.fromCharCode(10, 10))); c.close(); } });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
  })()`);
}
const NL = String.fromCharCode(10);

/** Stream terkendali: frame dikirim bertahap dari halaman (window.__push), sehingga status berjalan -> selesai bisa diamati. */
async function installActivityStream() {
  await ev(`(() => {
    window.__sent = [];
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.includes("/active-path")) return Promise.resolve(new Response(JSON.stringify({ active_leaf_id: "m-uji", messages: [{ id: "m-uji", role: "assistant", learned: [{ proposal_id: 1, kind: "memory", summary: "Suka kopi", status: "approved", memory_id: "mem-uji" }] }], chapters: [] }), { status: 200, headers: { "Content-Type": "application/json" } }));
      if (url.includes("/api/checkpoints?")) return Promise.resolve(new Response(JSON.stringify({ turns: [{ id: "t-uji", created_at: new Date(Date.now() + 1000).toISOString(), tools: ["edit"], files: [{ id: 1, path: "d:/kerja/a.txt", existed: true, tool: "edit", size: 4, status: "changed" }, { id: 2, path: "d:/kerja/b.txt", existed: false, tool: "write_file", size: 4, status: "changed" }] }] }), { status: 200, headers: { "Content-Type": "application/json" } }));
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      window.__sent.push(1);
      const enc = new TextEncoder();
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      init?.signal?.addEventListener("abort", () => { try { controller.error(new DOMException("Aborted", "AbortError")); } catch {} });
      window.__push = (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + String.fromCharCode(10, 10)));
      window.__close = () => controller.close();
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-act" } }));
    };
  })()`);
}
/** Stream yang putus tanpa frame penutup; `/api/tasks/t-rc/events` ditahan sampai tes menekan __push2 (menguji strip "Reconnecting…"). */
async function installReconnectStream() {
  await ev(`(() => {
    window.__sent = [];
    window.__eventsUrls = [];
    const realFetch = window.fetch.bind(window);
    const enc = new TextEncoder();
    const sse = (id, frame) => "id: " + id + String.fromCharCode(10) + "data: " + JSON.stringify(frame) + String.fromCharCode(10, 10);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.endsWith("/api/chat/stream")) {
        window.__sent.push(1);
        const body = new ReadableStream({ start(c) { c.enqueue(enc.encode(sse(1, { type: "status", stage: "generating" }))); c.close(); } });
        return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-rc" } }));
      }
      if (url.includes("/api/tasks/t-rc/events")) {
        window.__eventsUrls.push(url);
        let controller;
        const body = new ReadableStream({ start(c) { controller = c; } });
        window.__push2 = (id, frame) => controller.enqueue(enc.encode(sse(id, frame)));
        window.__close2 = () => { try { controller.close(); } catch {} };
        return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-rc" } }));
      }
      return realFetch(input, init);
    };
  })()`);
}
/** Menunggu stream tiruan benar-benar terpasang (fungsi __push ada) sebelum mengirim frame; tanpa jeda tetap. */
const push = async (frame) => {
  const ready = await waitFor(() => ev(`typeof window.__push === "function"`), 20_000);
  if (!ready) throw new Error(`stream tiruan tidak terpasang (window.__push tidak ada) untuk frame ${frame.type}; answered=${await ev(`window.__answered`).catch(() => "?")}`);
  return ev(`window.__push(${JSON.stringify(frame)})`);
};

/** G4c: stream terkendali + riwayat palsu (`window.__history`) supaya jawaban izin diuji di stream, sesudah muat ulang, dan di giliran lain. */
async function installApprovalStream() {
  await ev(`(() => {
    window.__sent = [];
    window.__answered = 0;
    const realFetch = window.fetch.bind(window);
    const enc = new TextEncoder();
    const json = (data) => Promise.resolve(new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } }));
    const makeStream = (init) => {
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      init?.signal?.addEventListener("abort", () => { try { controller.error(new DOMException("Aborted", "AbortError")); } catch {} });
      window.__push = (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + String.fromCharCode(10, 10)));
      window.__close = () => { try { controller.close(); } catch {} };
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-izin" } }));
    };
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      const history = JSON.parse(localStorage.getItem("g4c.history") || "null");
      if (history && url.includes("/api/conversations/conv-izin/active-path")) return json({ active_leaf_id: history.at(-1).id, messages: history.map((m) => ({ id: m.id })), chapters: [] });
      if (history && url.includes("/api/conversations/conv-izin/messages")) return json({ messages: history });
      if (url.includes("/api/chat/ask-user-response")) { window.__answered = (window.__answered || 0) + 1; return makeStream(init); }
      if (url.endsWith("/api/chat/stream")) { window.__sent.push(1); return makeStream(init); }
      return realFetch(input, init);
    };
  })()`);
}
const APPROVAL_CARD = {
  question: "Allow run_shell?", header: "Permission", multiSelect: false, kind: "approval", tool: "run_shell", target: "git push origin fix", summary: "Run git push",
  detail: { type: "command", text: "git push origin fix" },
  options: [{ id: "approve", label: "Allow once", tone: "primary" }, { id: "approve_session", label: "Allow for this chat" }, { id: "deny", label: "Deny", tone: "danger" }],
};
const approvalRows = () => ev(`[...document.querySelectorAll("[data-approval-row]")].map((r) => r.innerText.replace(/\\s+/g, " ").trim())`);
const groupState = () => ev(`document.querySelector("[data-activity-group]")?.getAttribute("data-activity-group") ?? null`);
const headerText = () => ev(`document.querySelector("[data-activity-group] > button")?.innerText ?? null`);
const rows = () => ev(`[...document.querySelectorAll("[data-activity-row]")].map((r) => r.getAttribute("data-activity-row") + ":" + r.getAttribute("data-status"))`);
const expanded = () => ev(`document.querySelector("[data-activity-group] > button")?.getAttribute("aria-expanded")`);

/** Kirim pesan dan tunggu stream tiruan terpasang. Enter bisa hilang bila editor belum siap: ulangi hanya selama belum ada permintaan terkirim (teks tetap di editor). */
async function sendMessage(text, { waitPush = true } = {}) {
  await waitFor(() => ev(`!!${editorBox}`), 20_000);
  await click(editorBox);
  await page.send("Input.insertText", { text });
  for (let attempt = 0; attempt < 5 && !(await ev(`window.__sent.length >= 1`)); attempt++) {
    await key("Enter", { code: "Enter", vk: 13, text: String.fromCharCode(13) });
    if (await waitFor(() => ev(`window.__sent.length >= 1`), 4000)) break;
    await click(editorBox);
  }
  if (waitPush) await waitFor(() => ev(`typeof window.__push === "function"`), 20_000);
}

/** #/chat memulihkan percakapan terakhir: mulai percakapan baru (Ctrl+Shift+O) supaya pesan uji tidak menimpa riwayat. */
async function newChat() {
  for (let i = 0; i < 3; i++) {
    await key("O", { ctrl: true, shift: true, code: "KeyO", vk: 79 });
    await sleep(700);
    if (await ev(`!document.querySelector("[data-chat-column] [id^=msg-]")`)) return;
  }
}

const outDirDocs = join(repoRoot, "docs", "status", "uji-14b-l", "l3-4");
mkdirSync(outDirDocs, { recursive: true });
const docShot = async (name) => writeFileSync(join(outDirDocs, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const modal = `document.querySelector("[role=dialog]")`;
const radio = (name) => `[...document.querySelectorAll('[role=radio]')].find((r) => r.getAttribute("aria-label") === ${JSON.stringify(name)} || r.textContent.trim() === ${JSON.stringify(name)})`;

async function reloadTo(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1500);
}

async function setView(theme, label) {
  await reloadTo("#/settings?section=chat");
  check(`${theme}: pane Chat terbuka`, !!(await waitFor(() => ev(`!!${modal} && /Tool activity/.test(${modal}.innerText)`), 10_000)));
  await click(radio(label));
  await sleep(900);
  check(`${theme}: ${label} terpilih dan pratinjau mengikuti`, await ev(`${radio(label)}.getAttribute("aria-checked") === "true" && ${JSON.stringify(label === "Expanded")} === !!document.querySelector('[data-testid="tool-activity-preview"] code')`));
  await docShot(`${theme}-pane-${label.toLowerCase()}`);
  // simpan benar-benar sampai backend: muat ulang, nilai tetap
  await reloadTo("#/settings?section=chat");
  await waitFor(() => ev(`!!${radio(label)}`), 10_000);
  await sleep(800);
  check(`${theme}: ${label} tersimpan setelah muat ulang`, await ev(`${radio(label)}.getAttribute("aria-checked") === "true"`));
}

async function turn(theme, label, withError = false) {
  await reloadTo("#/chat");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 30_000);
  await sleep(800);
  await newChat();
  await installActivityStream();
  await sendMessage(`uji ${label}`);
  await push({ type: "status", stage: "generating" });
  await push({ type: "tool_activity", id: "c1", name: "run_shell", kind: "shell", summary: "Run command git status", target: "git status", status: "ok", duration_ms: 200, exit_code: 0, result_preview: "clean" });
  await push({ type: "tool_activity", id: "c2", name: "run_shell", kind: "shell", summary: "Run command pytest -q", target: "pytest -q", status: withError ? "error" : "ok", duration_ms: 3400, exit_code: withError ? 1 : 0, result_preview: "ok" });
  await push({ type: "token", text: "Selesai." });
  await push({ type: "done", conversation_id: "conv-l34", message_id: null, model: null, route: null, sources: null, web_sources: null, images: null, message: "Selesai.", duration_ms: 4000 });
  await ev(`window.__close()`);
  await sleep(2500);
}

async function suite(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);

  await setView(theme, "Expanded");
  await turn(theme, "expanded");
  check(`${theme}: Expanded: grup giliran baru terbuka`, (await expanded()) === "true", String(await headerText()));
  await docShot(`${theme}-giliran-expanded`);
  await click(`document.querySelector("[data-activity-group] > button")`);
  await sleep(300);
  check(`${theme}: Expanded: toggle per giliran menutup`, (await expanded()) === "false");
  await turn(theme, "expanded-galat", true);
  check(`${theme}: Expanded + galat: tetap terbuka`, (await expanded()) === "true");

  await setView(theme, "Collapsed");
  await turn(theme, "collapsed");
  check(`${theme}: Collapsed: grup giliran baru tertutup`, (await expanded()) === "false", String(await headerText()));
  await docShot(`${theme}-giliran-collapsed`);
  await click(`document.querySelector("[data-activity-group] > button")`);
  await sleep(300);
  check(`${theme}: Collapsed: toggle per giliran membuka`, (await expanded()) === "true");
  await turn(theme, "collapsed-galat", true);
  check(`${theme}: Collapsed + galat: terbuka`, (await expanded()) === "true");
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
