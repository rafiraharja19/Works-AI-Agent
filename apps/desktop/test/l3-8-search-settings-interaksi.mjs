/**
 * Uji interaksi 14b-L L3.8 (Search settings: cari, pilih, sorot) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA.
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   node test/l3-8-tool-activity-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l3-8-"));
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
const shot = async (name) => writeFileSync(join(outDir, `l3-8-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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



const outDirDocs = join(repoRoot, "docs", "status", "uji-14b-l", "l3-8");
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
  await reloadTo("#/settings?section=appearance");
  const box = `document.querySelector('input[aria-label="Search settings"]')`;
  check(`${theme}: kolom Search settings tampil`, !!(await waitFor(() => ev(`!!${box}`), 15_000)));
  await click(box);
  await page.send("Input.insertText", { text: "tool" });
  const listed = await waitFor(() => ev(`document.querySelectorAll('[role=listbox][aria-label="Search results"] [role=option]').length > 1`), 15_000);
  check(`${theme}: hasil muncul`, !!listed);
  check(`${theme}: daftar pane diganti hasil`, await ev(`!document.querySelector('nav[aria-label="Settings panes"] ul')?.offsetParent`));
  check(`${theme}: teks cocok ditandai`, await ev(`!!document.querySelector('[role=option] mark')`));
  await sleep(300);
  await docShot(`${theme}-hasil`);
  await key("ArrowDown", { code: "ArrowDown", vk: 40 });
  check(`${theme}: panah memindah pilihan`, await ev(`document.querySelectorAll('[role=option]')[1]?.getAttribute("aria-selected") === "true"`));
  await key("ArrowUp", { code: "ArrowUp", vk: 38 });
  // Pilih "Tool activity" (Chat) lewat klik pada hasilnya.
  await click(`[...document.querySelectorAll('[role=option]')].find((o) => o.innerText.includes("Tool activity"))`);
  const jumped = await waitFor(() => ev(`location.hash.includes("section=chat")`), 10_000);
  check(`${theme}: pindah ke pane Chat`, !!jumped);
  await sleep(500);
  const lit = await ev(`(() => { const l = [...document.querySelectorAll("label")].find((x) => x.innerText.trim() === "Tool activity"); const row = l?.parentElement?.parentElement; return row ? { anim: row.getAnimations().length, bg: getComputedStyle(row).backgroundColor } : null; })()`);
  check(`${theme}: target disorot`, !!lit && (lit.anim > 0 || lit.bg !== "rgba(0, 0, 0, 0)"), JSON.stringify(lit));
  await docShot(`${theme}-sorot`);
  // Esc: kosongkan dulu, jendela tetap terbuka.
  await click(box);
  await page.send("Input.insertText", { text: "zz" });
  await sleep(200);
  check(`${theme}: tanpa hasil → pesan`, await ev(`document.body.innerText.includes("No results")`));
  await key("Escape", { code: "Escape", vk: 27 });
  await sleep(300);
  check(`${theme}: Esc mengosongkan, modal tetap`, await ev(`${box}?.value === "" && location.hash.includes("/settings")`));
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
