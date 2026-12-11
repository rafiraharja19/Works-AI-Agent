/**
 * Uji Electron 29.2 (kontrol pilihan: Switch, Checkbox, RadioGroup, Select, SegmentedControl): Settings + Tasks Activity; keyboard; terang dan gelap; 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Jalankan: node test/29-2-kontrol-pilihan-interaksi.mjs (butuh `npm run build -w @works/ui`; CTL292_OUT = folder screenshot).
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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-ctl292-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(manual, "seed_p9_9a.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.CTL292_OUT ?? join(here, "out", "shots");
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
    await sleep(200);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return writeFileSync(join(outDir, `ctl-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    } catch (error) {
      if (attempt >= 3) throw error;
      await sleep(1500);
    }
  }
};
const api = (path, init) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }); return { status: r.status, body: await r.text() }; })()`);
const goto = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await sleep(1500);
};
const KEYS = { " ": 32, Escape: 27, ArrowDown: 40 };
const press = async (key) => {
  await page.send("Input.dispatchKeyEvent", { type: key === " " ? "keyDown" : "rawKeyDown", key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: KEYS[key], text: key === " " ? " " : undefined });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key === " " ? "Space" : key, windowsVirtualKeyCode: KEYS[key] });
};
const routes = [["chat", "#/settings?section=chat"], ["appearance", "#/settings?section=appearance"], ["approvals", "#/settings?section=approvals"], ["notifications", "#/settings?section=notifications"], ["activity", "#/tasks?tab=activity"]];
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);
  check("backend menjawab", !!(await waitFor(async () => (await api("/api/inbox")).status === 200, 120_000)));
  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    for (const width of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      for (const [name, hash] of routes) {
        await goto(hash);
        await sleep(800);
        await shot(`${name}-${theme}-${width}`);
        check(`${name} ${theme} ${width}: tema terpasang`, (await ev(`document.documentElement.dataset.theme`)) === theme);
        check(`${name} ${theme} ${width}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
      }
    }
  }
  // Interaksi keyboard (terang 1280).
  await ev(`(localStorage.setItem("works.theme", "light"), window.works.desktop.setTheme("light"))`);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await goto("#/settings?section=chat");
  const sw = await waitFor(() => ev(`document.querySelector('button[role="switch"]:not(:disabled)') ? (document.querySelector('button[role="switch"]:not(:disabled)').setAttribute("data-t","1"), true) : false`));
  if (sw) {
    const state = () => ev(`document.querySelector('[data-t="1"]').getAttribute("aria-checked")`);
    const before = await state();
    await ev(`document.querySelector('[data-t="1"]').focus()`);
    await press(" ");
    check("Switch: Space membalik aria-checked", !!(await waitFor(async () => (await state()) !== before)));
    await press(" ");
    check("Switch: Space kedua mengembalikan", !!(await waitFor(async () => (await state()) === before)));
  } else check("Switch ditemukan di Settings > Chat", false);
  const combo = await ev(`document.querySelector('button[role="combobox"]:not(:disabled)') ? (document.querySelector('button[role="combobox"]:not(:disabled)').setAttribute("data-t","2"), true) : false`);
  if (combo) {
    await ev(`document.querySelector('[data-t="2"]').focus()`);
    await press("ArrowDown");
    check("Select: ArrowDown membuka daftar", !!(await waitFor(() => ev(`document.querySelector('[data-t="2"]').getAttribute("aria-expanded") === "true" && !!document.querySelector('[role="listbox"]')`))));
    await press("Escape");
    check("Select: Escape menutup daftar", !!(await waitFor(() => ev(`document.querySelector('[data-t="2"]').getAttribute("aria-expanded") === "false"`))));
  } else check("Select ditemukan di Settings > Chat", false);
  await goto("#/tasks?tab=activity");
  const rg = await waitFor(() => ev(`!!document.querySelector('[role="radiogroup"][aria-label="Filter activity"]')`));
  if (rg) {
    await sleep(1000);
    const checked = () => ev(`document.querySelector('[role="radiogroup"][aria-label="Filter activity"] [role="radio"][aria-checked="true"]')?.textContent`);
    await ev(`document.querySelector('[role="radiogroup"][aria-label="Filter activity"] [role="radio"][aria-checked="true"]').focus()`);
    const before = await checked();
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
    await sleep(200); // Radix memilih lewat rAF selama tombol panah masih ditekan
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
    check("SegmentedControl: ArrowRight memindah pilihan", !!(await waitFor(async () => (await checked()) !== before)));
  } else check("SegmentedControl Activity ditemukan", false);
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} GAGAL dari ${results.length}` : `\nSemua ${results.length} pemeriksaan OK`);
process.exit(failed.length ? 1 : 0);
