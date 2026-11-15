/**
 * Uji Electron nyata untuk splash (14b-L L7.1): terang, gelap, reduced motion, galat, dan fade keluar ke "UI" (server HTTP palsu lewat
 * WORKS_UI_URL). Tangkapan layar ke SPLASH_OUT (bawaan: docs/status/uji-14b-l/l7-1). Data sementara lewat WORKS_DATA_DIR, DB nyata tidak disentuh.
 * Jalankan: `node test/splash-interaksi.mjs` di apps/desktop (butuh Electron terpasang dan Python backend; Windows).
 */
import assert from "node:assert/strict";
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.env.SPLASH_OUT || join(repoRoot, "docs", "status", "uji-14b-l", "l7-1");
mkdirSync(outDir, { recursive: true });
const electronPath = createRequire(import.meta.url)("electron");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const kill = (child) => {
  try {
    execFileSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    /* sudah mati */
  }
};
const BG = { light: "rgb(255, 255, 255)", dark: "rgb(28, 28, 30)" };

async function run(label, { theme, reduced = false, python, failed = false }) {
  const dataDir = mkdtempSync(join(tmpdir(), "works-splash-"));
  mkdirSync(join(dataDir, "desktop"), { recursive: true });
  writeFileSync(join(dataDir, "desktop", "desktop-state.json"), JSON.stringify({ theme }));
  const uiPort = await freePort();
  const debugPort = await freePort();
  // "UI" palsu: latar sama dengan tema, supaya kilatan (bila ada) terlihat sebagai beda warna.
  const ui = createServer((_req, res) => {
    setTimeout(() => res.writeHead(200, { "content-type": "text/html" }).end(`<body style="margin:0;background:${BG[theme]};color:#888;font:15px system-ui"><p style="padding:80px">UI palsu siap</p>`), 0);
  }).listen(uiPort, "127.0.0.1");
  const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(debugPort), WORKS_UI_URL: `http://127.0.0.1:${uiPort}`, WORKS_TEST_RECOVERY_RESPONSE: "1" };
  delete env.ELECTRON_RUN_AS_NODE;
  if (python) env.WORKS_PYTHON = python;
  const child = spawn(electronPath, [desktopDir], { env, stdio: "ignore" });
  const result = { label, frames: [] };
  try {
    let page;
    for (let i = 0; i < 100 && !page; i++) {
      try {
        const targets = await listTargets(debugPort);
        if (targets.some((t) => t.type === "page" && t.url.startsWith("data:text/html"))) page = await connectPage(debugPort, { urlIncludes: "data:text/html" });
      } catch {
        /* belum siap */
      }
      if (!page) await sleep(100);
    }
    assert.ok(page, `${label}: splash tidak muncul`);
    await page.send("Runtime.enable");
    await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: reduced ? "reduce" : "no-preference" }] });
    for (let i = 0; i < 50 && !(await page.evaluate("!!document.querySelector('.logo svg path')").catch(() => false)); i++) await sleep(100); // dokumen splash selesai dimuat
    const probe = await page.evaluate(`(() => { const l = document.querySelector('.logo'); const cs = getComputedStyle(l); return { bg: getComputedStyle(document.body).backgroundColor, anim: cs.animationName, dur: cs.animationDuration, svg: !!l.querySelector('svg path'), h1: document.querySelector('h1').textContent, p: document.querySelector('p').textContent.slice(0,400), csp: document.querySelector('meta[http-equiv]').content, scripts: document.scripts.length }; })()`);
    result.probe = probe;
    assert.equal(probe.bg, BG[theme]);
    assert.equal(probe.anim, failed ? "none" : reduced ? "wpulse" : "wspin");
    assert.equal(probe.dur, failed ? "0s" : "1.2s");
    assert.ok(probe.svg && probe.scripts === 0);
    // satu bingkai di tengah putaran (lompat + putar terlihat), lalu tangkapan
    await sleep(150);
    if (!reduced && !failed) await page.evaluate(`document.getAnimations().forEach((a) => { a.pause(); a.currentTime = 150; })`); // bingkai tetap: naik + miring, sama di tiap tema
    const shot = await page.send("Page.captureScreenshot", { format: "png" });
    writeFileSync(join(outDir, `${label}.png`), Buffer.from(shot.data, "base64"));
    if (python && !failed) {
      // opasitas isi splash selama fade keluar (backend siap, lalu 250 ms, lalu UI dimuat) sampai dokumen berganti
      for (let i = 0; i < 2000; i++) {
        const t = await listTargets(debugPort);
        const url = t.find((x) => x.type === "page")?.url ?? "";
        if (url.startsWith("http://127.0.0.1")) break;
        const faded = await page.evaluate(`getComputedStyle(document.querySelector('main')).opacity`).catch(() => null);
        if (faded !== null && result.frames.at(-1) !== Number(faded)) result.frames.push(Number(faded));
        await sleep(30);
      }
    }
  } finally {
    kill(child);
    ui.close();
  }
  return result;
}

const venv = join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe");
const mainVenv = "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"; // checkout utama (hanya dibaca)
const python = process.env.WORKS_PYTHON || [venv, mainVenv].find((p) => existsSync(p));
const results = [];
// Backend nyata sebentar lagi siap; splash dimulai langsung. Galat: Python tidak ada.
for (const theme of ["light", "dark"]) {
  results.push(await run(`splash-${theme}`, { theme, python }));
  results.push(await run(`splash-${theme}-reduced-motion`, { theme, reduced: true, python }));
}
results.push(await run("splash-galat-dark", { theme: "dark", python: join(tmpdir(), "tidak-ada", "python.exe"), failed: true }));
writeFileSync(join(outDir, "hasil.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
