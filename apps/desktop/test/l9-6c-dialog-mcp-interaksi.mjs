/**
 * Uji L9.6c: dialog Approve MCP server + rincian server dengan perintah panjang (github) di Electron nyata, terang+gelap, 1280 dan 760 px. Data SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/l9-6c-dialog-mcp-interaksi.mjs   (butuh `npm run build` di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-l9-6c-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
let page;

async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `l9-6c-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));


const outDirDocs = join(repoRoot, "docs", "status", "komparasi", "bukti", "l9-6");
mkdirSync(outDirDocs, { recursive: true });
const docShot = async (name) => writeFileSync(join(outDirDocs, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  return true;
}
const CMD = "docker run -i --rm -e GITHUB_PERSONAL_ACCESS_TOKEN -e GITHUB_READ_ONLY=1 ghcr.io/github/github-mcp-server@sha256:f6056fc1a1b2c3d4e5f60718293a4b5c6d7e8f9012345678abcdef0123456789 stdio --read-only --toolsets=pull_requests";
const SERVER = { id: "github", transport: "stdio", command: "docker", args: CMD.split(" ").slice(1), cwd: null, url: null, env_refs: {}, trust: "ask", status: "pending", auth: "none", oauth: null, reapproval: 0, runtime: { connected: false, tools: [], needs_sign_in: true, error: "needs_sign_in" },
  manifest: { transport: "stdio", command_line: CMD, package: "ghcr.io/github/github-mcp-server", pinned_version: null, trust: "ask", env: [{ name: "GITHUB_PERSONAL_ACCESS_TOKEN", ref: "secret:x", set: false, per_server: true }], warnings: [],
    catalog: { risk: "medium", summary: "MCP server over stdio: runs `" + CMD + "` on this computer; needs GITHUB_PERSONAL_ACCESS_TOKEN." } } };
async function installMcpMock() {
  await ev(`(() => {
    const realFetch = window.fetch.bind(window);
    const data = { servers: [${JSON.stringify(SERVER)}] };
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (url.includes("/api/mcp/servers") && (!init || !init.method || init.method === "GET")) return Promise.resolve(new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } }));
      return realFetch(input, init);
    };
  })()`);
}
async function suite(theme, w) {
  console.log(`
== ${theme} ${w}px ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/settings?section=chat")`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1500);
  await installMcpMock();
  await ev(`location.hash = "#/settings?section=access"`);
  check(`${theme} ${w}: baris github tampil`, !!(await waitFor(() => ev(`document.body.innerText.includes("github")`), 15_000)));
  await sleep(1200);
  await click(`[...document.querySelectorAll("li")].find((li) => li.textContent.includes("github"))?.querySelectorAll("button")[1]`);
  check(`${theme} ${w}: rincian terbuka`, !!(await waitFor(() => ev(`!!document.querySelector('[role=region][aria-label="Settings for github"]')`), 5000)));
  await sleep(400);
  const det = await ev(`(() => { const r = document.querySelector('[role=region][aria-label="Settings for github"]'); const pre = r.querySelector("pre"); const d = r.getBoundingClientRect(); return { preScroll: pre.scrollWidth > pre.clientWidth, preFits: pre.getBoundingClientRect().right <= d.right + 1, pageScroll: document.documentElement.scrollWidth > innerWidth, risk: r.innerText.match(/Risk:.*/)?.[0] }; })()`);
  check(`${theme} ${w}: perintah bergulir di dalam kartu`, det.preFits && !det.pageScroll, JSON.stringify(det));
  check(`${theme} ${w}: Risk tanpa perintah`, !!det.risk && !det.risk.includes("docker"), det.risk);
  await ev(`document.querySelector('[role=region][aria-label="Settings for github"]')?.scrollIntoView({ block: "center" })`);
  await sleep(300);
  await docShot(`daftar-${theme}-${w}`);
  await click(`[...document.querySelectorAll('[role=region][aria-label="Settings for github"] button')].find((b) => b.textContent.trim() === "Approve") ?? [...document.querySelectorAll("li button")].find((b) => b.textContent.trim() === "Approve")`);
  check(`${theme} ${w}: dialog Approve terbuka`, !!(await waitFor(() => ev(`!!document.querySelector('[role=alertdialog]')`), 5000)));
  await sleep(500);
  const dlg = await ev(`(() => { const d = document.querySelector('[role=alertdialog]'); const r = d.getBoundingClientRect(); const pre = d.querySelector("pre"); const p = pre.getBoundingClientRect(); const out = d.innerText.replace(pre.innerText, ""); return { dw: Math.round(r.width), vw: innerWidth, inView: r.left >= 0 && r.right <= innerWidth, preInside: p.left >= r.left && p.right <= r.right, scrolls: pre.scrollWidth > pre.clientWidth, outsideHasCmd: out.includes("docker run"), risk: out.match(/Risk:.*/)?.[0] }; })()`);
  check(`${theme} ${w}: dialog dalam layar, blok bergulir`, dlg.inView && dlg.preInside && dlg.scrolls, JSON.stringify(dlg));
  check(`${theme} ${w}: perintah hanya di blok, Risk tanpa perintah`, !dlg.outsideHasCmd && !!dlg.risk, dlg.risk);
  await docShot(`dialog-${theme}-${w}`);
  await click(`[...document.querySelectorAll('[role=alertdialog] button')].find((b) => b.textContent.trim() === "Cancel")`);
  await sleep(300);
}
try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) for (const w of [1280, 760]) await suite(theme, w);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
