/**
 * Uji 14b-L revisi 3c C (R1) di Electron nyata lewat CDP, terang dan gelap, 1280: "Send to main chat" di jendela OS side chat
 * mengisi composer utama tanpa mengirim; teks lama dipertahankan; menutup jendela saja tidak meneruskan apa pun. Data SEMENTARA (seed audit).
 *
 *   node test/revisi-3c-c-send-to-main-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-r3cc-"));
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
const outDir = join(repoRoot, "docs", "status", "uji-14b-l", "revisi-3c-c");
mkdirSync(outDir, { recursive: true });
let page;
let win;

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
const wev = (expression) => win.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `r1-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const wshot = async (name) => writeFileSync(join(outDir, `r1-${name}.png`), Buffer.from((await win.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function key(keyName, { ctrl = false, code = keyName, vk = 0 } = {}) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
const ctrlSemicolon = () => key(";", { ctrl: true, code: "Semicolon", vk: 186 });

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

const TABS = `document.querySelectorAll("[data-side-chat-tab]").length`;
const TRIGGER = `document.querySelector('[data-side-chat] [aria-label="Side Chat layout"]')`;
const frames = async () => {
  for (let i = 0; i < 8; i++) {
    await page.send("Page.captureScreenshot", { format: "jpeg", quality: 5 });
    await sleep(60);
  }
};
const openMenu = async () => {
  await frames();
  await click(TRIGGER);
  return Boolean(await waitFor(() => ev(`!!document.querySelector('[role=menu]')`), 3000));
};
const windowOpen = async () => Boolean(await connectPage(port, { urlIncludes: "side-chat-window" }).catch(() => null));

const MAIN_INPUT = `document.querySelector("[data-composer-input]")`;
const mainValue = () => ev(`(${MAIN_INPUT}?.value ?? ${MAIN_INPUT}?.innerText) ?? ""`);
const ANSWER = "Jawaban bot untuk diteruskan ke chat utama.";

async function installWindowMock() {
  await wev(`(() => {
    if (window.__mocked) return;
    window.__mocked = true;
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      const enc = new TextEncoder();
      const frames = [{ type: "token", text: ${JSON.stringify(ANSWER)} }, { type: "done", message: ${JSON.stringify(ANSWER)} }];
      const body = new ReadableStream({ start(c) { for (const f of frames) c.enqueue(enc.encode("data: " + JSON.stringify(f) + "\\n\\n")); c.close(); } });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
  })()`);
}

async function openWindow() {
  await ctrlSemicolon();
  await waitFor(() => ev(`${TABS} >= 1`));
  if (!(await openMenu())) return false;
  await click(`[...document.querySelectorAll('[role=menuitem]')].find((el) => el.textContent.trim() === "Open in window")`);
  win = await waitFor(async () => connectPage(port, { urlIncludes: "side-chat-window" }), 15_000);
  if (!win) return false;
  await win.send("Page.enable");
  await win.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await waitFor(() => wev(`!!document.querySelector("[data-side-chat-window]") && document.querySelectorAll("textarea,[contenteditable=true]").length > 0`));
  await sleep(600);
  await installWindowMock();
  return true;
}

async function askInWindow(text) {
  await wev(`document.querySelector('textarea,[contenteditable=true]').focus()`);
  await win.send("Input.insertText", { text });
  await win.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: String.fromCharCode(13) });
  await win.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  return Boolean(await waitFor(() => wev(`document.body.innerText.includes(${JSON.stringify(ANSWER)}) && !!document.querySelector('[aria-label*="main chat" i]')`), 10_000));
}

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  for (const theme of ["light", "dark"]) {
    console.log(`\n== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.removeItem("works.sideChat.layout"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Side chat · 3 tab")?.id; })()`);
    await ev(`location.hash = "#/chat?c=${id}"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
    await sleep(1500);

    // 1) composer utama kosong: teks jawaban masuk, tidak terkirim
    check("jendela OS terbuka", await openWindow());
    check("jawaban bot dengan tombol Send to main chat tampil di jendela", await askInWindow("tanya dari jendela"));
    await wshot(`${theme}-1-jendela-jawaban`);
    const messagesBefore = await ev(`document.querySelectorAll("[data-chat-column] [data-message-time]").length`);
    await wev(`[...document.querySelectorAll('[aria-label*="main chat" i]')].at(-1).click()`);
    check("composer utama terisi teks jawaban", Boolean(await waitFor(async () => (await mainValue()).includes(ANSWER), 8_000)), JSON.stringify((await mainValue()).slice(0, 60)));
    check("composer utama hanya berisi teks itu (kosong sebelumnya)", (await mainValue()).trim() === ANSWER);
    await sleep(800);
    check("tidak terkirim otomatis (jumlah pesan utama sama)", (await ev(`document.querySelectorAll("[data-chat-column] [data-message-time]").length`)) === messagesBefore);
    check("jendela OS tertutup", Boolean(await waitFor(async () => !(await windowOpen()), 8_000)));
    check("tab kembali ke panel", Boolean(await waitFor(() => ev(`${TABS} === 3`), 8_000)));
    check("rute utama /chat", (await ev(`location.hash`)).includes("/chat"));
    await shot(`${theme}-2-utama-terisi`);
    win = null;

    // 2) composer utama sudah berisi teks: tidak ditimpa, teks baru ditambahkan setelah baris kosong
    await ev(`${MAIN_INPUT}.focus()`);
    await ev(`(() => { const el = ${MAIN_INPUT}; if ("value" in el) { el.select(); } else { document.getSelection().selectAllChildren(el); } })()`);
    await page.send("Input.insertText", { text: "draf lama saya" });
    check("composer utama berisi draf lama", (await mainValue()).trim() === "draf lama saya", JSON.stringify(await mainValue()));
    check("jendela OS terbuka lagi", await openWindow());
    check("jawaban bot tampil lagi", await askInWindow("tanya kedua"));
    await wev(`[...document.querySelectorAll('[aria-label*="main chat" i]')].at(-1).click()`);
    const merged = await waitFor(async () => {
      const v = await mainValue();
      return v.includes(ANSWER) ? v : null;
    }, 8_000);
    check("draf lama dipertahankan", Boolean(merged) && merged.startsWith("draf lama saya"), JSON.stringify(String(merged).slice(0, 80)));
    check("teks baru ditambahkan setelah baris kosong", Boolean(merged) && merged.replace(/\r/g, "").includes(`draf lama saya\n\n${ANSWER}`), JSON.stringify(merged));
    await sleep(500);
    await shot(`${theme}-3-utama-ditambah`);
    await waitFor(async () => !(await windowOpen()), 8_000);
    win = null;

    // 3) menutup jendela saja tidak meneruskan teks
    await ev(`${MAIN_INPUT}.focus()`);
    await ev(`(() => { const el = ${MAIN_INPUT}; if ("value" in el) { el.select(); } else { document.getSelection().selectAllChildren(el); } })()`);
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Delete", code: "Delete", windowsVirtualKeyCode: 46 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Delete", code: "Delete", windowsVirtualKeyCode: 46 });
    check("composer utama dikosongkan", (await mainValue()).trim() === "", JSON.stringify(await mainValue()));
    check("jendela OS terbuka (3)", await openWindow());
    check("jawaban bot tampil (3)", await askInWindow("tanya ketiga"));
    await wev(`window.close()`);
    check("tab kembali ke panel setelah tutup jendela", Boolean(await waitFor(() => ev(`${TABS} === 3`), 8_000)));
    await sleep(600);
    check("tutup jendela saja tidak mengisi composer", (await mainValue()).trim() === "", JSON.stringify(await mainValue()));
    win = null;
  }
} catch (error) {
  check("uji berjalan sampai selesai", false, String(error?.stack ?? error));
} finally {
  page?.close?.();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
