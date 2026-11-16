/**
 * Uji interaksi 14b-L L3.7a (cari daftar Approvals rules, Browser sites, Vault) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA.
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   node test/l3-7a-daftar-mcp-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l3-7a-"));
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
const shot = async (name) => writeFileSync(join(outDir, `l3-7a-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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



const outDirDocs = join(repoRoot, "docs", "status", "uji-14b-l", "l3-7a");
mkdirSync(outDirDocs, { recursive: true });
const docShot = async (name) => writeFileSync(join(outDirDocs, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function reloadTo(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1500);
}
const api = (method, path, json) => ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: ${JSON.stringify(json === undefined ? null : JSON.stringify(json))} }); return r.status; })()`);

const RULES = Array.from({ length: 12 }, (_, i) => ({ id: i + 1, created_at: "2026-10-24T00:00:00Z", action: i % 4 === 0 ? "deny" : "allow", tool: ["run_shell", "file", "mcp_call"][i % 3], pattern: `^rule-${i + 1}-${["git", "npm", "pytest"][i % 3]}`, note: "", enabled: true }));
const POLICY = { settings: { timeout_minutes: 10, smart_approval: false }, rules: RULES, blocklist: [], session_allowances: 0 };
const BROWSER = { enabled: true, sites: Array.from({ length: 12 }, (_, i) => `site${i + 1}.example.com`), mode: "works", profile_dir_name: "", running: true, installed: true, plugin_connected: true, port: 9333, session_sites: [], personal_available: true, extension: "not_used", extension_help: null, extension_token_set: false };
const VAULT = { entries: Array.from({ length: 12 }, (_, i) => ({ name: `entry-${i + 1}`, domain: `d${i + 1}.example.org`, created_at: "2026-10-26T01:00:00+00:00", updated_at: "2026-10-26T01:00:00+00:00", last_used_at: null })), limit: 50 };

async function installMock() {
  await ev(`(() => {
    const realFetch = window.fetch.bind(window);
    const mocks = { "/api/approval-policy": ${JSON.stringify(POLICY)}, "/api/browser": ${JSON.stringify(BROWSER)}, "/api/vault": ${JSON.stringify(VAULT)} };
    window.fetch = (input, init) => {
      const url = new URL(typeof input === "string" ? input : input.url, location.href).pathname;
      if (url in mocks && (!init || !init.method || init.method === "GET")) return Promise.resolve(new Response(JSON.stringify(mocks[url]), { status: 200, headers: { "Content-Type": "application/json" } }));
      return realFetch(input, init);
    };
  })()`);
}
const type = async (label, text) => {
  await ev(`(() => { const el = document.querySelector('input[aria-label=${JSON.stringify(label)}]'); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(el, ${JSON.stringify(text)}); el.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await sleep(250);
};
const status = (label) => ev(`document.querySelector('input[aria-label=${JSON.stringify(label)}]')?.closest('[role=search]')?.querySelector('[role=status]')?.textContent ?? null`);
const noResults = () => ev(`[...document.querySelectorAll("p")].some((p) => p.textContent.trim() === "No results")`);

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.developerMode", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`); // pola mentah aturan hanya tampil di Developer mode (approvals-section.tsx)
  for (const [section, label, query, hit, miss, expected] of [
    ["approvals", "Search rules", "pytest", "^rule-3-pytest", "^rule-1-git", "4 of 12"],
    ["browser", "Search sites", "site12", "site12.example.com", "site1.example.com", "1 of 12"],
    ["browser", "Search vault", "entry-7", "entry-7", "entry-1", "1 of 12"],
  ]) {
    await reloadTo("#/settings?section=chat");
    await installMock();
    await ev(`location.hash = "#/settings?section=${section}"`);
    check(`${theme}: ${label} tampil (>10 baris)`, !!(await waitFor(() => ev(`!!document.querySelector('input[aria-label=${JSON.stringify(label)}]')`), 15_000)));
    check(`${theme}: ${label} hitungan awal 12 of 12`, (await status(label)) === "12 of 12", String(await status(label)));
    await ev(`document.querySelector('input[aria-label=${JSON.stringify(label)}]')?.scrollIntoView({ block: "center" })`);
    await type(label, query);
    check(`${theme}: ${label} "${query}" menyaring`, (await status(label)) === expected && (await ev(`document.body.innerText.includes(${JSON.stringify(hit)})`)) && !(await ev(`document.body.innerText.includes(${JSON.stringify(miss)})`)), String(await status(label)));
    await docShot(`${theme}-${label.replace("Search ", "")}`);
    await type(label, "zzzz");
    check(`${theme}: ${label} tanpa hasil`, await noResults());
  }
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
