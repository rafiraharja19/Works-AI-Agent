/**
 * Uji 11.2x: kartu izin tanpa gradien buram di Electron nyata lewat CDP, terang dan gelap, lebar 1280. Data seed SEMENTARA.
 * Hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman (frame dikirim dari skrip); sisanya backend sungguhan.
 *
 *   node test/chat-16-lanjut-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112x-"));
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
const outDir = process.env.P112X_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p11-2x-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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

const PLAN_TEXT = ["Goal: Add dark mode", "", "Steps:", "1. Read the theme file", "   path: src/theme.ts", "2. Run the tests", "   run: npm test", "", "Risks:", "- Shared file", "", "Rollback: git restore src/theme.ts"].join("\n");
const planCard = { question: `Review this plan. Nothing has been changed yet.\n\n${PLAN_TEXT}`, header: "Plan", multiSelect: false, kind: "plan", detail: { type: "text", text: PLAN_TEXT }, options: [{ id: "run_manual", label: "Run in Manual", tone: "primary" }, { id: "revise", label: "Revise" }] };
const longDiff = ["--- a/src/a.ts", "+++ b/src/a.ts", "@@ -1,60 +1,60 @@", ...Array.from({ length: 60 }, (_, i) => `-const old${i} = ${i};\n+const next${i} = ${i + 1};`)].join("\n");
const permCard = { question: "Allow edit_file on src/a.ts?", header: "Permission", multiSelect: false, kind: "approval", tool: "edit_file", target: "src/a.ts", reason: "Perubahan panjang", summary: "Edit src/a.ts", detail: { type: "diff", text: longDiff }, options: [{ id: "approve", label: "Allow once", tone: "primary" }, { id: "approve_session", label: "Allow for session" }, { id: "deny", label: "Deny", tone: "danger" }] };

async function installMock() {
  await ev(`(() => {
    if (window.__mocked) return;
    window.__mocked = true;
    window.__sent = 0; window.__todoFetches = 0; window.__ctl = null;
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (/\\/todo(\\?|$)/.test(url)) window.__todoFetches++;
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      window.__sent++;
      const enc = new TextEncoder();
      const body = new ReadableStream({ start(c) { window.__ctl = c; c.enqueue(enc.encode("data: " + JSON.stringify({ type: "status", stage: "thinking", conversation_id: null }) + "\\n\\n")); } });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
    window.__push = (frame) => window.__ctl.enqueue(new TextEncoder().encode("data: " + JSON.stringify(frame) + "\\n\\n"));
  })()`);
}
/** Menunggu stream tiruan terpasang (controller ada) sebelum mengirim frame; tanpa jeda tetap. */
const push = async (frame) => {
  if (!(await waitFor(() => ev(`!!window.__ctl`), 20_000))) throw new Error(`stream tiruan tidak terpasang (window.__ctl null) untuk frame ${frame.type}`);
  return ev(`window.__push(${JSON.stringify(frame)})`);
};

/** #/chat memulihkan percakapan terakhir (seed punya kartu tanya terbuka yang mengunci composer): mulai percakapan baru (Ctrl+Shift+O). */
async function newChat() {
  for (let i = 0; i < 3; i++) {
    await key("O", { ctrl: true, shift: true, code: "KeyO", vk: 79 });
    await sleep(700);
    if (await ev(`!document.querySelector("[data-chat-column] [id^=msg-]")`)) return;
  }
}

const code = Array.from({ length: 14 }, (_, i) => `Write-Host "line ${i + 1}" -ForegroundColor Green`).join("\n");
const card = { question: "Allow run_code?", header: "Permission", multiSelect: false, kind: "approval", tool: "run_code", target: "run", reason: "Runs a script.", summary: "Run code", detail: { type: "code", text: code }, options: [{ id: "approve", label: "Allow once", tone: "primary" }, { id: "approve_session", label: "Allow for this chat" }, { id: "deny", label: "Deny", tone: "danger" }] };
const FIND = `(() => { const p = document.querySelector("[data-question-card] [data-detail]"); return p && [...p.querySelectorAll("*")].find((e) => e.scrollHeight > e.clientHeight + 2 && /auto|scroll/.test(getComputedStyle(e).overflowY)); })()`;
async function suite(theme) {
  console.log(`\n== ${theme} ==`);
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  if (!(await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`), 40_000))) throw new Error("composer tidak muncul");
  await sleep(900);
  await newChat();
  await installMock();
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 20_000);
  await click(`document.querySelector("[data-composer-input]")`);
  await page.send("Input.insertText", { text: "jalankan kode" });
  for (let tries = 0; tries < 5 && (await ev(`window.__sent`)) === 0; tries++) {
    await key("Enter", { code: "Enter", vk: 13, text: String.fromCharCode(13) });
    if (await waitFor(() => ev(`window.__sent >= 1`), 5000)) break;
    await shot(`${theme}-0-kirim`);
    await click(`document.querySelector("[data-composer-input]")`);
  }
  check("pesan terkirim", Boolean(await waitFor(() => ev(`window.__sent === 1 && !!window.__ctl`), 20_000)));
  await push({ type: "ask_user_question", pending_id: "p-run", conversation_id: null, questions: [card] });
  check("kartu izin tampil", Boolean(await waitFor(() => ev(`!!document.querySelector("[data-question-card] [data-detail]")`), 5000)));
  const gradient = `(() => { const p = document.querySelector("[data-question-card] [data-detail]"); return [...p.querySelectorAll("div")].filter((e) => /gradient/.test(getComputedStyle(e).backgroundImage)).length; })()`;
  check("bisa digulir (maks 128 px)", Boolean(await ev(`!!(${FIND})`)), JSON.stringify(await ev(`(() => { const e = ${FIND}; return e && { ch: e.clientHeight, sh: e.scrollHeight }; })()`)));
  check("tanpa elemen gradien", (await ev(gradient)) === 0);
  await shot(`${theme}-1-atas`);
  await ev(`(() => { const e = ${FIND}; e.scrollTop = (e.scrollHeight - e.clientHeight) / 2; })()`);
  await sleep(300);
  check("tengah: tanpa gradien", (await ev(gradient)) === 0);
  await shot(`${theme}-2-tengah`);
  await ev(`(() => { const e = ${FIND}; e.scrollTop = e.scrollHeight; })()`);
  await sleep(300);
  check("bawah: tanpa gradien", (await ev(gradient)) === 0);
  await shot(`${theme}-3-bawah`);
  await ev(`(() => { try { window.__ctl?.close(); } catch { /* sudah ditutup */ } })()`);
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
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
