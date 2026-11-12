// Skrip sekali pakai 11.1b: Works (Electron, WORKS_DATA_DIR sementara) dengan seed legacy + --demo + seed_p8_5. Jalankan dari akar repo:
//   node docs/status/uji-14b/p11-1b/potret.mjs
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
const manual = join(repo, "services/agent/scripts/manual");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dataDir = mkdtempSync(join(tmpdir(), "works-p11-1b-"));
const env0 = { ...process.env, WORKS_DATA_DIR: dataDir };
for (const extra of [[], ["--demo"]]) execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir, ...extra], { env: env0, stdio: "pipe" });
execFileSync(python, ["-I", join(here, "seed_extra.py"), "--data-dir", dataDir], { env: env0, stdio: "pipe" });
execFileSync(python, ["-I", join(manual, "seed_p8_5.py"), "--data-dir", dataDir], { env: env0, stdio: "pipe" });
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
  const convs = await waitFor(() => page.evaluate(`(async()=>{const r=await fetch(window.works.apiBase+"/api/conversations?limit=100",{headers:{Authorization:"Bearer "+window.works.token}});const j=await r.json();if(!j.conversations)throw new Error(r.status+JSON.stringify(j).slice(0,300));return j.conversations.map(c=>({id:c.id,title:c.title,ch:c.origin_channel}))})()`));
  out.conversations = convs.map((c) => `${c.title} [${c.ch ?? ""}]`);
  const id = (t) => convs.find((c) => c.title === t)?.id;
  async function shoot(sel, name) {
    const rect = sel ? await page.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)return null;e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect();return{x:r.x+scrollX,y:r.y+scrollY,width:Math.ceil(r.width),height:Math.ceil(r.height)}})()`) : null;
    const p = rect && rect.width > 0 ? { format: "png", clip: { ...rect, scale: 1 }, captureBeyondViewport: true } : { format: "png" };
    const { data } = await page.send("Page.captureScreenshot", p);
    writeFileSync(join(here, name), Buffer.from(data, "base64"));
  }
  async function go(route, click) {
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
    await page.evaluate(`location.hash=${JSON.stringify(route)}`); await page.send("Page.reload"); await sleep(2500);
    return click ? page.evaluate(click) : undefined;
  }
  const cards = [["extra-diff", "P11 · izin edit file diff"], ["extra-shell", "P11 · izin shell"], ["legacy-approval-kode", "AskUser · persetujuan kode"], ["legacy-approval-diff", "AskUser · persetujuan diff"], ["demo-izin", "[Demo] Izin tertunda"], ["demo-kedaluwarsa", "[Demo] Izin kedaluwarsa"], ["demo-pertanyaan", "[Demo] Pertanyaan tertunda"]];
  for (const theme of ["light", "dark"]) {
    await page.evaluate(`(localStorage.setItem("works.theme",${JSON.stringify(theme)}),window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    for (const [k, title] of cards) {
      if (!id(title)) { out[`${k}-${theme}`] = "percakapan tidak ada"; continue; }
      await go(`#/chat?c=${id(title)}`);
      out[`${k}-${theme}`] = await page.evaluate(`(()=>{const c=document.querySelector("[data-question-card]");return c?{kind:c.dataset.kind,codeView:!!c.querySelector("[data-detail]"),expiresPill:/Expires|Expired/.test(c.innerText),text:c.innerText.slice(0,160)}:"tidak ada kartu"})()`);
      await shoot("[data-question-card]", `kartu-${k}-${theme}-1280.png`);
    }
    await go("#/chat");
    out[`sidebar-${theme}`] = await page.evaluate(`({groups:[...document.querySelectorAll("[data-channel-group]")].map(g=>g.dataset.channelGroup),filter:!![...document.querySelectorAll('[aria-label="Filter by channel"] button')].length,filterBtns:[...document.querySelectorAll('[aria-label="Filter by channel"] button')].map(b=>b.textContent.trim()),starred:/Starred/.test(document.querySelector("aside[data-sidebar-mode]")?.innerText??"")})`);
    await shoot("aside[data-sidebar-mode]", `sidebar-all-${theme}-1280.png`);
    await page.evaluate(`[...document.querySelectorAll('[aria-label="Filter by channel"] button')].find(b=>b.textContent.trim().toLowerCase()==="whatsapp")?.click()`); await sleep(500);
    out[`sidebar-wa-${theme}`] = await page.evaluate(`[...document.querySelectorAll("aside[data-sidebar-mode] a, aside[data-sidebar-mode] [data-conversation-id]")].length`);
    await shoot("aside[data-sidebar-mode]", `sidebar-whatsapp-${theme}-1280.png`);
    await go("#/inbox");
    out[`inbox-${theme}`] = await page.evaluate(`[...document.querySelectorAll("[data-inbox-item]")].map(i=>({t:i.innerText.slice(0,60),done:i.hasAttribute("data-done"),btns:[...i.querySelectorAll("button,a")].map(b=>b.textContent.trim()).filter(Boolean)}))`);
    await shoot(null, `inbox-${theme}-1280.png`);
  }
  writeFileSync(join(here, "ukur.json"), JSON.stringify(out, null, 1));
  console.log(JSON.stringify(out, null, 1));
  page.close();
} finally {
  electron.kill(); await sleep(1500);
  try { rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 }); } catch {}
}
