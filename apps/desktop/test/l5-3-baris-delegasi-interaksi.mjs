/**
 * Uji interaksi 14b-L L5.3 (baris delegasi "Profil · tugas") di Electron nyata lewat CDP, terang dan gelap.
 * Stream tiruan: frame subagent_activity dengan dan tanpa `task`, task panjang (ellipsis + tooltip), running → completed.
 * Data seed SEMENTARA (mkdtemp), tidak menyentuh data nyata/demo pemilik.
 *
 *   node test/l5-3-baris-delegasi-interaksi.mjs   (butuh `npm run build` di apps/ui; L53_OUT = folder screenshot)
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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
const dataDir = mkdtempSync(join(tmpdir(), "works-l53-"));
execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.L53_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => {
  await page.send("Page.bringToFront").catch(() => {});
  writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
};
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + Math.min(12, r.width / 2), y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const push = (frame) => ev(`window.__push(${JSON.stringify(frame)})`);
const LONG = "Bandingkan harga GPU cloud untuk tiga penyedia utama, lalu rangkum selisihnya per jam dan per bulan dalam satu tabel";

async function startTurn() {
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1200);
  await ev(`(() => {
    window.__sent = [];
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      window.__sent.push(1);
      const enc = new TextEncoder();
      let controller;
      const body = new ReadableStream({ start(c) { controller = c; } });
      window.__push = (frame) => controller.enqueue(enc.encode("data: " + JSON.stringify(frame) + String.fromCharCode(10, 10)));
      window.__close = () => controller.close();
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "t-l53" } }));
    };
  })()`);
  await click(`document.querySelector("[data-composer-input]")`);
  await page.send("Input.insertText", { text: "uji delegasi" });
  for (let attempt = 0; attempt < 5 && !(await ev(`window.__sent.length >= 1`)); attempt++) {
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: String.fromCharCode(13) });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
    await waitFor(() => ev(`window.__sent.length >= 1`), 4000);
  }
  await waitFor(() => ev(`typeof window.__push === "function"`));
}

async function suite(theme) {
  console.log(`\n== ${theme} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const profiles = await ev(`fetch(window.works.apiBase + "/api/subagents/profiles", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json())`);
  const named = (profiles.profiles ?? []).filter((p) => p.icon && p.tint);
  console.log("  profil dengan ikon/tint:", JSON.stringify(named.slice(0, 3).map((p) => [p.name, p.icon, p.tint])));
  const [a, b] = [named[0]?.name ?? "researcher", named[1]?.name ?? "coder"];
  await startTurn();
  await push({ type: "subagent_activity", run_id: "r1", profile: a, status: "running", tokens: null, task: "Harga GPU" });
  await push({ type: "subagent_activity", run_id: "r2", profile: b, status: "running", tokens: null, task: LONG });
  await push({ type: "subagent_activity", run_id: "r3", profile: "run-lama", status: "completed", tokens: 400 });
  await waitFor(() => ev(`document.querySelectorAll("[data-subagent-row]").length === 3`));
  await sleep(800);
  const info = await ev(`[...document.querySelectorAll("[data-subagent-row]")].map((li) => { const s = li.querySelector("span.truncate"); const av = li.querySelector("[role=img]"); return { text: s.textContent, title: s.title, clipped: s.scrollWidth > s.clientWidth, av: av.getBoundingClientRect().width + "x" + av.getBoundingClientRect().height, running: av.hasAttribute("data-running"), anim: getComputedStyle(av).animationName }; })`);
  console.log("  baris:", JSON.stringify(info));
  check("baris 1: 'Profil · tugas' + avatar berdenyut", info[0].text === `${a} · Harga GPU` && info[0].running && info[0].anim.includes("subagent-avatar-run"));
  check("baris 2: task panjang terpotong ellipsis, tooltip = teks penuh", info[1].clipped && info[1].title === `${b} · ${LONG}`);
  check("baris 3: tanpa task tetap nama profil, avatar diam", info[2].text === "run-lama" && info[2].title === "run-lama" && !info[2].running);
  await shot(`${theme}-running`);
  await push({ type: "subagent_activity", run_id: "r1", profile: a, status: "completed", tokens: 900, task: "Harga GPU" });
  check("selesai: avatar berhenti berdenyut", !!(await waitFor(() => ev(`!document.querySelector("[data-subagent-row][data-status=completed] [role=img]").hasAttribute("data-running")`), 4000)));
  await shot(`${theme}-selesai`);
  await ev(`window.__close()`);
}

try {
  const end = Date.now() + 90_000;
  while (!(await listTargets(port).then((t) => t.some((x) => x.url.startsWith("app://works/"))).catch(() => false))) {
    if (Date.now() > end) throw new Error("jendela Works tidak muncul");
    await sleep(300);
  }
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await waitFor(() => ev(`!!window.works?.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  console.error("GAGAL:", error?.stack ?? error);
  results.push({ name: "skrip", ok: false });
} finally {
  try {
    await ev(`window.works.desktop.quit()`);
  } catch {
    /* sudah mati */
  }
  await sleep(2000);
  try {
    execFileSync("taskkill", ["/pid", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    /* sudah mati */
  }
}
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} OK`);
process.exit(bad.length ? 1 : 0);
