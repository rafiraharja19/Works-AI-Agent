/**
 * Uji interaksi 14b-L L3.12 (pembuat aturan izin) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA.
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   node test/l3-12-cari-webhooks-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l3-12-"));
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
const shot = async (name) => writeFileSync(join(outDir, `l3-12-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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



const outDirDocs = join(repoRoot, "docs", "status", "uji-14b-l", "l3-12");
mkdirSync(outDirDocs, { recursive: true });
const docShot = async (name) => writeFileSync(join(outDirDocs, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function reloadTo(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1500);
}
const api = (method, path, json) => ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: ${JSON.stringify(json === undefined ? null : JSON.stringify(json))} }); return r.status; })()`);

const text = () => ev(`document.body.innerText`);
const sel = (label) => `document.querySelector('button[role=combobox][aria-label=${JSON.stringify(label)}]')`;
const radio = (name) => `[...document.querySelectorAll('[role=radio]')].find((r) => r.textContent.trim() === ${JSON.stringify(name)} && r.closest('[aria-label="Rule action"]'))`;
const option = (name) => `[...document.querySelectorAll('[role=option]')].find((o) => o.textContent.trim() === ${JSON.stringify(name)})`;
const setInput = async (id, value) => {
  await ev(`(() => { const el = document.getElementById(${JSON.stringify(id)}); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await sleep(200);
};

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`localStorage.setItem("works.developerMode", "0")`);
  await reloadTo("#/settings?section=approvals");
  check(`${theme}: formulir Match tampil`, !!(await waitFor(() => ev(`!!(${sel("Match")})`), 15_000)));
  check(`${theme}: tanpa kolom "Pattern" mentah di mode biasa`, !(await ev(`[...document.querySelectorAll("label")].some((l) => l.textContent.trim() === "Pattern")`)));
  await ev(`${sel("Match")}.scrollIntoView({ block: "center" })`);
  await click(radio("Deny"));
  await click(sel("Match"));
  check(`${theme}: Deny menawarkan contains, tanpa Regular expression`, !!(await waitFor(() => ev(`!!(${option("Command contains")}) && !(${option("Regular expression")})`), 5_000)));
  await click(option("Command contains"));
  await setInput("rule-pattern", "rm -rf /");
  await docShot(`${theme}-form`);
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Add rule")`);
  check(`${theme}: aturan tampil sebagai kalimat`, !!(await waitFor(() => ev(`document.body.innerText.includes("Command contains rm -rf /")`), 10_000)));
  await docShot(`${theme}-daftar`);
  await click(radio("Allow"));
  await click(sel("Match"));
  check(`${theme}: Allow tidak menawarkan contains`, !!(await waitFor(() => ev(`!!(${option("Command starts with")}) && !(${option("Command contains")})`), 5_000)));
  await key("Escape", { code: "Escape", vk: 27 });
  await ev(`localStorage.setItem("works.developerMode", "1")`);
  await reloadTo("#/settings?section=approvals");
  await waitFor(() => ev(`!!(${sel("Match")})`), 15_000);
  await ev(`${sel("Match")}.scrollIntoView({ block: "center" })`);
  await click(sel("Match"));
  check(`${theme}: Developer mode menawarkan Regular expression`, !!(await waitFor(() => ev(`!!(${option("Regular expression")})`), 5_000)));
  await key("Escape", { code: "Escape", vk: 27 });
  check(`${theme}: Developer mode menampilkan regex hasil`, (await text()).includes("rm -rf /"));
  await ev(`localStorage.setItem("works.developerMode", "0")`);
  await ev(`fetch(window.works.apiBase + "/api/approval-policy", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json()).then((p) => Promise.all(p.rules.map((r) => fetch(window.works.apiBase + "/api/approval-rules/" + r.id, { method: "DELETE", headers: { Authorization: "Bearer " + window.works.token } }))))`);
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
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
