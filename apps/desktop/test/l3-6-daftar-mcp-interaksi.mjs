/**
 * Uji interaksi 14b-L L3.6 (daftar MCP ringkas + filter + dialog rincian) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA.
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   node test/l3-6-daftar-mcp-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";
import { option, trigger } from "./select.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-l3-6-"));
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
const shot = async (name) => writeFileSync(join(outDir, `l3-6-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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



const outDirDocs = join(repoRoot, "docs", "status", "uji-14b-l", "l3-6");
mkdirSync(outDirDocs, { recursive: true });
const docShot = async (name) => writeFileSync(join(outDirDocs, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function reloadTo(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1500);
}
const api = (method, path, json) => ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: ${JSON.stringify(json === undefined ? null : JSON.stringify(json))} }); return r.status; })()`);

const BASE = { transport: "http", command: null, args: [], cwd: null, url: "https://example.test/mcp", env_refs: {}, trust: "ask", status: "approved", auth: "none", oauth: null, reapproval: 0 };
const SERVERS = [
  { ...BASE, id: "filesystem", runtime: { connected: true, tools: new Array(14).fill(0) } },
  { ...BASE, id: "github", runtime: { connected: true, tools: new Array(41).fill(0) } },
  { ...BASE, id: "google-drive", auth: "oauth", oauth: { signed_in: false, waiting: false, authorization_url: null }, runtime: { connected: false, needs_sign_in: true, error: "needs_sign_in" } },
  { ...BASE, id: "brave-search", transport: "stdio", command: "npx", args: ["-y", "brave-mcp@1.0.0"], url: null, runtime: { connected: false, tools: [], error: "Could not start: BRAVE_API_KEY is missing." }, manifest: { transport: "stdio", command_line: "npx -y brave-mcp@1.0.0", package: "brave-mcp@1.0.0", pinned_version: "1.0.0", trust: "ask", env: [{ name: "BRAVE_API_KEY", ref: "secret:x", set: false, per_server: true }], warnings: [], catalog: null } },
  { ...BASE, id: "notion", auth: "oauth", oauth: { signed_in: false, waiting: false, authorization_url: null }, runtime: { connected: false, needs_sign_in: true, error: "needs_sign_in" } },
  { ...BASE, id: "sentry", status: "pending", runtime: null },
  { ...BASE, id: "memory", runtime: { connected: true, tools: new Array(9).fill(0) } },
  { ...BASE, id: "changed-tools", reapproval: 1, runtime: { connected: false, tools: [], error: "tools_changed" } },
];

/** GET /api/mcp/servers diganti data contoh (jangan menjalankan server sungguhan). */
async function installMcpMock() {
  await ev(`(() => {
    const realFetch = window.fetch.bind(window);
    const data = { servers: ${JSON.stringify(SERVERS)} };
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.includes("/api/mcp/servers") && (!init || !init.method || init.method === "GET")) return Promise.resolve(new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } }));
      return realFetch(input, init);
    };
  })()`);
}
const rowIds = () => ev(`[...document.querySelectorAll("li")].filter((li) => li.querySelector('[aria-label="Configure"], button')).map((li) => li.firstElementChild?.firstElementChild?.nextElementSibling?.firstElementChild?.textContent).filter(Boolean)`);

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await reloadTo("#/settings?section=chat");
  await installMcpMock();
  await ev(`location.hash = "#/settings?section=access"`);
  const found = await waitFor(() => ev(`document.body.innerText.includes("brave-search")`), 15_000);
  check(`${theme}: daftar MCP tampil`, !!found);
  check(`${theme}: 8 baris, hitungan 8 of 8`, (await rowIds()).length === 8 && (await ev(`document.body.innerText.includes("8 of 8")`)));
  check(`${theme}: tanpa env/tool di baris`, await ev(`!document.body.innerText.includes("BRAVE_API_KEY") || document.body.innerText.includes("Could not start")`));
  await ev(`[...document.querySelectorAll("h2,h3,div")].find((e) => e.textContent.trim() === "MCP servers")?.scrollIntoView({ block: "start" })`);
  await sleep(400);
  await docShot(`${theme}-daftar`);
  for (const [name, expected] of [["Needs sign-in 2", ["google-drive", "notion"]], ["Error 2", ["brave-search", "changed-tools"]], ["Pending 1", ["sentry"]], ["Connected 3", ["filesystem", "github", "memory"]]]) {
    await click(trigger("Filter servers by status"));
    await sleep(250);
    const ok = await click(option(name));
    await sleep(250);
    const ids = await rowIds();
    check(`${theme}: filter ${name}`, ok && JSON.stringify(ids) === JSON.stringify(expected), JSON.stringify(ids));
    if (name === "Needs sign-in 2") await docShot(`${theme}-filter-signin`);
  }
  await click(trigger("Filter servers by status"));
  await sleep(250);
  await click(`[...document.querySelectorAll('[role=listbox] [role=option]')].find((e) => e.textContent.trim().startsWith("All"))`);
  await sleep(200);
  check(`${theme}: rincian terbuka di tempat dari baris Error`, await click(`[...document.querySelectorAll("li")].find((li) => li.textContent.includes("brave-search"))?.querySelectorAll("button")[0]`) && !!(await waitFor(() => ev(`!!document.querySelector('[role=region][aria-label="Settings for brave-search"]')`), 5000)));
  await sleep(500);
  const det = await ev(`document.querySelector('[role=region][aria-label="Settings for brave-search"]')?.innerText ?? ""`);
  check(`${theme}: rincian memuat env dan Delete`, /BRAVE_API_KEY/.test(det) && /Delete/.test(det), JSON.stringify(det.slice(0, 100)));
  check(`${theme}: tanpa dialog bersarang`, await ev(`![...document.querySelectorAll('[role=dialog]')].some((d) => d.querySelector('[role=region]') === null && d.innerText.includes("Configure brave"))`));
  const align = await ev(`(() => { const r = document.querySelector('[role=region][aria-label="Settings for brave-search"]'); const inputs = [...r.querySelectorAll("input")].map((i) => i.getBoundingClientRect()); const card = r.getBoundingClientRect(); const rm = [...r.querySelectorAll("button")].find((b) => b.textContent.trim() === "Remove")?.getBoundingClientRect(); return { n: inputs.length, sameLeft: inputs.every((i) => Math.abs(i.left - inputs[0].left) < 1), sameWidth: inputs.every((i) => Math.abs(i.width - inputs[0].width) < 1), fits: inputs.every((i) => i.right <= card.right - 8), rmRight: rm ? card.right - rm.right : null }; })()`);
  check(`${theme}: rincian tanpa kolom isian di kartu (isian pindah ke dialog Configure, access-section.tsx) dan muat dalam kartu`, align.n === 0 && align.fits, JSON.stringify(align));
  await ev(`document.querySelector('[role=region][aria-label="Settings for brave-search"]')?.scrollIntoView({ block: "center" })`);
  await sleep(300);
  await docShot(`${theme}-rincian`);
  await click(`[...document.querySelectorAll("li")].find((li) => li.textContent.includes("brave-search"))?.querySelectorAll("button")[0]`);
  check(`${theme}: klik lagi menutup rincian`, !!(await waitFor(() => ev(`!document.querySelector('[role=region][aria-label="Settings for brave-search"]')`), 5000)));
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
