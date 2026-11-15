/**
 * Uji Tasks segmen + Activity (L4.7b) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1280x800.
 *   node test/l4-7b-tasks-activity-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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
const dataDir = mkdtempSync(join(tmpdir(), "works-l47b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, "--demo"], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
execFileSync(python, ["-I", join(here, "l4-7b-workflow-audit-seed.py"), dataDir], { stdio: "pipe", encoding: "utf8" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = join(repoRoot, "docs", "status", "uji-14b-l", "l4-7b");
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
let workflowId = null;
async function suite(theme) {
  console.log("== " + theme + " ==");
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.developerMode", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  if (workflowId) await api("DELETE", `/api/workflows/${workflowId}`);
  const created = await api("POST", "/api/workflows", { name: "Weekly research", steps: [
    { id: "research", type: "agent", instruction: "Find three recent articles about {{input}}." },
    { id: "check", type: "approval", message: "Continue and write the summary?" },
    { id: "write", type: "agent", instruction: "Write a short summary from {{steps.research.output}}." },
  ] });
  workflowId = created.id;
  await ev(`location.hash = "#/tasks?tab=workflows"`);
  await page.send("Page.reload");
  check("daftar workflow tampil", !!(await waitFor(() => ev(`/Weekly research/.test(document.body.innerText) && /3 steps/.test(document.body.innerText)`))));
  check("klik Edit membuka editor", await click(btn("/^Edit$/")));
  const rows = await waitFor(() => ev(`document.querySelectorAll('ul[aria-label="Workflow steps"] > li').length === 3 ? 3 : 0`));
  check("editor: 3 baris langkah, tanpa JSON", rows === 3 && (await ev(`!document.querySelector('textarea') && !/Steps \(JSON\)/.test(document.body.innerText)`)));
  check("tipe langkah: Agent step / Ask me first", await ev(`(() => { const t = [...document.querySelectorAll('ul[aria-label="Workflow steps"] [role=combobox]')].map((c) => c.textContent.trim()); return t.join("|") === "Agent step|Ask me first|Agent step"; })()`));
  await shot("editor-" + theme);
  // urut dengan keyboard: pegangan langkah 1, Space, ArrowDown, Space
  await ev(`document.querySelector('[aria-label="Reorder step 1"]').focus()`);
  await key(" ", { code: "Space", vk: 32, text: " " });
  await key("ArrowDown", { code: "ArrowDown", vk: 40 });
  await key(" ", { code: "Space", vk: 32, text: " " });
  check("urutan berubah (langkah 1 kini pertanyaan)", !!(await waitFor(() => ev(`document.querySelector('[aria-label="Step 1 question"]')?.value === "Continue and write the summary?"`), 5000)));
  check("Add step menambah baris ke-4", (await click(btn("/^Add step$/"))) && !!(await waitFor(() => ev(`document.querySelectorAll('ul[aria-label="Workflow steps"] > li').length === 4`), 5000)));
  await click(btn("/^Save workflow$/"));
  check("simpan ditolak: langkah baru kosong (pesan inline)", !!(await waitFor(() => ev(`/Step 4: write an instruction\./.test(document.body.innerText)`), 5000)));
  await shot("editor-galat-" + theme);
  await ev(`(() => { const i = document.querySelector('[aria-label="Step 4 instruction"]'); i.focus(); })()`);
  await page.send("Input.insertText", { text: "Send the summary to me." });
  await click(btn("/^Save workflow$/"));
  await waitFor(async () => (await api("GET", "/api/workflows")).workflows.find((w) => w.id === workflowId)?.steps.length === 4, 8000);
  const saved = (await api("GET", "/api/workflows")).workflows.find((w) => w.id === workflowId);
  check("tersimpan di backend: 4 langkah, urutan baru", saved?.steps.map((s) => s.id).join(",") === "check,research,write,step-4", saved?.steps.map((s) => s.id).join(","));
  // Audit
  await ev(`location.hash = "#/tasks?tab=audit"`);
  await page.send("Page.reload");
  check("Audit log tampil (Developer mode)", !!(await waitFor(() => ev(`/write_file/.test(document.body.innerText)`))));
  check("klik Details pada baris write_file", await click(`(() => { let el = [...document.querySelectorAll("span.font-mono")].find((e) => e.textContent.trim() === "write_file"); while (el && !el.querySelector('button[aria-expanded]')) el = el.parentElement; return el?.querySelector('button[aria-expanded]'); })()`));
  const fields = await waitFor(() => ev(`(() => { const dl = document.querySelector('dl[aria-label="Details"]'); return dl ? [...dl.querySelectorAll("dt")].map((d) => d.textContent.trim()).join("|") : ""; })()`));
  check("rincian audit sebagai bidang (bukan JSON mentah)", fields === "file path|bytes|options", String(fields));
  check("nilai bertingkat tampil sebagai blok kode", await ev(`/overwrite/.test(document.querySelector('dl[aria-label="Details"]').innerText) && !/^\s*\{/.test(document.querySelector('dl[aria-label="Details"]').innerText.trim())`));
  await shot("audit-" + theme);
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
