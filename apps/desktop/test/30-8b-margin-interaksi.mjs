/**
 * 30.8b: kartu Margin Explain di Electron nyata. Terang+gelap x 720/1280/1488/1600/1712/1920: mode (kartu/fallback), tanpa tumpang tindih,
 * tanpa galat konsol, hover (baris aksi), Copy, Pin (fetch PATCH dipalsukan: backend 30.8a belum ada), sakelar menu, SessionRail terbuka,
 * resize bolak-balik. Data seed SEMENTARA, port bebas, fokus diemulasi. Hanya membaca/memotret.
 *   node test/30-8b-margin-interaksi.mjs <direktori-keluaran>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(here, "out", "30-8b");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-308b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost", WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = { errors: [] };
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
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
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
  await sleep(450);
  return true;
}
const CONV = `(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "I9 · Explain tanpa kartu")?.id; })()`;
async function go(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("[data-chat-column]")`));
  await sleep(1500);
}
const CARDS = `[...document.querySelectorAll("[data-explain-margin-card]")]`;
/** Mode + geometri kartu: jumlah, tumpang tindih, kartu di luar jendela, gulir horizontal. */
const state = () =>
  ev(`(() => {
    const cards = ${CARDS}.map((c) => c.getBoundingClientRect()).sort((a, b) => a.top - b.top);
    let overlap = 0;
    for (let i = 1; i < cards.length; i += 1) if (cards[i].top < cards[i - 1].bottom - 0.5) overlap += 1;
    const sc = document.querySelector("[data-chat-column]")?.parentElement;
    return { cards: cards.length, overlap, maxRight: Math.round(Math.max(0, ...cards.map((c) => c.right))), innerWidth, hScroll: sc ? sc.scrollWidth > sc.clientWidth + 1 : null,
      markers: document.querySelectorAll("[data-explain-marker]").length, maxH: Math.round(Math.max(0, ...cards.map((c) => c.height))) };
  })()`);

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  page.on((m) => {
    if (m.method === "Runtime.exceptionThrown") report.errors.push(String(m.params.exceptionDetails?.exception?.description ?? m.params.exceptionDetails?.text).slice(0, 300));
    if (m.method === "Runtime.consoleAPICalled" && m.params.type === "error") report.errors.push(m.params.args.map((a) => a.value ?? a.description).join(" ").slice(0, 300));
  });
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  const convId = await ev(CONV);
  report.convId = !!convId;
  const widths = [720, 1280, 1488, 1600, 1712, 1920];
  for (const theme of ["light", "dark"]) {
    for (const width of widths) {
      const tag = `${theme}-${width}`;
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); localStorage.removeItem("works.marginExplain")`);
      await go(`#/chat?c=${convId}`);
      await mouse("mouseMoved", 2, 2, 0);
      await sleep(300);
      const base = await state();
      await shot(`${tag}-1-margin`);
      report[tag] = { base, bg: await ev(`getComputedStyle(document.body).backgroundColor`) };
      if (base.cards > 0) {
        await hover(`document.querySelector("[data-explain-margin-card]")`);
        report[tag].hover = await ev(`getComputedStyle(document.querySelector("[data-explain-margin-card] .group-hover\\\\:opacity-100, [data-explain-margin-card] [class*='group-hover']")).opacity`);
        await shot(`${tag}-2-hover`);
      } else {
        // fallback: klik frasa bergaris membuka popover lama
        await ev(`document.querySelector("[data-explain-marker]")?.click()`);
        await sleep(400);
        report[tag].popover = await ev(`!!document.querySelector("[data-explain-card]")`);
        await shot(`${tag}-2-fallback-popover`);
      }
    }
  }
  // Skenario rinci di 1712 terang (kartu pasti tampil bila area >= 1256) dan gelap.
  for (const theme of ["light", "dark"]) {
    const width = 1920;
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); localStorage.removeItem("works.marginExplain")`);
    await go(`#/chat?c=${convId}`);
    // Copy
    await ev(`Object.defineProperty(navigator, "clipboard", { value: { writeText: (t) => { window.__copied = t; return Promise.resolve(); } }, configurable: true })`);
    await click(`document.querySelector("[data-explain-margin-card] button[aria-label='Copy note']")`);
    await sleep(400);
    report[`${theme}-copy`] = { copied: await ev(`window.__copied ?? null`), check: await ev(`!!document.querySelector("[data-explain-margin-card] svg.lucide-check")`), tip: await ev(`document.body.innerText.includes("Copied")`) };
    await shot(`${theme}-1920-3-copied`);
    await sleep(1800);
    report[`${theme}-copy`].reverted = await ev(`!document.querySelector("[data-explain-margin-card] svg.lucide-check")`);
    // Pin: PATCH dipalsukan, satu panggilan saja
    await ev(`(() => { window.__patch = 0; const f = window.fetch; window.fetch = async (u, i) => { if (i?.method === "PATCH" && /explain-notes/.test(String(u))) { window.__patch += 1; const id = String(u).split("/").pop(); return new Response(JSON.stringify({ note: { id, block_index: 0, anchor_quote: "Berikut cara membaca semua berkas teks", kind: "reason", title: "Kenapa os.walk", body: "os.walk menelusuri pohon folder tanpa rekursi manual.", pinned: true } }), { status: 200, headers: { "content-type": "application/json" } }); } return f(u, i); }; })()`);
    await click(`document.querySelector("[data-explain-margin-card] button[aria-label='Pin note']")`);
    await sleep(700);
    report[`${theme}-pin`] = { patchCalls: await ev(`window.__patch`), pressed: await ev(`!!document.querySelector("[data-explain-margin-card] button[aria-label='Unpin note']")`) };
    await shot(`${theme}-1920-4-pinned`);
    // Sakelar menu: Off -> fallback; On -> kartu kembali
    await click(`document.querySelector("button[aria-label='Chat actions']")`);
    await sleep(400);
    await shot(`${theme}-1920-5-menu-on`);
    await click(`document.querySelector("[role='menuitemcheckbox'][aria-checked='true']:not([aria-label])") && [...document.querySelectorAll("[role='menuitemcheckbox']")].find((e) => /Margin Explain/.test(e.textContent))`);
    await sleep(500);
    report[`${theme}-toggle`] = { off: await state(), stored: await ev(`localStorage.getItem("works.marginExplain")`) };
    await shot(`${theme}-1920-6-menu-off`);
    await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
    await sleep(300);
    await shot(`${theme}-1920-7-off-markers`);
    await ev(`localStorage.removeItem("works.marginExplain"); window.dispatchEvent(new StorageEvent("storage", { key: "works.marginExplain" }))`);
    await sleep(500);
    report[`${theme}-toggle`].on = await state();
  }
  // Menu ⋯ (deskripsi tidak terpotong) di lebar sempit/menengah, terang+gelap.
  for (const theme of ["light", "dark"]) {
    for (const width of [720, 1280]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); localStorage.removeItem("works.marginExplain")`);
      await go(`#/chat?c=${convId}`);
      await click(`document.querySelector("button[aria-label='Chat actions']")`);
      await sleep(400);
      report[`${theme}-${width}-menu`] = await ev(`(() => { const d = [...document.querySelectorAll("[role='menuitemcheckbox']")].find((e) => /Margin Explain/.test(e.textContent))?.querySelector("p,span+span,span:last-child"); const all = [...document.querySelectorAll("[role='menuitemcheckbox'] *")].find((e) => e.children.length === 0 && e.textContent === "Notes beside the text"); return all ? all.scrollWidth <= all.clientWidth : null; })()`);
      await shot(`${theme}-${width}-5-menu-on`);
    }
  }
  // Resize bolak-balik 1488 <-> 1712 <-> 720 tanpa galat konsol.
  const before = report.errors.length;
  for (let round = 0; round < 6; round += 1) {
    for (const width of [1712, 1488, 720, 1600]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await sleep(120);
    }
  }
  await sleep(600);
  report.resize = { newErrors: report.errors.length - before, after: await state() };
} catch (e) {
  report.error = String(e.stack).slice(0, 600);
} finally {
  console.log(JSON.stringify(report, null, 2));
  electron.kill();
  process.exit(0);
}
