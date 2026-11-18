// Harness uji Electron U-tasks. Pakai: node harness.mjs <skenario> <outDir>
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
const repo = "D:/VSCode/Works-AI-Agent/.claude/worktrees/fase-22u-tasks-b12de4";
const desktop = join(repo, "apps/desktop");
const { connectPage } = await import(pathToFileURL(join(desktop, "test/cdp.mjs")).href);
const python = "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe";
const scenario = process.argv[2] ?? "bug";
const out = process.argv[3] ?? "out";
mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const dataDir = mkdtempSync(join(tmpdir(), "works-utasks-"));
execFileSync(python, ["-I", join(repo, "services/agent/scripts/manual/seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19100 + Math.floor(Math.random() * 800);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(join(desktop, "x.js"))("electron"), [desktop], { env, stdio: "inherit" });
const waitFor = async (fn, t = 20000) => { const end = Date.now() + t; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch (e) { globalThis.lastErr = String(e); } await sleep(200); } return null; };
let page;
try {
  page = await waitFor(() => connectPage(port), 90000); if (!page) { console.log("connect fail", globalThis.lastErr); electron.kill(); process.exit(1); }
  const ev = (e) => page.evaluate(e);
  await waitFor(() => ev(`!!window.works?.apiBase`));
  const shot = async (n) => writeFileSync(join(out, n + ".png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
  const metrics = () => ev(`(() => { const d = document.scrollingElement; return JSON.stringify({ docScrollTop: d.scrollTop, docScrollH: d.scrollHeight, innerH: innerHeight, bodyScrollTop: document.body.scrollTop, scrollers: [...document.querySelectorAll("*")].filter((e) => e.scrollTop > 0).map((e) => e.tagName + "." + (e.className||"").toString().slice(0,40) + ":" + e.scrollTop).slice(0,6) }); })()`);
  const theme = process.env.THEME ?? "light";
  const width = Number(process.env.WIDTH ?? 1280);
  console.log("harness theme"); await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), void window.works.desktop.setTheme(${JSON.stringify(theme)}), 1)`); console.log("theme ok");
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  const go = async (hash) => { for (let i = 0; i < 4; i++) { try { await page.send("Page.bringToFront", {}, 5000).catch(() => {}); await ev(`location.hash = ${JSON.stringify(hash)}`); await page.send("Page.reload"); await waitFor(() => ev(`document.readyState === "complete" && !!window.works?.apiBase`)); await sleep(1500); return; } catch (e) { console.log("retry go", hash, String(e).slice(0, 80)); await sleep(2000); } } throw new Error("go gagal " + hash); };
  const clickBtn = (re) => ev(`(() => { const b = [...document.querySelectorAll("button")].find((b) => ${re}.test(b.textContent.trim())); if (!b) return false; b.click(); return true; })()`);
  const lib = { ev, shot, metrics, go, clickBtn, sleep, waitFor, theme, width, out, page };
  const mod = await import(pathToFileURL(join(process.argv[1], "..", `sc-${scenario}.mjs`)).href);
  await mod.default(lib);
} finally {
  try { page?.close?.(); } catch {}
  electron.kill();
}
process.exit(0);
