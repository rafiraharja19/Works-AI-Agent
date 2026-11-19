/**
 * 22U U-checkbox: klik Checkbox di Tasks, Settings Personal, Settings Remote; akar `div.h-dvh` dan semua elemen tidak boleh bergulir.
 * Electron nyata, data seed SEMENTARA, port debug acak. Terang+gelap, 720/1280/1920. Header/badge Inbox/sidebar/placeholder dibandingkan sebelum dan sesudah muat ulang.
 *   node test/22u-checkbox-interaksi.mjs <direktori-keluaran>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(here, "out", "22u-checkbox");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-22ucb-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const lines = [];
const log = (s) => { console.log(s); lines.push(s); };
const shot = async (n) => writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, t = 20000) { const end = Date.now() + t; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch {} await sleep(150); } return null; }
const mouse = (type, x, y) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
const scrolled = () => ev(`[...document.querySelectorAll("*")].filter((e) => e.scrollTop > 0 && !e.matches("[data-page-scroll],main,.overflow-y-auto,.overflow-auto")).map((e) => e.tagName + "." + String(e.className).slice(0, 30) + ":" + e.scrollTop).join(",") + "|root=" + (document.querySelector("div.h-dvh")?.scrollTop ?? -1)`);
const chrome = () => ev(`JSON.stringify({ header: !!document.querySelector("header") && document.querySelector("header").getBoundingClientRect().top, sidebar: document.querySelector("aside,nav")?.getBoundingClientRect().top, inbox: document.querySelector('[href*="inbox"]')?.textContent.trim().slice(0, 30), placeholder: document.querySelector("textarea")?.placeholder ?? null })`);
const go = async (hash) => { await page.send("Page.bringToFront", {}, 5000).catch(() => {}); await ev(`location.hash = ${JSON.stringify(hash)}`); await page.send("Page.reload"); await waitFor(() => ev(`document.readyState === "complete" && !!window.works?.apiBase`)); await sleep(1500); };
let fails = 0;
async function clickLabel(text, tag) {
  const found = await waitFor(() => ev(`!![...document.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(${JSON.stringify(text)}))`), 8000);
  if (!found) { log(`SKIP ${tag} (label "${text}" tidak ada)`); return; }
  await ev(`[...document.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(${JSON.stringify(text)})).scrollIntoView({block:"center"})`);
  await sleep(250);
  const p = await ev(`(() => { const b = [...document.querySelectorAll("label")].find((l) => l.textContent.trim().startsWith(${JSON.stringify(text)})).getBoundingClientRect(); return { x: b.left + 20, y: b.top + b.height / 2 }; })()`);
  const before = await ev(`document.activeElement?.type`);
  await mouse("mouseMoved", p.x, p.y); await mouse("mousePressed", p.x, p.y); await mouse("mouseReleased", p.x, p.y);
  await sleep(600);
  const s = await scrolled();
  const rootOk = s.endsWith("root=0");
  const focused = await ev(`document.activeElement?.type === "checkbox" || document.querySelector("label:hover input")?.disabled === true`);
  if (!rootOk) fails++;
  log(`${rootOk ? "OK  " : "GAGAL"} ${tag} "${text}" scroll=${s} fokus-checkbox=${focused}`);
  await shot(`${tag}-${text.replace(/[^a-z]/gi, "_").slice(0, 20)}`);
}
try {
  page = await waitFor(() => connectPage(port), 90000);
  if (!page) { log("connect gagal"); process.exit(1); }
  await waitFor(() => ev(`!!window.works?.apiBase`));
  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", "${theme}"), void window.works.desktop.setTheme("${theme}"), 1)`);
    for (const width of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      const tag = `${theme}-${width}`;
      await go("#/inbox");
      const c1 = await chrome();
      await go("#/tasks?tab=scheduled");
      await waitFor(() => ev(`[...document.querySelectorAll("button")].find((b) => /^New scheduled task$/.test(b.textContent.trim()))?.click() ?? false`));
      await sleep(600);
      for (const n of ["Notification list", "Desktop notification", "Finished", "Failed"]) await clickLabel(n, `tasks-${tag}`);
      await go("#/settings?section=personal");
      await clickLabel("No daily limit", `personal-${tag}`);
      await go("#/settings?section=remote");
      await clickLabel("I understand the risk", `remote-${tag}`);
      await go("#/inbox");
      const c2 = await chrome();
      const same = c1 === c2;
      if (!same) fails++;
      log(`${same ? "OK  " : "GAGAL"} chrome ${tag} sama sebelum/sesudah muat ulang ${c2}`);
      await shot(`inbox-${tag}`);
    }
  }
  log(`TOTAL gagal: ${fails}`);
  writeFileSync(join(outDir, "hasil.txt"), lines.join("\n") + "\n");
} finally {
  try { page?.close?.(); } catch {}
  electron.kill();
}
process.exit(fails ? 1 : 0);
