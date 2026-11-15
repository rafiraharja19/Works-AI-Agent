/**
 * Uji interaksi 14b-L L3.3 (kapabilitas model terstruktur + nama provider di Usage) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA.
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   node test/l3-3-tool-activity-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l3-3-"));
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
const shot = async (name) => writeFileSync(join(outDir, `l3-3-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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



const outDirDocs = join(repoRoot, "docs", "status", "uji-14b-l", "l3-3");
mkdirSync(outDirDocs, { recursive: true });
const docShot = async (name) => writeFileSync(join(outDirDocs, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function reloadTo(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1500);
}
const api = (method, path, json) => ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: ${JSON.stringify(json === undefined ? null : JSON.stringify(json))} }); return r.status; })()`);

/** GET /api/usage diganti data contoh (backend uji tak punya riwayat); provider/model nyata lewat backend. */
async function installUsageMock() {
  await ev(`(() => {
    const realFetch = window.fetch.bind(window);
    const row = (day, provider_id, model_id, requests, cost) => ({ day, provider_id, model_id, requests, input_tokens: requests * 1000, output_tokens: requests * 200, cached_tokens: 0, cache_write_tokens: 0, cost_usd: cost, priced: cost !== null, cache_hit_ratio: 0 });
    const rows = [row("2026-11-14", "demo-groq", "openai/gpt-oss-120b", 12, 0.0123), row("2026-11-14", "ghost-provider", "mystery-model", 3, null)];
    const data = { days: 7, from: "2026-11-08", to: "2026-11-14", rows, totals: { requests: 15, input_tokens: 15000, output_tokens: 3000, cached_tokens: 0, cache_write_tokens: 0, cost_usd: 0.0123, cost_complete: false, cache_hit_ratio: 0 }, learning: { day: "2026-11-14", used: 1, limit: 20 } };
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.includes("/api/usage")) return Promise.resolve(new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } }));
      return realFetch(input, init);
    };
  })()`);
}

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await reloadTo("#/settings?section=models");
  const found = await waitFor(() => ev(`!!document.querySelector('[role=group][aria-label="Capabilities"]')`), 15_000);
  check(`${theme}: daftar kapabilitas tampil`, !!found);
  const text = await ev(`document.querySelector('[role=group][aria-label="Capabilities"]')?.innerText ?? ""`);
  check(`${theme}: label dan nilai`, /Vision/.test(text) && /Max output/.test(text) && /8192/.test(text), JSON.stringify(text));
  check(`${theme}: Vision = Switch menyala, chip hilang`, await ev(`document.querySelector('[role=group][aria-label="Capabilities"] [role=switch]')?.getAttribute("aria-checked") === "true" && ![...document.querySelectorAll("button")].some((b) => b.hasAttribute("aria-pressed") && b.textContent.trim() === "Vision")`));
  check(`${theme}: teks bantuan tanpa Click to toggle`, await ev(`document.body.innerText.includes("What this model can do.") && !document.body.innerText.includes("Click to toggle")`));
  check(`${theme}: tanpa JSON mentah`, !/[{}]/.test(text));
  await ev(`document.querySelector('[role=group][aria-label="Capabilities"]')?.scrollIntoView({ block: "center" })`);
  await sleep(400);
  await docShot(`${theme}-kartu-model`);

  await reloadTo("#/settings?section=chat");
  await installUsageMock();
  await ev(`location.hash = "#/settings?section=usage"`);
  const shown = await waitFor(() => ev(`[...document.querySelectorAll("table td")].some((td) => td.innerText.includes("Demo Groq"))`), 15_000);
  check(`${theme}: Usage menampilkan nama provider`, !!shown);
  check(`${theme}: id hanya di tooltip`, await ev(`!!document.querySelector('[title="demo-groq"]') && ![...document.querySelectorAll("table td span")].some((s) => s.innerText === "demo-groq")`));
  check(`${theme}: id tak dikenal jadi cadangan`, await ev(`[...document.querySelectorAll("table td")].some((td) => td.innerText.includes("ghost-provider"))`));
  await sleep(500);
  await docShot(`${theme}-usage`);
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
  check("model uji dibuat", (await api("PUT", "/api/models/openai/gpt-oss-120b", { provider_id: "demo-groq", remote_name: null, capabilities: { max_output_tokens: 8192 }, input_usd_per_mtok: null, output_usd_per_mtok: null })) === 200);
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
