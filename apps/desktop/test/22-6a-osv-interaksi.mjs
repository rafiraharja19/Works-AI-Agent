/**
 * 22.6-a: kartu izin pasang dengan cek advisori (bersih, advisori, diblokir, Not checked); Electron nyata, terang+gelap, 720/1280/1920. OSV dipalsukan di halaman (fetch) dan proxy backend dimatikan: tidak ada jaringan luar.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, fokus diemulasi (aman bila ada sesi paralel). Hanya membaca/memotret.
 *   node test/22-6a-interaksi.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(here, "out", "22-6a");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-226a-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", "-c", `import sys; sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))}); from store import db; from store import mcp as m; m.add_server("notes", "stdio", command="npx", args=["-y", "notes-mcp@1.4.1"])`], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, HTTPS_PROXY: "http://127.0.0.1:9", HTTP_PROXY: "http://127.0.0.1:9", NO_PROXY: "127.0.0.1,localhost", WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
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

const STATES = {
  clean: { status: "clean", package: "notes-mcp@1.4.1", advisories: [] },
  warn: { status: "advisories", package: "notes-mcp@1.4.1", advisories: [{ id: "GHSA-7q2p-x4vm-93rr", severity: "moderate", summary: "path traversal in file export" }] },
  mal: { status: "malware", package: "notes-mcp@1.4.1", advisories: [{ id: "MAL-2026-1184", severity: null, summary: null }] },
  off: { status: "unchecked", package: "notes-mcp@1.4.1", advisories: [] },
};
const hook = `(() => { const orig = window.fetch.bind(window); window.fetch = async (input, init) => { const u = String(input?.url ?? input); const s = sessionStorage.getItem("osv"); const j = (b, st = 200) => new Response(JSON.stringify(b), { status: st, headers: { "Content-Type": "application/json" } });
  if (s && u.includes("/mcp/servers/notes/advisory")) return j(JSON.parse(sessionStorage.getItem("osvBody")));
  if (s === "mal" && u.includes("/mcp/servers/notes/approve")) return j({ detail: { code: "package_malware", message: "x" } }, 409);
  return orig(input, init); }; })()`;
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim() === ${JSON.stringify(text)})`;
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: hook });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      for (const [name, body] of Object.entries(STATES)) {
        const tag = `${name}-${theme}-${width}`;
        const r = (report[tag] = {});
        await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); sessionStorage.setItem("osv", ${JSON.stringify(name)}); sessionStorage.setItem("osvBody", ${JSON.stringify(JSON.stringify(body))})`);
        await ev(`location.hash = "#/settings?section=access"`);
        await page.send("Page.reload");
        await waitFor(() => ev(`document.readyState === "complete" && !!document.body.innerText.match(/notes/)`), 30000);
        await sleep(1000);
        const clicked = await click(byText("button", "Approve"));
        r.clickedApprove = clicked;
        if (name === "mal") {
          r.toast = await waitFor(() => ev(`document.body.innerText.includes("This package was not installed")`), 6000);
          r.dialogOpen = await ev(`!!document.querySelector("[role=alertdialog]")`);
          await shot(tag);
        } else {
          r.dialog = await waitFor(() => ev(`document.querySelector("[role=alertdialog]")?.innerText ?? null`), 8000);
          r.advisoryLine = (r.dialog ?? "").split(String.fromCharCode(10)).filter((l) => /Advisories|GHSA|advisory service/.test(l));
          await shot(tag);
          await key("Escape", { code: "Escape", vk: 27 });
        }
        await sleep(300); r.hscroll = await waitFor(async () => (await ev(`document.documentElement ? String(document.documentElement.scrollWidth > document.documentElement.clientWidth) : ""`)) || null, 5000);
        await sleep(300);
      }
    }
  }
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  try { electron.kill(); } catch { /* sudah mati */ }
}
