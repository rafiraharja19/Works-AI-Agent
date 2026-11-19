/**
 * 22U U-sidebar: chip "Filter by channel" di Electron nyata (CDP), terang dan gelap, 720/1280/1920.
 *   node test/u-sidebar-chip.mjs <satu|dua>   (butuh build apps/ui; SB_OUT = folder tangkapan layar)
 * Data seed SEMENTARA (WORKS_DATA_DIR).
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const mode = process.argv[2] ?? "dua";
const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-usb-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, mode === "dua" ? "seed_ui_audit.py" : "seed_p9_9a.py"), "--data-dir", dataDir, ...(mode === "dua" ? ["--demo"] : [])], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = process.env.SB_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
let page, theme = "light", fails = 0;
const lines = [];
const check = (n, ok, d = "") => { if (!ok) fails++; const l = `${ok ? "OK   " : "GAGAL"} ${n}${d ? ` — ${d}` : ""}`; lines.push(l); console.log(l); };
async function waitFor(fn, t = 20000) { const e = Date.now() + t; while (Date.now() < e) { try { const v = await fn(); if (v) return v; } catch {} await sleep(200); } return null; }
const ev = (x) => page.evaluate(x);
const shot = async (name) => writeFileSync(join(outDir, `${mode}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const state = () => ev(`(() => {
  const chip = document.querySelector('[role=radiogroup][aria-label="Filter by channel"]');
  const rec = document.querySelector('[data-sidebar-recents]');
  return { chip: !!chip, radios: chip ? [...chip.querySelectorAll('[role=radio]')].map((r) => r.textContent.trim()) : [],
    groups: [...document.querySelectorAll('[data-channel-group]')].map((g) => g.getAttribute('data-channel-group')),
    rows: rec ? rec.querySelectorAll('[class*=history-row]').length : 0 };
})()`);
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable"); await page.send("Page.enable");
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90000);
  for (theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", "${theme}"), window.works.desktop.setTheme("${theme}"))`);
    for (const w of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`location.hash = "#/chat"`); await page.send("Page.reload");
      await sleep(1500);
      await waitFor(() => ev(`document.querySelectorAll('[data-sidebar-recents] [class*=history-row]').length > 0`));
      // 720: sidebar overlay; buka lewat Ctrl+\
      let s = await state();
      if (s.rows === 0 && w === 720) { await ev(`window.dispatchEvent(new KeyboardEvent("keydown",{key:"\\\\",ctrlKey:true,bubbles:true}))`); await sleep(600); s = await state(); }
      const before = JSON.stringify(s);
      await shot(`${w}-sebelum`);
      await page.send("Page.reload"); await sleep(1500);
      await waitFor(() => ev(`document.querySelectorAll('[data-sidebar-recents] [class*=history-row]').length > 0`));
      let a = await state();
      if (a.rows === 0 && w === 720) { await ev(`window.dispatchEvent(new KeyboardEvent("keydown",{key:"\\\\",ctrlKey:true,bubbles:true}))`); await sleep(600); a = await state(); }
      await shot(`${w}-sesudah`);
      const want = mode === "dua";
      check(`${theme} ${w}: chip ${want ? "tampil" : "tidak tampil"} (sebelum muat ulang)`, s.rows === 0 ? false : s.chip === want, before);
      check(`${theme} ${w}: sama sesudah muat ulang`, a.rows > 0 && a.chip === want, JSON.stringify(a));
      if (!want) check(`${theme} ${w}: tanpa judul kanal`, a.groups.length <= 1 && !(await ev(`!!document.querySelector('[data-channel-group] > button[aria-expanded]')`)));
      if (want && w === 1280) {
        const radios = await ev(`[...document.querySelectorAll('[role=radiogroup][aria-label="Filter by channel"] [role=radio]')].map((r) => { const b = r.getBoundingClientRect(); return { t: r.textContent.trim(), x: b.left + b.width / 2, y: b.top + b.height / 2 }; })`);
        const second = radios[1];
        await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: second.x, y: second.y, button: "none", buttons: 0 });
        await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: second.x, y: second.y, button: "left", buttons: 1, clickCount: 1 });
        await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: second.x, y: second.y, button: "left", buttons: 0, clickCount: 1 });
        await sleep(500);
        const f = await ev(`({ checked: [...document.querySelectorAll('[role=radiogroup][aria-label="Filter by channel"] [role=radio]')].filter((r) => r.getAttribute('aria-checked') === 'true').map((r) => r.textContent.trim()), headers: document.querySelectorAll('[data-channel-group] > button[aria-expanded]').length })`);
        check(`${theme} klik chip "${second.t}" memilihnya dan menyaring`, f.checked[0] === second.t && f.headers === 0, JSON.stringify(f));
        await shot(`${w}-disaring`);
      }
    }
  }
} catch (e) { fails++; console.error(e); } finally {
  writeFileSync(join(outDir, `hasil-${mode}.txt`), lines.join("\n") + `\n${fails ? "GAGAL" : "LULUS"}: ${fails} gagal\n`);
  try { electron.kill(); } catch {}
  process.exit(fails ? 1 : 0);
}
