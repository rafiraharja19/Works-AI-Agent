/**
 * 22U U-knowledge: Knowledge satu halaman (Memory, Skills & tools: Installed/Catalog/Waiting/Sources); Electron nyata, terang+gelap, 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, fokus diemulasi (aman bila ada sesi paralel). Hanya membaca/memotret.
 *   node test/22u-knowledge-interaksi.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(here, "out", "22u-knowledge");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-22uk-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const shot = async (n) => writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, timeout = 20000) {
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
async function key(k, { ctrl = false, shift = false, code = k, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: k, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: k, code, windowsVirtualKeyCode: vk });
}
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  return true;
}
async function hover(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await sleep(350);
  return true;
}

async function go(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main, aside")`));
  await sleep(1200);
}
const primaries = () => ev(`[...document.querySelectorAll("main button, [role=main] button")].filter((b) => b.className.includes("bg-primary") && b.offsetParent).map((b) => b.textContent.trim())`);
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
const radios = (name) => ev(`[...document.querySelectorAll('[role=radiogroup][aria-label="${name}"] [role=radio]')].map((r) => r.textContent.trim() + (r.getAttribute("aria-checked") === "true" ? "*" : ""))`);
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme}-${width}`;
      const r = (report[tag] = {});
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)})`);
      // Memory
      await go("#/knowledge?tab=memory");
      r.memorySegments = await radios("Knowledge sections");
      r.memoryPrimaries = await primaries();
      r.memoryText = await ev(`/search index|importance/i.test(document.body.innerText)`);
      await shot(`memory-${tag}`);
      // cari saat mengetik
      await click(`document.querySelector('input[aria-label="Search memories"]')`);
      await page.send("Input.insertText", { text: "zzzz-tidak-ada" });
      await waitFor(() => ev(`/Nothing matches/.test(document.body.innerText)`), 5000);
      r.searchWhileTyping = await ev(`/Nothing matches/.test(document.body.innerText)`);
      await shot(`memory-cari-${tag}`);
      // Add memory (primary) lalu tutup
      await click(byText("main button", "Add memory"));
      await sleep(300);
      r.addFormShown = await ev(`!!document.querySelector("textarea")`);
      await shot(`memory-add-${tag}`);
      // segmen ke Skills & tools
      await click(byText('[role=radiogroup][aria-label="Knowledge sections"] [role=radio]', "Skills & tools"));
      await sleep(700);
      r.skillsHash = await ev(`location.hash`);
      r.skillsSubtabs = await radios("Skills and tools sections");
      r.skillsPrimaries = await primaries();
      await shot(`skills-installed-${tag}`);
      // Waiting
      await click(`[...document.querySelectorAll('[role=radiogroup][aria-label="Skills and tools sections"] [role=radio]')].find((e) => e.textContent.startsWith("Waiting"))`);
      await sleep(700);
      r.waitingPrimaries = await primaries();
      r.waitingHeading = await ev(`[...document.querySelectorAll("h2")].map((h) => h.textContent.slice(0, 40))`);
      await shot(`waiting-${tag}`);
      await click(byText("main button", "Add…"));
      await sleep(400);
      r.addMenuItems = await ev(`[...document.querySelectorAll('[role=menuitem]')].map((m) => m.textContent.trim())`);
      await shot(`waiting-add-menu-${tag}`);
      await click(`[...document.querySelectorAll('[role=menuitem]')].find((m) => m.textContent.trim() === "Skill…")`);
      await sleep(500);
      r.addDialog = await ev(`document.querySelector('[role=dialog]')?.innerText.slice(0, 60) ?? null`);
      await shot(`waiting-add-dialog-${tag}`);
      await key("Escape", { code: "Escape", vk: 27 });
      await sleep(300);
      // Catalog + Sources
      await click(byText('[role=radiogroup][aria-label="Skills and tools sections"] [role=radio]', "Catalog"));
      await sleep(700);
      r.catalogButtons = await ev(`[...document.querySelectorAll("main button")].map((b) => b.textContent.trim()).filter((t) => /Refresh|Check for updates/.test(t))`);
      await shot(`catalog-${tag}`);
      await click(byText('[role=radiogroup][aria-label="Skills and tools sections"] [role=radio]', "Sources"));
      await sleep(700);
      await shot(`sources-${tag}`);
      // muat ulang: tetap di Sources, lalu kembali ke Memory lewat segmen
      await page.send("Page.reload");
      await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main")`));
      await sleep(1200);
      r.afterReload = await radios("Skills and tools sections");
      await click(byText('[role=radiogroup][aria-label="Knowledge sections"] [role=radio]', "Memory"));
      await sleep(700);
      r.backToMemory = await radios("Knowledge sections");
      // rute lama
      await go("#/skills-tools?tab=waiting");
      r.oldRoute = await ev(`location.hash`);
      r.hscroll = await hscroll();
      r.inboxBadge = await ev(`document.querySelector('a[href*="inbox"]')?.innerText.trim() ?? null`);
    }
  }
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  try { electron.kill(); } catch { /* sudah mati */ }
}
