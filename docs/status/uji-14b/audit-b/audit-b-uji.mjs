/**
 * Skrip uji audit kelompok B (14b.10b blok konten, 14b.10c side chat) di Electron nyata lewat CDP.
 * Meniru side-chat-interaksi.mjs: WORKS_DATA_DIR sementara + seed_ui_audit.py, WORKS_DEBUG_PORT acak, setFocusEmulationEnabled.
 * Jalankan dari akar repo: node docs/status/uji-14b/audit-b/audit-b-uji.mjs
 * Keluaran: screenshot ke docs/status/uji-14b/14b-10b dan 14b-10c, metrik ke audit-b-hasil.json.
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

const blokMetrik = `(() => {
  const col = document.querySelector("[data-chat-column]");
  const blocks = [...document.querySelectorAll("[data-chat-block]")].map((b) => ({ type: b.getAttribute("data-chat-block"), h: Math.round(b.getBoundingClientRect().height), w: Math.round(b.getBoundingClientRect().width), title: (b.querySelector("h3")?.textContent ?? b.getAttribute("aria-label") ?? "").slice(0, 40), showMore: [...b.querySelectorAll("button")].some((x) => /show more/i.test(x.textContent)), expand: !!b.querySelector('[aria-label*="panel" i]'), iframes: b.querySelectorAll("iframe").length, rows: b.querySelectorAll("tbody tr").length }));
  return { overflow: col ? col.scrollWidth - col.clientWidth : null, n: blocks.length, blocks, fileResults: document.querySelectorAll("[data-file-result]").length, iframeSandbox: [...document.querySelectorAll("iframe")].map((f) => f.getAttribute("sandbox")) };
})()`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  page.on((m) => {
    if (m.method === "Runtime.exceptionThrown") hasil.konsol.push({ exc: m.params.exceptionDetails.exception?.description?.slice(0, 200) ?? m.params.exceptionDetails.text });
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") hasil.konsol.push({ err: m.params.args.map((a) => a.value ?? a.description ?? "").join(" ").slice(0, 200) });
  });
  await page.send("Runtime.enable"); await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await setViewport(1280);

  const widgets = ["W1 Data", "W2 Belajar", "W3 Media", "W4 Kode dan diagram", "W5 Web-app"];
  for (const theme of process.env.SKIP_BLOK ? [] : ["light", "dark"]) {
    await setTheme(theme);
    for (const key of widgets) {
      if (!(await openConv("Widget · " + key))) { hasil.blok[`${key}-${theme}`] = "tidak ada"; continue; }
      await setTheme(theme);
      await sleep(1200);
      const slug = key.slice(0, 2).toLowerCase();
      hasil.blok[`${key}-${theme}`] = await ev(blokMetrik); hasil.blok[`${key}-${theme}`].tema = await ev(`document.documentElement.dataset.theme`);
      const total = await ev(`(() => { const s = document.querySelector("[data-page-scroll]") ?? document.querySelector("[data-chat-column]"); return s ? s.scrollHeight : 0; })()`);
      const steps = Math.min(4, Math.ceil(total / 700));
      for (let i = 0; i < steps; i++) {
        await ev(`(() => { const s = document.querySelector("[data-page-scroll]") ?? document.querySelector("[data-chat-column]"); s.scrollTop = ${i} * 700; })()`);
        await sleep(500);
        await shot(out10b, `${slug}-${theme}-${i + 1}`);
      }
    }
    if (await openConv("Widget · W1 Data")) {
      await setTheme(theme); await sleep(800);
      const before = await ev(`document.querySelectorAll("tbody tr").length`);
      await click(`[...document.querySelectorAll("button")].find((b) => /show more/i.test(b.textContent))`);
      await sleep(600);
      await shot(out10b, `w1-showmore-${theme}`);
      hasil.blok[`W1-showmore-${theme}`] = { before, after: await ev(`document.querySelectorAll("tbody tr").length`) };
    }
    if (await openConv("Widget · W5 Web-app")) {
      await setTheme(theme); await sleep(4000);
      hasil.blok[`W5-isi-${theme}`] = await ev(`[...document.querySelectorAll("[data-chat-block=web-app]")].map((b) => ({ t: b.innerText.slice(0, 200), h: Math.round(b.getBoundingClientRect().height), sb: b.querySelector("iframe")?.getAttribute("sandbox"), src: b.querySelector("iframe")?.getAttribute("src")?.slice(0, 40) }))`);
      await shot(out10b, `w5-${theme}-akhir`);
    }
  }

  const KEY = "works.sideChat.layout";
  const base = { position: "right", fill: false, width: 380, height: 320, float: { x: 48, y: 64, width: 420, height: 480 } };
  const variants = { right: base, left: { ...base, position: "left" }, top: { ...base, position: "top" }, bottom: { ...base, position: "bottom" }, fill: { ...base, fill: true }, float: { ...base, position: "float" } };
  for (const w of [1280, 1600, 1712]) {
    await setViewport(w);
    for (const theme of ["light", "dark"]) {
      await setTheme(theme);
      if (!(await openConv("Side chat · 3 tab"))) continue;
      await setTheme(theme);
      for (const [name, layout] of Object.entries(variants)) {
        const val = JSON.stringify(layout);
        await ev(`(localStorage.setItem(${JSON.stringify(KEY)}, ${JSON.stringify(val)}), window.dispatchEvent(new StorageEvent("storage", { key: ${JSON.stringify(KEY)}, newValue: ${JSON.stringify(val)} })))`);
        if (!(await ev(`!!document.querySelector("[data-side-chat-wrapper]")`))) {
          await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers: 2, key: ";", code: "Semicolon", windowsVirtualKeyCode: 186 });
          await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: ";", code: "Semicolon", windowsVirtualKeyCode: 186 });
        }
        await waitFor(() => ev(`!!document.querySelector("[data-side-chat-wrapper]")`), 3000);
        await sleep(600);
        hasil.sidechat[`${w}-${theme}-${name}`] = await ev(`(() => { const p = document.querySelector("[data-side-chat-wrapper]")?.getBoundingClientRect(); const c = document.querySelector("[data-chat-column]")?.getBoundingClientRect(); const bg = (sel) => { const e = document.querySelector(sel); return e ? getComputedStyle(e).backgroundColor : null; }; return { tema: document.documentElement.dataset.theme, mode: document.querySelector("[data-side-chat-layout]")?.getAttribute("data-side-chat-layout"), panel: p && { x: Math.round(p.left), y: Math.round(p.top), w: Math.round(p.width), h: Math.round(p.height) }, col: c && { l: Math.round(c.left), r: Math.round(c.right), w: Math.round(c.width) }, tabs: document.querySelectorAll("[data-side-chat-tab]").length, bgPanel: bg("[data-side-chat]"), bgMain: bg("[data-chat-column]"), crash: /Something went wrong|could not be shown|Minified React error/i.test(document.body.innerText) }; })()`);
        if (w === 1280 || (w === 1600 && theme === "dark" && ["right", "float", "fill"].includes(name))) await shot(out10c, `${w}-${theme}-${name}`);
      }
      await ev(`localStorage.removeItem(${JSON.stringify(KEY)})`);
    }
  }
  hasil.konsol = hasil.konsol.slice(0, 40);
} catch (e) {
  hasil.galat = e.stack?.split("\n").slice(0, 4).join(" | ");
} finally {
  writeFileSync(join(here, process.env.SKIP_BLOK ? "audit-b-hasil-sidechat.json" : "audit-b-hasil.json"), JSON.stringify(hasil, null, 1));
  electron.kill();
}
console.log(hasil.galat ?? "selesai", "konsol:", hasil.konsol.length);
process.exit(0);
