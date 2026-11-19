/**
 * 22.6-d Batas belanja: pane Usage (tiga keadaan: di bawah, 80%, 100%), banner dock chat "Raise limit…", kartu kompresi hanya di Developer mode;
 * Electron nyata, terang+gelap, 720/1280/1920. Data seed SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, fokus diemulasi.
 * Belanja tetap $24.60; keadaan diganti lewat batas bulanan: $60 (41%), $30 (82%), $24 (100%+).
 *   node test/22-6d-batas-belanja-interaksi.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(here, "out", "22-6d");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-226d-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(here, "22-6d-seed.py"), dataDir], { stdio: "pipe" });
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
async function go(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main, aside")`));
  await sleep(1500);
}
const hscroll = () => ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`);
const api = (path, init) => ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }).then((r) => r.json())`);
const setLimit = (value) => api("/api/settings/budget", { method: "PUT", body: JSON.stringify({ max_usd_per_month: value }) });
const text = () => ev(`document.body.innerText`);
const STATES = { under: 60, near: 30, over: 24 };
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
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)})`);
      await ev(`localStorage.setItem("works.developerMode", "0")`);
      for (const [state, limit] of Object.entries(STATES)) {
        await setLimit(limit);
        await go("#/settings?section=usage");
        await waitFor(() => ev(`!!document.querySelector('[role=progressbar][aria-label="Spent this month"]')`));
        const body = await text();
        const status = await api("/api/settings/budget/status");
        r[state] = {
          status: status.state,
          spentText: (body.match(/\$24\.60 of \$\d+\.\d\d/) ?? [null])[0],
          near: /82% of the monthly budget is used\./.test(body),
          over: /Monthly budget reached\. Schedules, proactive checks, webhooks, and background tasks wait/.test(body),
          moved: /moved here from/.test(body),
          notEnforced: /not enforced yet|does not stop anything/.test(body),
          perMonthHint: /At the limit, automatic tasks wait and chat keeps working\. You are told at 80% and at 100%\./.test(body),
          compressionCard: /Tool result compression/.test(body),
          fourDecimals: /\$\d+\.\d{4}\b/.test(body),
          hscroll: await hscroll(),
        };
        await shot(`usage-${state}-${tag}`);
      }
      await ev(`localStorage.setItem("works.developerMode", "1")`);
      await go("#/settings?section=usage");
      await sleep(500);
      r.devCompression = /Tool result compression/.test(await text());
      await ev(`localStorage.setItem("works.developerMode", "0")`);

      // Banner di dock chat: hanya saat 100%; tombol membuka Usage; satu strip saja (K1).
      await setLimit(60);
      await go("#/chat");
      await sleep(800);
      r.bannerUnder = await ev(`!!document.querySelector('[data-notice="budget"]')`);
      await setLimit(24);
      await go("#/chat");
      await waitFor(() => ev(`!!document.querySelector('[data-notice="budget"]')`), 8000);
      r.bannerOver = await ev(`!!document.querySelector('[data-notice="budget"]')`);
      r.bannerText = await ev(`document.querySelector('[data-notice="budget"]')?.innerText ?? null`);
      r.strips = await ev(`document.querySelectorAll("[data-dock] [data-notice]").length`);
      r.composerVisible = await ev(`(() => { const t = document.querySelector("[data-dock] [contenteditable], [data-dock] textarea"); if (!t) return false; const b = t.getBoundingClientRect(); return b.bottom <= innerHeight && b.width > 0; })()`);
      r.hscrollChat = await hscroll();
      await shot(`banner-${tag}`);
      await click(`[...document.querySelectorAll('[data-notice="budget"] button')].find((b) => b.textContent.trim() === "Raise limit…")`);
      await sleep(1200);
      r.raiseOpensUsage = await ev(`location.hash.includes("section=usage")`);
      await shot(`raise-${tag}`);
      await setLimit(100);
      await go("#/chat");
      await sleep(800);
      r.bannerGoneAfterRaise = !(await ev(`!!document.querySelector('[data-notice="budget"]')`));
    }
  }
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  try { electron.kill(); } catch { /* sudah mati */ }
}
