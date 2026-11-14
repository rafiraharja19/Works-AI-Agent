/**
 * Uji 11.2t0 (fondasi halaman Tasks/Knowledge): Electron nyata lewat CDP. Reminders, Tasks/Scheduled, Knowledge/Memory, Settings/Appearance;
 * terang+gelap, 1280 dan 1712; PNG + metrik (JSON). Data SEMENTARA (WORKS_DATA_DIR). Tanpa DB nyata.
 * Env: P112T0_TAG (sebelum|sesudah), P112T0_OUT (folder keluaran), P112T0_UI_DIR (dist yang dimuat).
 *   node test/p11-2t0-fondasi-interaksi.mjs   (butuh vite build di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112t0-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P112T0_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P112T0_TAG ?? "sesudah";
const outDir = process.env.P112T0_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p11-2t0-${tag}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

// Metrik isi halaman (di luar toolbar): tombol, input/select, ukuran teks terkecil, tab toolbar.
const METRICS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const main = document.querySelector("header.app-toolbar")?.parentElement ?? document.body;
  const body = [...main.querySelectorAll("*")].filter((e) => !e.closest("header.app-toolbar") && vis(e));
  const px = (e, p) => parseFloat(getComputedStyle(e)[p]);
  const buttons = body.filter((e) => e.tagName === "BUTTON" && e.textContent.trim() && !e.getAttribute("role"));
  const inputs = body.filter((e) => (e.tagName === "INPUT" && e.type === "text") || (e.tagName === "BUTTON" && e.getAttribute("role") === "combobox"));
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

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  // Seed pengingat lewat API lokal: satu prioritas tinggi berulang, satu biasa, satu selesai.
  const post = (path, body) => ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + window.works.token }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  await post("/api/reminders", { title: "Bayar sewa kantor", detail: "Transfer sebelum tanggal 5", due_at: new Date(Date.now() + 86400000).toISOString(), priority: "high", recurrence: "monthly" });
  await post("/api/reminders", { title: "Kirim laporan mingguan", detail: null, due_at: null, priority: "medium", recurrence: "none" });
  const done = await post("/api/reminders", { title: "Perpanjang domain", detail: "Sudah dibayar", due_at: null, priority: "low", recurrence: "none" });
  const id = done.reminder?.id ?? done.id;
  if (id) await post(`/api/reminders/${id}/complete`, { is_completed: true });

  const PAGES = [
    ["reminders", "#/tasks?tab=reminders"],
    ["tasks-scheduled", "#/tasks?tab=scheduled"],
    ["knowledge-memory", "#/knowledge?tab=memory"],
    ["settings-appearance", "#/settings/appearance"],
  ];
  for (const theme of ["terang", "gelap"]) {
    const t = theme === "terang" ? "light" : "dark";
    console.log(`\n== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(t)}), window.works.desktop.setTheme(${JSON.stringify(t)}), location.hash = "#/inbox")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    for (const w of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      for (const [name, hash] of PAGES) {
        await ev(`location.hash = ${JSON.stringify(hash)}`);
        await waitFor(() => ev(`!!document.querySelector("header.app-toolbar h1") || !!document.querySelector("[role=dialog]")`), 15_000);
        await sleep(1200);
        const key = `${name}-${w}-${theme}`;
        const m = await ev(METRICS);
        metrics[key] = m;
        await shot(key);
        if (tag === "sesudah" && name === "reminders") {
          check(`${key}: tombol 30 px/13 px`, m.buttonH.every((h) => h === 30) && m.buttonFont.every((f) => f === 13), JSON.stringify([m.buttonH, m.buttonFont]));
          check(`${key}: input/select 32 px/14 px`, m.inputH.every((h) => h === 32) && m.inputFont.every((f) => f === 14), JSON.stringify([m.inputH, m.inputFont]));
          check(`${key}: teks terkecil >= 12 px`, m.minText >= 12, String(m.minText));
          check(`${key}: tab toolbar 13 px`, m.tabFont.every((f) => f === 13), JSON.stringify(m.tabFont));
          check(`${key}: lebar isi 768, tanpa gulir mendatar`, m.contentW === 768 && !m.overflowX, `${m.contentW} ${m.overflowX}`);
        }
        if (tag === "sesudah" && (name === "tasks-scheduled" || name === "knowledge-memory")) {
          check(`${key}: tab 13 px, lebar 768, tanpa gulir mendatar`, m.tabFont.every((f) => f === 13) && m.contentW === 768 && !m.overflowX, JSON.stringify([m.tabFont, m.contentW, m.overflowX]));
        }
      }
      // Reminders: keadaan edit (form di dalam daftar).
      await ev(`location.hash = "#/tasks?tab=reminders"`);
      await sleep(1000);
      await ev(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Edit")?.click()`);
      await sleep(700);
      await shot(`reminders-edit-${w}-${theme}`);
    }
    await page.send("Emulation.clearDeviceMetricsOverride");
  }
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
