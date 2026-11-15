/**
 * Uji interaksi 14b-L L3.11 (urutan model: ReorderList + Combobox, "No price set" bisa diklik, Order by cost di menu) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA.
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   node test/l3-11-urutan-model-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l3-11-"));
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
const shot = async (name) => writeFileSync(join(outDir, `l3-11-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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



const outDirDocs = join(repoRoot, "docs", "status", "uji-14b-l", "l3-11");
mkdirSync(outDirDocs, { recursive: true });
const docShot = async (name) => writeFileSync(join(outDirDocs, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function reloadTo(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1500);
}
const api = (method, path, json) => ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: ${JSON.stringify(json === undefined ? null : JSON.stringify(json))} }); return r.status; })()`);

const roleOrder = () => ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + "/api/roles", { headers: { Authorization: "Bearer " + c.token } }); return (await r.json()).roles.agent_step; })()`);
const names = () => ev(`[...document.querySelectorAll('ul[aria-label="Models for agent_step"] li span.break-all')].map((n) => n.textContent)`);
const arrowDown = () => key("ArrowDown", { code: "ArrowDown", vk: 40 });
const space = () => key(" ", { code: "Space", vk: 32, text: " " });

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  check(`${theme}: urutan awal disetel`, (await api("PUT", "/api/roles/agent_step", { models: ["big", "small", "mystery"] })) === 200);
  await reloadTo("#/settings?section=models");
  await waitFor(() => ev(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Fallbacks")`), 15_000);
  await click(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Fallbacks")`);
  check(`${theme}: ReorderList tampil`, !!(await waitFor(() => names().then((n) => n?.length === 3))), JSON.stringify(await names()));
  check(`${theme}: tanpa tombol Order by cost / Save order / Move up`, await ev(`![...document.querySelectorAll("button")].some((b) => /^(Order by cost|Save order)$/.test(b.textContent.trim()) || /^Move /.test(b.getAttribute("aria-label") ?? ""))`));
  await ev(`document.querySelector('ul[aria-label="Models for agent_step"]')?.scrollIntoView({ block: "center" })`);
  await sleep(400);
  await docShot(`${theme}-urutan`);

  // keyboard: fokus pegangan "big", Space, ArrowDown, Space
  await ev(`document.querySelector('button[aria-label="Reorder big"]').focus()`);
  await space();
  await arrowDown();
  await space();
  const saved = await waitFor(async () => JSON.stringify(await roleOrder()) === JSON.stringify(["small", "big", "mystery"]));
  check(`${theme}: reorder keyboard tersimpan otomatis`, !!saved, JSON.stringify(await roleOrder()));

  // drag pegangan "mystery" ke atas dua baris
  await drag(`document.querySelector('button[aria-label="Reorder mystery"]')`, 0, -90);
  const dragged = await waitFor(async () => (await roleOrder())[0] === "mystery");
  check(`${theme}: seret pegangan mengubah urutan`, !!dragged, JSON.stringify(await roleOrder()));

  // Order by cost di menu ⋯
  check(`${theme}: Add a model = Combobox`, await ev(`!!document.querySelector('[role=combobox][aria-label="Add a model to agent_step"]')`));
  await click(`document.querySelector('button[aria-label="More actions for agent_step"]')`);
  await waitFor(() => ev(`!!document.querySelector('[role=menuitem]')`));
  await sleep(300);
  await docShot(`${theme}-menu`);
  await click(`[...document.querySelectorAll('[role=menuitem]')].find((i) => i.textContent.trim() === "Order by cost")`);
  const byCost = await waitFor(async () => JSON.stringify(await roleOrder()) === JSON.stringify(["small", "big", "mystery"]));
  check(`${theme}: Order by cost mengurutkan dan menyimpan`, !!byCost, JSON.stringify(await roleOrder()));

  // No price set -> form model
  await sleep(500);
  const clicked = await click(`document.querySelector('button[aria-label="Set a price for mystery"]')`);
  check(`${theme}: No price set bisa diklik`, clicked);
  const form = await waitFor(() => ev(`document.querySelector('input[aria-label="Model ID"]')?.value === "mystery" && !!document.querySelector('input[aria-label="USD / M input tokens"]')`));
  check(`${theme}: form model terbuka untuk mengisi harga`, !!form);
  await ev(`document.querySelector('input[aria-label="Model ID"]')?.scrollIntoView({ block: "center" })`);
  await sleep(400);
  await docShot(`${theme}-harga`);
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  check("provider uji dibuat", (await api("PUT", "/api/providers/demo-groq", { kind: "openai_compat", name: "Demo Groq", base_url: "https://api.groq.com/openai/v1", api_key_ref: "env:DEMO_GROQ_KEY", enabled: true, daily_request_limit: null })) === 200);
  for (const [id, i, o] of [["big", 3, 15], ["small", 0.15, 0.6], ["mystery", null, null]]) check(`model ${id} dibuat`, (await api("PUT", `/api/models/${id}`, { provider_id: "demo-groq", remote_name: null, capabilities: {}, input_usd_per_mtok: i, output_usd_per_mtok: o })) === 200);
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
