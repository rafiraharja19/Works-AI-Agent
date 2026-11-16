/**
 * Uji 11.2t1 (tab Tasks: Scheduled, Workflows, Activity, Notifications, Audit log): Electron nyata lewat CDP, keadaan kosong dan berisi, form;
 * terang+gelap, 1280 dan 1712; PNG + metrik (JSON). Data SEMENTARA (WORKS_DATA_DIR). Tanpa DB nyata.
 * Env: P112T1_TAG (sebelum|sesudah), P112T1_OUT (folder keluaran), P112T1_UI_DIR (dist yang dimuat).
 *   node test/p11-2t1-fondasi-interaksi.mjs   (butuh vite build di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112t1-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P112T1_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P112T1_TAG ?? "sesudah";
const outDir = process.env.P112T1_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const metrics = {};
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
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
const shot = async (name) => writeFileSync(join(outDir, `p11-2t1-${tag}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

// Metrik isi halaman (di luar toolbar): tombol, input/select, ukuran teks terkecil, tab toolbar.
const METRICS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const main = document.querySelector("header.app-toolbar")?.parentElement ?? document.body;
  const body = [...main.querySelectorAll("*")].filter((e) => !e.closest("header.app-toolbar") && vis(e));
  const px = (e, p) => parseFloat(getComputedStyle(e)[p]);
  const buttons = body.filter((e) => e.tagName === "BUTTON" && e.textContent.trim() && !e.getAttribute("role") && e.textContent.trim() !== "Browse…"); // L3.13a: Browse… do PathPicker (32 px, size md) memang di luar skala 11.2t0
  const inputs = body.filter((e) => (e.tagName === "INPUT" && e.type === "text") || (e.tagName === "BUTTON" && e.getAttribute("role") === "combobox" && e.textContent.trim() !== "Agent step")); // L4.7b: combobox kompak editor langkah workflow (28 px)
  const texts = body.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  const tabs = [...document.querySelectorAll("header.app-toolbar [role=radio]")];
  const uniq = (a) => [...new Set(a)].sort((x, y) => x - y);
  return {
    buttonH: uniq(buttons.map((e) => Math.round(e.getBoundingClientRect().height))),
    buttonFont: uniq(buttons.map((e) => px(e, "fontSize"))),
    // Input tanpa bingkai di dalam pembungkus DateTimeField: ukur pembungkusnya (itu kotak yang terlihat).
    inputH: uniq(inputs.map((e) => Math.round((getComputedStyle(e).borderTopWidth === "0px" ? e.parentElement : e).getBoundingClientRect().height))),
    inputFont: uniq(inputs.map((e) => px(e, "fontSize"))),
    textFonts: uniq(texts.map((e) => px(e, "fontSize"))),
    minText: Math.min(...texts.map((e) => px(e, "fontSize"))),
    tabFont: uniq(tabs.map((e) => px(e, "fontSize"))),
    tabH: uniq(tabs.map((e) => Math.round(e.getBoundingClientRect().height))),
    contentW: Math.round((document.querySelector(".max-w-3xl")?.getBoundingClientRect().width) ?? 0),
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
})()`;

const TABS = [
  ["scheduled", "#/tasks?tab=scheduled"],
  ["workflows", "#/tasks?tab=workflows"],
  ["activity", "#/tasks?tab=activity"],
  ["notifications", "#/tasks?tab=notifications"],
  ["audit", "#/tasks?tab=audit"],
];
const clickText = (text) => ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); b?.click(); return !!b; })()`);
const gate = (key, m) => {
  check(`${key}: tombol 30 px/13 px`, m.buttonH.every((h) => h === 30) && m.buttonFont.every((f) => f === 13), JSON.stringify([m.buttonH, m.buttonFont]));
  check(`${key}: input/select 32 px/14 px`, m.inputH.every((h) => h === 32) && m.inputFont.every((f) => f === 14 || f === 13), JSON.stringify([m.inputH, m.inputFont]));
  check(`${key}: teks terkecil >= 12 px`, m.minText >= 12, String(m.minText));
  check(`${key}: lebar isi 768, tanpa gulir mendatar`, m.contentW === 768 && !m.overflowX, `${m.contentW} ${m.overflowX}`);
  check(`${key}: judul kelompok di luar kartu`, m.headingOutside, String(m.headingOutside));
};
const HEAD = `(() => { const h = [...document.querySelectorAll(".page-scale h2")]; return h.length > 0 && h.every((e) => !e.closest("section")); })()`;

async function snap(label, key, withGate = true) {
  await sleep(900);
  const m = await ev(METRICS);
  m.headingOutside = await ev(HEAD);
  metrics[`${label}-${key}`] = m;
  await shot(`${label}-${key}`);
  if (withGate && tag === "sesudah") gate(`${label}-${key}`, m);
}

async function pass(label) {
  for (const theme of ["terang", "gelap"]) {
    const t = theme === "terang" ? "light" : "dark";
    console.log(`\n== ${label} / tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(t)}), window.works.desktop.setTheme(${JSON.stringify(t)}), location.hash = "#/inbox")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    for (const w of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      for (const [name, hash] of TABS) {
        await ev(`location.hash = ${JSON.stringify(hash)}`);
        await waitFor(() => ev(`!!document.querySelector("header.app-toolbar h1")`), 15_000);
        await sleep(900);
        const key = `${name}-${w}-${theme}`;
        await snap(label, key);
        if (label === "berisi") {
          if (name === "scheduled") {
            await clickText("New scheduled task");
            await snap(label, `scheduled-form-${w}-${theme}`);
            await clickText("Cancel");
            await clickText("Edit");
            await snap(label, `scheduled-edit-${w}-${theme}`);
            await clickText("Cancel");
            await clickText("History");
            await snap(label, `scheduled-history-${w}-${theme}`);
          }
          if (name === "workflows") {
            await clickText("Edit");
            await snap(label, `workflows-edit-${w}-${theme}`);
            await clickText("Close");
          }
        }
      }
    }
    await page.send("Emulation.clearDeviceMetricsOverride");
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await pass("kosong");
  const post = (path, body) => ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + window.works.token }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const notify = { channels: ["history"], on: ["completed", "failed", "needs_approval"] };
  await post("/api/schedule/jobs", { name: "Morning summary", instruction: "Summarize the files in my notes folder and list anything due this week.", schedule_kind: "daily", schedule_spec: { time: "07:30" }, catch_up: "run_once", max_seconds: 600, max_steps: 4, notify, mode: "manual" });
  await post("/api/schedule/jobs", { name: "Weekly cleanup", instruction: "Sort the Downloads folder into subfolders by file type.", schedule_kind: "weekly", schedule_spec: { days: [1, 4], time: "18:00" }, catch_up: "skip", max_seconds: 900, max_steps: 8, notify, mode: "plan" });
  await post("/api/workflows", { name: "Weekly research", steps: [{ id: "research", type: "agent", instruction: "Find three articles about {{input}}." }, { id: "check", type: "approval", message: "Continue?" }] });
  await post("/api/workflows", { name: "Release notes", steps: [{ id: "draft", type: "agent", instruction: "Draft release notes." }] });
  await pass("berisi");
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  writeFileSync(join(outDir, `metrik-${tag}.json`), JSON.stringify(metrics, null, 1));
  try { page?.close?.(); } catch {}
  electron.kill();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} lulus`);
  for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
  process.exit(failed.length ? 1 : 0);
}
