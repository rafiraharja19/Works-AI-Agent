/**
 * Uji 11.2t2 (tab Knowledge: Memory, Skills, Catalog, Search): Electron nyata lewat CDP, keadaan kosong dan berisi, form tambah/edit,
 * terang+gelap, 1280 dan 1712; PNG + metrik (JSON). Data SEMENTARA (WORKS_DATA_DIR). Tanpa DB nyata.
 * Env: P112T2_TAG (sebelum|sesudah), P112T2_OUT (folder keluaran), P112T2_UI_DIR (dist yang dimuat).
 *   node test/p11-2t2-tab-knowledge.mjs   (butuh vite build di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112t2-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P112T2_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P112T2_TAG ?? "sesudah";
const outDir = process.env.P112T2_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p11-2t2-${tag}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

// Metrik isi halaman (di luar toolbar): tombol, input/select, ukuran teks terkecil, lebar isi.
const METRICS = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.height > 0; };
  const main = document.querySelector("header.app-toolbar")?.parentElement ?? document.body;
  const body = [...main.querySelectorAll("*")].filter((e) => !e.closest("header.app-toolbar") && vis(e));
  const px = (e, p) => parseFloat(getComputedStyle(e)[p]);
  const buttons = body.filter((e) => e.tagName === "BUTTON" && e.textContent.trim() && !e.getAttribute("role") && !e.closest("[data-code-view]") && !(e.className.includes("flex-1") && e.className.includes("text-left")) && e.textContent.trim() !== "Create tool"); // L4.4a: pemicu baris lipat dan "Create tool" (sm) bukan tombol skala 11.2t0
  const inputs = body.filter((e) => (e.tagName === "INPUT" && (e.type === "text" || e.type === "password")) || (e.tagName === "BUTTON" && e.getAttribute("role") === "combobox") || e.tagName === "TEXTAREA");
  const texts = body.filter((e) => [...e.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim()));
  const uniq = (a) => [...new Set(a)].sort((x, y) => x - y);
  return {
    buttonH: uniq(buttons.map((e) => Math.round(e.getBoundingClientRect().height))),
    buttonFont: uniq(buttons.map((e) => px(e, "fontSize"))),
    inputH: uniq(inputs.filter((e) => e.tagName !== "TEXTAREA").map((e) => Math.round(e.getBoundingClientRect().height))),
    inputFont: uniq(inputs.map((e) => px(e, "fontSize"))),
    minText: Math.min(...texts.map((e) => px(e, "fontSize"))),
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
  const api = (method, path, body) =>
    ev(`fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, headers: { "Content-Type": "application/json", Authorization: "Bearer " + window.works.token }, ${body ? `body: ${JSON.stringify(JSON.stringify(body))}` : ""} }).then((r) => r.json())`);
  const click = (text) => ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); b?.click(); return !!b; })()`);
  const radio = (label) => ev(`(() => { const b = [...document.querySelectorAll("[role=radio]")].find((x) => x.textContent.trim().startsWith(${JSON.stringify(label)}) || x.getAttribute("aria-label") === ${JSON.stringify(label)}); b?.click(); return !!b; })()`);
  const typeInto = (selector, value) => ev(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); if (!i) return false; Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set.call(i, ${JSON.stringify(value)}); i.dispatchEvent(new Event("input", { bubbles: true })); return true; })()`);
  const go = async (hash) => {
    await ev(`location.hash = ${JSON.stringify(hash)}`);
    await waitFor(() => ev(`!!document.querySelector("header.app-toolbar h1")`), 15_000);
    await sleep(1200);
  };

  // Skill contoh: dua folder, dipasang lewat API (jadi usulan); satu disetujui.
  const skillDir = mkdtempSync(join(tmpdir(), "works-p112t2-skill-"));
  const mkSkill = (name, description) => {
    const dir = join(skillDir, name);
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, "SKILL.md"), `---\nname: ${name}\ndescription: ${description}\n---\n\n# ${name}\n\nLangkah singkat untuk contoh.\n`);
    return dir.replaceAll("\\", "/");
  };

  const shotPage = async (name, w, theme, phase) => {
    const key = `${name}-${phase}-${w}-${theme}`;
    const m = await ev(METRICS);
    metrics[key] = m;
    await shot(key);
    if (tag === "sesudah") {
      const headingInCard = await ev(`!!document.querySelector("section.overflow-hidden h2")`);
      const ok = m.buttonH.every((h) => h === 30) && m.buttonFont.every((f) => f === 13) && m.inputH.every((h) => h === 32) && m.inputFont.every((f) => f === 14 || f === 13) && m.minText >= 12 && m.contentW === 768 && !m.overflowX && (!headingInCard || /^(skills|catalog)-/.test(key)); // L4.4a: tab Skills/Catalog kini memakai PaneCard berjudul (seperti Settings)
      check(`${key}: tombol 30/13, input 32/14, teks >= 12, lebar 768, tanpa gulir, judul di luar kartu`, ok, JSON.stringify({ bh: m.buttonH, bf: m.buttonFont, ih: m.inputH, if: m.inputFont, min: m.minText, w: m.contentW, ox: m.overflowX, headingInCard }));
    }
  };

  async function phase(phaseName, steps) {
    for (const theme of ["terang", "gelap"]) {
      const t = theme === "terang" ? "light" : "dark";
      console.log(`\n== ${phaseName} / tema ${theme} ==`);
      await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(t)}), window.works.desktop.setTheme(${JSON.stringify(t)}), location.hash = "#/inbox")`);
      await page.send("Page.reload");
      await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
      await sleep(1500);
      for (const w of [1280, 1712]) {
        await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
        await sleep(500);
        await steps(w, theme);
      }
      await page.send("Emulation.clearDeviceMetricsOverride");
    }
  }

  // Fase 1: kosong.
  await phase("kosong", async (w, theme) => {
    await go("#/knowledge?tab=memory");
    await shotPage("memory", w, theme, "kosong");
    await go("#/knowledge?tab=skills");
    await shotPage("skills", w, theme, "kosong");
    await go("#/knowledge?tab=catalog");
    await radio("Queued");
    await sleep(800);
    await shotPage("catalog-queued", w, theme, "kosong");
    await radio("Installed");
    await sleep(800);
    await shotPage("catalog-installed", w, theme, "kosong");
    await go("#/knowledge?tab=search");
    await shotPage("search", w, theme, "kosong");
  });

  // Seed: memori (3), skill (satu terpasang, satu menunggu).
  await api("POST", "/api/memories", { content: "I prefer short answers in Indonesian.", kind: "preference", importance: 4 });
  await api("POST", "/api/memories", { content: "My main project is Works, an Electron desktop agent.\nIt keeps data locally in SQLite.", kind: "fact", importance: 3 });
  await api("POST", "/api/memories", { content: "Run the offline test suite before opening a pull request.", kind: "procedure", importance: 5 });
  const r1 = await api("POST", "/api/skills/install", { source: "folder", location: mkSkill("weekly-report", "Drafts the weekly report from the tasks finished this week.") });
  await api("POST", "/api/skills/install", { source: "folder", location: mkSkill("invoice-check", "Checks an invoice against the purchase order and lists mismatches.") });
  const ap = await api("POST", "/api/skill-proposals/weekly-report/approve");
  console.log("seed skill:", JSON.stringify(r1).slice(0, 120), JSON.stringify(ap).slice(0, 120));

  // Fase 2: berisi.
  await phase("berisi", async (w, theme) => {
    await go("#/knowledge?tab=memory");
    await shotPage("memory", w, theme, "isi");
    await click("Add memory");
    await sleep(600);
    await shotPage("memory-tambah", w, theme, "isi");
    await click("Close");
    await typeInto("input[placeholder^=Describe]", "answers");
    await click("Search");
    await sleep(1500);
    await shotPage("memory-cari", w, theme, "isi");
    await go("#/knowledge?tab=memory");
    await click("Edit");
    await sleep(700);
    await shotPage("memory-edit", w, theme, "isi");
    await go("#/knowledge?tab=skills");
    await shotPage("skills", w, theme, "isi");
    await click("Review contents");
    await sleep(1200);
    await shotPage("skills-tinjau", w, theme, "isi");
    await click("Install a skill");
    await sleep(600);
    await shotPage("skills-pasang", w, theme, "isi");
    await go("#/knowledge?tab=catalog");
    await shotPage("catalog-recommended", w, theme, "isi");
    await radio("Queued");
    await sleep(800);
    await shotPage("catalog-queued", w, theme, "isi");
    await go("#/knowledge?tab=search");
    await typeInto("input[placeholder^=invoice]", "a");
    await click("Search");
    await sleep(1500);
    await shotPage("search-hasil", w, theme, "isi");
  });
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
