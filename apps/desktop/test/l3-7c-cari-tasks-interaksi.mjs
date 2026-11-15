/**
 * Uji Tasks segmen + Activity (L3.7c) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1280x800.
 *   node test/l3-7c-tasks-activity-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const dataDir = mkdtempSync(join(tmpdir(), "works-l37c-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, "--demo"], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = join(repoRoot, "docs", "status", "uji-14b-l", "l3-7c");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (e) => page.evaluate(e);
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(k, { ctrl = false, shift = false, code = k, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: k, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: k, code, windowsVirtualKeyCode: vk });
}
const api = (method, path, json) => ev(`(async () => { const c = window.works; const r = await fetch(c.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { Authorization: "Bearer " + c.token, "Content-Type": "application/json" }, body: ${JSON.stringify(json === undefined ? null : JSON.stringify(json))} }); return r.status === 204 ? {} : await r.json(); })()`);
const centerOf = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await centerOf(sel);
  if (!c) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: c.x, y: c.y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: c.x, y: c.y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: c.x, y: c.y, button: "left", buttons: 0, clickCount: 1 });
  return true;
}
const btn = (re) => `[...document.querySelectorAll("button")].find((b) => ${re}.test(b.textContent.trim() || b.getAttribute("aria-label") || ""))`;
let seeded = false;
const countText = () => ev(`[...document.querySelectorAll('[role=status]')].map((e) => e.textContent.trim()).find((x) => x.includes(' of ') && x.length < 12) ?? ''`);
const typeInto = async (label, text) => {
  await waitFor(() => ev(`!!document.querySelector('input[aria-label="${label}"]')`), 10_000);
  await ev(`(() => { const i = document.querySelector('input[aria-label="${label}"]'); i.focus(); i.select(); })()`);
  await page.send("Input.insertText", { text });
};
async function seed() {
  if (seeded) return;
  seeded = true;
  for (let i = 1; i <= 12; i++) {
    await api("POST", "/api/schedule/jobs", { name: i === 3 ? "Laporan mingguan" : `Tugas ${i}`, instruction: i === 5 ? "ringkas berita emas" : "kerjakan", schedule_kind: "daily", schedule_spec: { time: "09:00" }, catch_up: "skip", max_seconds: 600, max_steps: 10, notify: { channels: [], on: [] } });
    await api("POST", "/api/reminders", { title: i === 2 ? "Bayar sewa" : `Pengingat ${i}`, detail: i === 7 ? "ke notaris" : null, priority: "medium", recurrence: "none" });
    await api("POST", "/api/workflows", { name: i === 4 ? "Riset emas" : `Alur ${i}`, steps: [{ id: "a", type: "agent", instruction: "kerjakan" }] });
  }
  const jobs = (await api("GET", "/api/schedule/jobs")).jobs;
  for (const j of jobs.filter((_, i) => i % 4 === 3)) await api("POST", `/api/schedule/jobs/${j.id}/pause`);
  const reminders = (await api("GET", "/api/reminders?status=all&limit=200")).reminders;
  for (const r of reminders.filter((_, i) => i % 3 === 2)) await api("POST", `/api/reminders/${r.id}/complete`, { is_completed: true });
}
const statusButton = `document.querySelector('button[aria-label^="Status"]')`;
const pickStatus = async (label) => {
  await click(statusButton);
  await waitFor(() => ev(`!!document.querySelector('[role=menu]')`), 3000);
  await click(`[...document.querySelectorAll('[role=menuitemradio]')].find((e) => e.textContent.trim() === "${label}")`);
  await sleep(300);
};
async function suite(theme) {
  console.log("== " + theme + " ==");
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await seed();
  // Scheduled
  await ev(`location.hash = "#/tasks?tab=scheduled"`);
  await page.send("Page.reload");
  check("Scheduled: kolom cari + hitungan 12 of 12", (await waitFor(() => countText())) === "12 of 12");
  await shot("scheduled-" + theme);
  await typeInto("Search scheduled tasks", "mingguan");
  check("Scheduled: cari 'mingguan' → 1 of 12", !!(await waitFor(async () => (await countText()) === "1 of 12", 4000)));
  await typeInto("Search scheduled tasks", "berita emas");
  check("Scheduled: cari di instruksi → 1 of 12", !!(await waitFor(async () => (await countText()) === "1 of 12", 4000)));
  await typeInto("Search scheduled tasks", "");
  await pickStatus("Paused");
  check("Scheduled: filter Paused → 3 of 12", !!(await waitFor(async () => (await countText()) === "3 of 12", 4000)));
  await typeInto("Search scheduled tasks", "zzz");
  check("Scheduled: No results", !!(await waitFor(() => ev(`/No results/.test(document.body.innerText)`), 4000)));
  await shot("scheduled-noresults-" + theme);
  // Reminders
  await ev(`location.hash = "#/tasks?tab=reminders"`);
  await page.send("Page.reload");
  check("Reminders: kolom cari + 12 of 12", (await waitFor(() => countText())) === "12 of 12");
  await typeInto("Search reminders", "notaris");
  check("Reminders: cari detail → 1 of 12", !!(await waitFor(async () => (await countText()) === "1 of 12", 4000)));
  await typeInto("Search reminders", "");
  await pickStatus("Done");
  check("Reminders: filter Done → 4 of 12", !!(await waitFor(async () => (await countText()) === "4 of 12", 4000)));
  await shot("reminders-" + theme);
  // Workflows
  await ev(`location.hash = "#/tasks?tab=workflows"`);
  await page.send("Page.reload");
  check("Workflows: kolom cari + 12 of 12", (await waitFor(() => countText())) === "12 of 12");
  await typeInto("Search workflows", "riset");
  check("Workflows: cari 'riset' → 1 of 12", !!(await waitFor(async () => (await countText()) === "1 of 12", 4000)));
  await shot("workflows-" + theme);
}
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
