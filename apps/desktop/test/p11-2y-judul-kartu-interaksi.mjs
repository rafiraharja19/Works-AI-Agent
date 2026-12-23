/**
 * Uji 11.2y (judul kelompok + warna kartu grouped): Electron nyata lewat CDP, Settings/Tasks/Knowledge/Inbox;
 * terang+gelap, 1280 dan 1712; PNG + metrik (JSON). Data SEMENTARA (WORKS_DATA_DIR). Tanpa DB nyata.
 * Env: P112Y_TAG (sebelum|sesudah), P112Y_OUT (folder keluaran), P112Y_UI_DIR (dist yang dimuat).
 *   node test/p11-2y-fondasi-interaksi.mjs   (butuh vite build di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112y-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P112Y_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P112Y_TAG ?? "sesudah";
const outDir = process.env.P112Y_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p11-2y-${tag}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));


const METRICS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const rgb = (c) => (c.match(/[\\d.]+/g) || []).map(Number);
  const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return +((x + 0.05) / (y + 0.05)).toFixed(2); };
  const cs = (e) => getComputedStyle(e);
  const root = document.querySelector("[data-settings-page]") ?? document;
  const heads = [...root.querySelectorAll(".bg-grouped h2")].filter((e) => vis(e) && !e.closest("section.overflow-hidden"));
  const cards = [...root.querySelectorAll("section.overflow-hidden, li[data-inbox-item]")].filter(vis);
  const card = cards[0];
  const page = card?.closest(".bg-grouped") ?? null;
  const cardBg = card ? cs(card).backgroundColor : null;
  const pageBg = page ? cs(page).backgroundColor : null;
  const fg = card ? cs(card.querySelector("label, span, h2") ?? card).color : null;
  const noteEl = [...root.querySelectorAll(".bg-grouped h2 > span")].find(vis);
  const body = card?.querySelector("label, span.break-words");
  return {
    headings: heads.slice(0, 3).map((e) => ({ t: e.textContent.trim().slice(0, 24), size: cs(e).fontSize, weight: cs(e).fontWeight, color: cs(e).color })),
    bodyPx: body ? cs(body).fontSize : null,
    cardBg, pageBg, fg,
    cardVsPage: cardBg && pageBg ? ratio(rgb(cardBg), rgb(pageBg)) : null,
    fgOnCard: fg && cardBg ? ratio(rgb(fg), rgb(cardBg)) : null,
    note: noteEl ? { weight: cs(noteEl).fontWeight, size: cs(noteEl).fontSize, color: cs(noteEl).color } : null,
    cards: cards.length,
    overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  };
})()`;

const PAGES = [
  ["settings-general", "#/settings?section=appearance"],
  ["settings-personal", "#/settings?section=personal"],
  ["settings-models", "#/settings?section=models"],
  ["tasks-scheduled", "#/tasks?tab=scheduled"],
  ["tasks-reminders", "#/tasks?tab=reminders"],
  ["tasks-workflows", "#/tasks?tab=workflows"],
  ["knowledge-memory", "#/knowledge?tab=memory"],
  ["inbox", "#/inbox"],
];

async function pass() {
  for (const theme of ["terang", "gelap"]) {
    const t = theme === "terang" ? "light" : "dark";
    console.log(`\n== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(t)}), window.works.desktop.setTheme(${JSON.stringify(t)}), location.hash = "#/inbox")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    for (const w of (process.env.P112Y_WIDTHS ?? "1280,1712").split(",").map(Number)) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(500);
      for (const [name, hash] of PAGES) {
        await ev(`location.hash = ${JSON.stringify(hash)}`);
        await sleep(1800);
        const key = `${name}-${w}-${theme}`;
        const m = await ev(METRICS);
        metrics[key] = m;
        await shot(key);
        if (tag === "sesudah") {
          const h = m.headings[0];
          const want = name.startsWith("settings") ? "14px" : "15px";
          check(`${key}: judul ${want}/600 (atau tanpa judul kelompok)`, !h || h.size === want && h.weight === "600", JSON.stringify(h));
          if (m.note) check(`${key}: penjelas 400, ukuran judul, muted`, m.note.weight === "400" && m.note.size === h.size && m.note.color !== h.color, JSON.stringify(m.note));
          check(`${key}: kartu beda dari latar`, m.cards === 0 || (m.cardVsPage !== null && m.cardVsPage > 1.0 && m.cardBg !== m.pageBg), `${m.cardBg} vs ${m.pageBg} (${m.cardVsPage})`);
          check(`${key}: teks di kartu >= 4.5:1, tanpa gulir mendatar`, m.cards === 0 || (m.fgOnCard >= 4.5 && !m.overflowX), `${m.fgOnCard} ${m.overflowX}`);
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
  const post = (path, body) => ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + window.works.token }, body: ${JSON.stringify(JSON.stringify(body))} }).then((r) => r.json())`);
  const notify = { channels: ["history"], on: ["completed", "failed", "needs_approval"] };
  await post("/api/schedule/jobs", { name: "Morning summary", instruction: "Summarize my notes.", schedule_kind: "daily", schedule_spec: { time: "07:30" }, catch_up: "run_once", max_seconds: 600, max_steps: 4, notify, mode: "manual" });
  await post("/api/workflows", { name: "Release notes", steps: [{ id: "draft", type: "agent", instruction: "Draft release notes." }] });
  await pass();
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
