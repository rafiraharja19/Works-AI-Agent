/**
 * Uji interaksi 14b-L L3.14 (navigasi pane panjang) di Electron nyata lewat CDP, terang dan gelap. Data seed SEMENTARA.
 * Backend tanpa penyedia AI tidak bisa menjawab, jadi hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman;
 * simpan/muat tab (`/side-chats`) tetap lewat backend sungguhan.
 *
 *   node test/l3-14-cari-webhooks-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-l3-14-"));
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
const shot = async (name) => writeFileSync(join(outDir, `l3-14-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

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



const outDirDocs = join(repoRoot, "docs", "status", "uji-14b-l", "l3-14");
mkdirSync(outDirDocs, { recursive: true });
const docShot = async (name) => writeFileSync(join(outDirDocs, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function reloadTo(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1500);
}
const api = (method, path, json) => ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: ${JSON.stringify(json === undefined ? null : JSON.stringify(json))} }); return r.status; })()`);

const navTitles = () => ev(`[...document.querySelectorAll('nav[aria-label="On this pane"] button')].map((b) => b.textContent.trim())`);

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  for (const pane of ["models", "access", "subagents"]) {
    await reloadTo(`#/settings?section=${pane}`);
    check(`${theme}: ${pane} navigasi tampil`, !!(await waitFor(() => ev(`!!document.querySelector('nav[aria-label="On this pane"]')`), 15_000)), JSON.stringify(await navTitles()));
    const titles = (await navTitles()) ?? [];
    const last = titles[titles.length - 1];
    check(`${theme}: ${pane} >= 3 tombol`, titles.length >= 3);
    const before = await ev(`document.querySelector('.overflow-y-auto.bg-grouped').scrollTop`);
    await click(`[...document.querySelectorAll('nav[aria-label="On this pane"] button')].at(-1)`);
    await sleep(900);
    const after = await ev(`document.querySelector('.overflow-y-auto.bg-grouped').scrollTop`);
    const top = await ev(`(() => { const h = [...document.querySelectorAll("section > header > h2")].find((e) => e.textContent.trim() === ${JSON.stringify(last)}); const body = document.querySelector('.overflow-y-auto.bg-grouped').getBoundingClientRect(); return h ? h.getBoundingClientRect().top - body.top : null; })()`);
    check(`${theme}: ${pane} klik "${last}" menggulir kartu ke atas (atau ke dasar bila pendek)`, top !== null && top >= 0 && (top < 120 || (await ev(`(() => { const b = document.querySelector(".overflow-y-auto.bg-grouped"); return b.scrollTop + b.clientHeight >= b.scrollHeight - 2; })()`))), `scroll ${before}->${after}, top ${top}`);
    await docShot(`${theme}-${pane}`);
  }
  await reloadTo("#/settings?section=access");
  check(`${theme}: Read only netral (bukan hijau)`, await ev(`(() => { const b = [...document.querySelectorAll("span")].find((e) => e.textContent.trim() === "Read only" && e.className.includes("rounded-full")); return b ? !b.className.includes("success") && !b.className.includes("green") : "tidak ada baris Read only"; })()`));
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
