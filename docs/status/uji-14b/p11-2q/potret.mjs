// Skrip sekali pakai 11.2q: PNG Settings terang+gelap 1280 + ukur tinggi/font tombol. Jalankan dari akar repo (apps/ui sudah di-build):
//   node docs/status/uji-14b/p11-2q/potret.mjs
import { execFileSync, spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "../../../../apps/desktop/test/cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const repo = resolve(here, "../../../..");
const python = "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dataDir = mkdtempSync(join(tmpdir(), "works-p11-2q-"));
const env0 = { ...process.env, WORKS_DATA_DIR: dataDir };
for (const extra of [[], ["--demo"]]) execFileSync(python, ["-I", join(repo, "services/agent/scripts/manual/seed_ui_audit.py"), "--data-dir", dataDir, ...extra], { env: env0, stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...env0, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [join(repo, "apps/desktop")], { env, stdio: "ignore" });
const out = {};
let last; async function waitFor(f, t = 90000) { const e = Date.now() + t; while (Date.now() < e) { try { const v = await f(); if (v) return v; } catch (x) { last = x; } await sleep(300); } throw new Error("timeout: " + last); }
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")));
  const page = await connectPage(port);
  await page.send("Runtime.enable"); await page.send("Page.enable");
  await waitFor(() => page.evaluate("typeof window.works === 'object' && !!window.works.apiBase"));
  const shoot = async (name) => { const { data } = await page.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(here, name), Buffer.from(data, "base64")); };
  const measure = () => page.evaluate(`(()=>{const m={};for(const b of document.querySelectorAll("main button, [role=dialog] button")){if(b.querySelector("svg")&&!b.textContent.trim())continue;const t=b.textContent.trim();if(!t||b.offsetParent===null)continue;const r=b.getBoundingClientRect();const k=Math.round(r.height)+"px/"+getComputedStyle(b).fontSize;(m[k]??=[]).push(t.slice(0,24));}return m})()`);
  const go = async (section) => {
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.evaluate(`location.hash=${JSON.stringify("#/settings?section=" + section)}`); await page.send("Page.reload"); await sleep(2500);
  };
  const shots = [["api-keys", "models", `[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Save")?.scrollIntoView({block:"center"})`], ["desktop", "desktop"], ["diagnostics", "diagnostics"], ["plugins", "plugins"], ["proactive", "automations"], ["provider-dialog", "models", `[...document.querySelectorAll("button")].find(b=>b.textContent.trim()==="Add provider")?.click()`]];
  for (const theme of ["light", "dark"]) {
    await page.evaluate(`(localStorage.setItem("works.theme",${JSON.stringify(theme)}),window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    for (const [name, section, click] of shots) {
      await go(section);
      if (click) { await page.evaluate(click); await sleep(800); }
      out[`${name}-${theme}`] = await measure();
      await shoot(`${name}-${theme}-1280.png`);
    }
  }
  writeFileSync(join(here, "ukur.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
  page.close();
} finally {
  electron.kill(); await sleep(1500);
  try { rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch {}
}
