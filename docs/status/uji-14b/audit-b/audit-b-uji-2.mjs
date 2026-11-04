/**
 * Skrip uji audit kelompok B (14b.10b blok konten, 14b.10c side chat) di Electron nyata lewat CDP.
 * Meniru side-chat-interaksi.mjs: WORKS_DATA_DIR sementara + seed_ui_audit.py, WORKS_DEBUG_PORT acak, setFocusEmulationEnabled.
 * Jalankan dari akar repo: node docs/status/uji-14b/audit-b/audit-b-uji.mjs
 * Keluaran: screenshot ke docs/status/uji-14b/14b-10b dan 14b-10c, metrik ke x.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "../../../../apps/desktop/test/cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, "..", "..", "..", "..");
const desktopDir = join(repoRoot, "apps", "desktop");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-audit-b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const out10b = join(here, "..", "14b-10b");
const out10c = join(here, "..", "14b-10c");
mkdirSync(out10b, { recursive: true });
mkdirSync(out10c, { recursive: true });
const hasil = { data: dataDir, konsol: [], blok: {}, sidechat: {} };
let page;
const ev = (e) => page.evaluate(e);
const shot = async (dir, name) => writeFileSync(join(dir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(150); }
  return null;
}
async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(expr) {
  const r = await ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!r) return false;
  await mouse("mouseMoved", r.x, r.y, 0); await mouse("mousePressed", r.x, r.y); await mouse("mouseReleased", r.x, r.y, 0);
  return true;
}
async function openConv(title) {
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === ${JSON.stringify(title)})?.id; })()`);
  if (!id) return false;
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-chat-column]") && document.readyState === "complete"`));
  await sleep(1500);
  return true;
}
async function setViewport(w, h = 800) {
  await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await sleep(400);
}
async function setTheme(theme) {
  for (let i = 0; i < 6; i++) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await sleep(500);
    const actual = await ev(`document.documentElement.dataset.theme`);
    (hasil.temaLog ??= []).push({ want: theme, got: actual, ls: await ev(`localStorage.getItem("works.theme")`), i });
    if (actual === theme) return true;
  }
  hasil.temaGagal = (hasil.temaGagal ?? 0) + 1;
  return false;
}


try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable"); await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`window.works.desktop.setTheme("light")`);
  const r = {};
  await openConv("Widget · W1 Data");
  await sleep(800);
  r.scroller = await ev(`(() => { const s = document.querySelector("[data-page-scroll]"); const all = [...document.querySelectorAll("*")].filter((e) => e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX !== "visible" && getComputedStyle(e).overflowX !== "hidden").map((e) => e.tagName + "." + String(e.className).slice(0, 60) + ":" + e.scrollWidth + ">" + e.clientWidth).slice(0, 8); return { pageScroll: s ? [s.scrollWidth, s.clientWidth] : null, overflowing: all }; })()`);
  r.idleActionOpacity = await ev(`(() => { const b = document.querySelector("[data-chat-block=table] header > div:last-child"); return b ? getComputedStyle(b).opacity : null; })()`);
  r.rowsBefore = await ev(`document.querySelectorAll("[data-chat-block=table]")[0].querySelectorAll("tbody tr").length`);
  await ev(`[...document.querySelectorAll("button")].find((b) => /more row|show more/i.test(b.textContent)).scrollIntoView({ block: "center" })`);
  await sleep(500);
  r.clicked = await click(`[...document.querySelectorAll("button")].find((b) => /more row|show more/i.test(b.textContent))`);
  await sleep(600);
  r.rowsAfter = await ev(`document.querySelectorAll("[data-chat-block=table]")[0].querySelectorAll("tbody tr").length`);
  r.tableBtn = await ev(`[...document.querySelectorAll("[data-chat-block=table]")[0].querySelectorAll("button")].map((b) => b.textContent.trim() || b.getAttribute("aria-label")).slice(0, 8)`);
  await shot(out10b, "w1-showmore-clicked");
  // W3: gambar (kartu miniatur), klik membuka lightbox
  await openConv("Widget · W3 Media");
  await sleep(800);
  r.w3 = await ev(`[...document.querySelectorAll("[data-chat-block], [data-image-block]")].map((e) => ({ k: e.getAttribute("data-chat-block") ?? "img", h: Math.round(e.getBoundingClientRect().height), w: Math.round(e.getBoundingClientRect().width), t: (e.getAttribute("aria-label") ?? e.alt ?? "").slice(0, 40) }))`);
  r.w3imgs = await ev(`[...document.querySelectorAll("img")].filter((i) => i.closest("[data-chat-column]")).map((i) => ({ w: i.naturalWidth, ok: i.complete && i.naturalWidth > 0, h: Math.round(i.getBoundingClientRect().height) }))`);
  for (const y of [0, 600, 1200]) { await ev(`document.querySelector("[data-page-scroll]").scrollTop = ${y}`); await sleep(400); await shot(out10b, `w3-ekstra-${y}`); }
  // W4: blok kode di markdown
  await openConv("Widget · W4 Kode dan diagram");
  await sleep(800);
  r.w4 = await ev(`({ pre: document.querySelectorAll("[data-chat-column] pre").length, codeBlocks: document.querySelectorAll("[data-code-block]").length, diagrams: document.querySelectorAll("[data-chat-block=diagram]").length })`);
  hasil.r = r;
} catch (e) { hasil.galat = e.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "); }
finally { writeFileSync(join(here, "audit-b-hasil-2.json"), JSON.stringify(hasil, null, 1)); electron.kill(); }
console.log(JSON.stringify(hasil.r ?? hasil.galat).slice(0, 3000));
process.exit(0);
