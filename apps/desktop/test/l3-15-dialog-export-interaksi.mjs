/**
 * Uji interaksi 14b-L L3.15 (dialog Export percakapan dari menu ⋯) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA.
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   node test/l3-15-dialog-export-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l3-15-"));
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
const shot = async (name) => writeFileSync(join(outDir, `l3-15-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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




const outDirDocs = join(repoRoot, "docs", "status", "uji-14b-l", "l3-15");
mkdirSync(outDirDocs, { recursive: true });
const docShot = async (name) => writeFileSync(join(outDirDocs, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const exportDir = mkdtempSync(join(tmpdir(), "works-l3-15-export-"));

async function reloadTo(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1500);
}
const apiCall = (method, path, json) => ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: ${JSON.stringify(json === undefined ? null : JSON.stringify(json))} }); return r.status === 204 ? {} : await r.json(); })()`);
const buttonByText = (re) => `[...document.querySelectorAll("button")].find((b) => ${re}.test(b.textContent.trim() || b.getAttribute("aria-label") || ""))`;

let conv;
async function suite(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await reloadTo(`#/chat?c=${conv.id}`);
  check(`${theme}: percakapan terbuka`, !!(await waitFor(() => ev(`!!document.querySelector('[aria-label="More actions"]')`), 20_000)));
  await ev(`(() => { window.__blobs = []; const o = URL.createObjectURL.bind(URL); URL.createObjectURL = (b) => { window.__blobs.push(b); return o(b); }; })()`);
  check(`${theme}: menu ⋯ terbuka`, await click(`document.querySelector('[aria-label="More actions"]')`) && !!(await waitFor(() => ev(`!!document.querySelector('[role=menuitem]')`), 5000)));
  check(`${theme}: klik Export`, await click(`[...document.querySelectorAll('[role=menuitem]')].find((m) => m.textContent.trim() === "Export")`));
  check(`${theme}: dialog Export, lebar 480`, !!(await waitFor(() => ev(`Math.round(document.querySelector('[role=dialog]')?.getBoundingClientRect().width ?? 0) === 480`), 8000)), String(await ev(`document.querySelector('[role=dialog]')?.getBoundingClientRect().width`)));
  await waitFor(() => ev(`/All messages \(\d+\)/.test(document.querySelector('[role=dialog]')?.innerText ?? "")`), 8000);
  const text = await ev(`document.querySelector('[role=dialog]').innerText`);
  check(`${theme}: format Markdown, PDF (desktop), dan HTML`, /Markdown/.test(text) && /HTML/.test(text) && /PDF/.test(text));
  check(`${theme}: opsi chapters aktif`, await ev(`(() => { const c = [...document.querySelectorAll('[role=dialog] input[type=checkbox]')][0]; return !!c && !c.disabled && c.checked; })()`));
  await docShot(`${theme}-dialog`);
  check(`${theme}: rentang memunculkan dua kolom`, await click(`document.querySelector('[role=dialog] [role=radio][aria-label="Selected range"]')`) && !!(await waitFor(() => ev(`document.querySelectorAll('[role=dialog] input[type=number]').length === 2`), 3000)));
  await docShot(`${theme}-rentang`);
  await click(`document.querySelector('[role=dialog] [role=radio][aria-label="All messages (${conv.total})"]') || document.querySelector('[role=dialog] [role=radio]:last-of-type')`);
  await click(`document.querySelector('[role=dialog] [role=radio][aria-label^="All messages"]')`);
  check(`${theme}: Download menutup dialog dan membuat .md`, (await click(`${buttonByText("/^Download$/")}`)) && !!(await waitFor(() => ev(`window.__blobs.length > 0 && !document.querySelector('[role=dialog]')`), 8000)));
  const md = await ev(`window.__blobs[0]?.text()`);
  writeFileSync(join(exportDir, `${theme}.md`), md ?? "");
  check(`${theme}: Markdown berjudul, heading chapter "${conv.chapter}"`, typeof md === "string" && md.startsWith("# ") && md.includes(`## ${conv.chapter}`), String(md).slice(0, 80));
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  const list = await apiCall("GET", "/api/conversations?limit=100");
  let found = null;
  for (const c of list.conversations) {
    const m = (await apiCall("GET", `/api/conversations/${c.id}/messages`)).messages;
    const bot = m.find((x, i) => i > 0 && (x.role === "assistant" || x.role === "bot"));
    if (bot) { found = { id: c.id, total: m.length, bot: bot.id }; break; }
  }
  if (!found) throw new Error("seed tanpa percakapan berisi jawaban");
  found.chapter = "Bab uji ekspor";
  await apiCall("PUT", `/api/messages/${found.bot}/chapter`, { title: found.chapter });
  conv = found;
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
