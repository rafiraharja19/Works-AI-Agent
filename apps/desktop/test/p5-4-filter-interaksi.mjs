/**
 * Uji 5.4 (filter kanal) di Electron nyata lewat CDP, terang dan gelap, lebar 1280 dan 1712, plus sidebar sempit (label satu baris).
 * Filter = Segmented 4.5 bawaan, di bawah label "Recents", margin 2px 6px 6px, satu baris, klik memfilter. Data seed SEMENTARA.
 *
 *   node test/p5-4-filter-interaksi.mjs   (butuh `npm run build` di apps/ui; P54_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p54-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
// Bahan uji: tiga kanal (Desktop, Telegram, WhatsApp) agar filter muncul.
execFileSync(python, ["-I", "-c", [
  "import sqlite3,sys",
  "c=sqlite3.connect(sys.argv[1]+'/works.db')",
  "ids=[r[0] for r in c.execute('select id from conversations order by id')]",
  "[c.execute('update conversations set origin_channel=? where id=?',('telegram',i)) for i in ids[:3]]",
  "[c.execute('update conversations set origin_channel=? where id=?',('whatsapp',i)) for i in ids[3:5]]",
  "c.commit()",
].join(";"), dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` - ${detail}` : ""}`);
};
const outDir = process.env.P54_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

const GROUP = `[role="radiogroup"][aria-label="Filter by channel"]`;
const probe = `(() => {
  const root = document.querySelector("[data-sidebar-recents]");
  const group = root.querySelector('${GROUP}');
  const recents = [...root.querySelectorAll("p")].find((p) => p.textContent.trim() === "Recents");
  const firstSection = root.querySelector("[data-channel-group]");
  const radios = group ? [...group.querySelectorAll('[role="radio"]')] : [];
  return {
    hasGroup: !!group,
    belowRecents: !!(group && recents && (recents.compareDocumentPosition(group) & 4)),
    aboveSections: !!(group && firstSection && (group.compareDocumentPosition(firstSection) & 4)),
    margin: group && getComputedStyle(group).margin,
    rows: group ? new Set(radios.map((r) => Math.round(r.getBoundingClientRect().top))).size : 0,
    checked: radios.filter((r) => r.getAttribute("aria-checked") === "true").map((r) => r.textContent.trim()),
  };
})()`;

async function suite(theme, width) {
  console.log(`\n== tema ${theme} lebar ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sidebarCollapsed", "0"), localStorage.setItem("works.sidebarRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector('${GROUP}') && document.readyState === "complete"`));
  await sleep(800);
  const info = await ev(probe);
  check(`${theme} ${width}: filter ada`, info.hasGroup);
  check(`${theme} ${width}: filter di bawah label Recents, di atas kanal`, info.belowRecents && info.aboveSections);
  check(`${theme} ${width}: margin 2px 6px 6px`, info.margin === "2px 6px 6px", String(info.margin));
  check(`${theme} ${width}: satu baris (tanpa wrap)`, info.rows === 1, `baris=${info.rows}`);
  check(`${theme} ${width}: All terpilih`, info.checked.join() === "All", info.checked.join());
  const lab = await ev(`(() => { const g = document.querySelector('${GROUP}'); const radios = [...g.querySelectorAll('[role="radio"]')]; return { size: getComputedStyle(radios[0]).fontSize, ellipsis: Object.fromEntries(radios.map((r) => [r.textContent.trim(), r.scrollWidth > r.clientWidth + 1])) } })()`);
  check(`${theme} ${width}: label 11px`, lab.size === "11px", lab.size);
  console.log(`  ellipsis ${theme} ${width}: ${JSON.stringify(lab.ellipsis)}`);
  // Lengket: daftar digulir, filter tetap di atas dan latarnya menutup baris.
  const sticky = await ev(`(async () => { const g = document.querySelector('${GROUP}'); const wrap = g.parentElement; const scroller = wrap.closest(".overflow-y-auto, [class*=overflow-y]") ?? wrap.parentElement; scroller.scrollTop = 400; await new Promise((r) => setTimeout(r, 300)); const top = scroller.getBoundingClientRect().top; return { pos: getComputedStyle(wrap).position, offset: Math.round(wrap.getBoundingClientRect().top - top), bg: getComputedStyle(wrap).backgroundColor, sidebarBg: getComputedStyle(document.querySelector("[data-sidebar-recents]").parentElement).backgroundColor, scrolled: scroller.scrollTop } })()`);
  check(`${theme} ${width}: filter lengket saat digulir`, sticky.pos === "sticky" && sticky.offset <= 1 && sticky.scrolled > 0, JSON.stringify(sticky));
  await shot(`p5-4-filter-${theme}-${width}`);
  await shot(`p5-4-sticky-${theme}-${width}`);
  await ev(`(document.querySelector('${GROUP}').closest("[class*=overflow-y]") ?? {}).scrollTop = 0`);
  // Klik Desktop: hanya kanal Desktop yang tampil.
  await ev(`[...document.querySelectorAll('${GROUP} [role="radio"]')].find((r) => r.textContent.trim() === "Desktop").click()`);
  await sleep(300);
  const filtered = await ev(`(() => ({ checked: [...document.querySelectorAll('${GROUP} [role="radio"]')].filter((r) => r.getAttribute("aria-checked") === "true").map((r) => r.textContent.trim()), sections: [...document.querySelectorAll("[data-sidebar-recents] [data-channel-group]")].map((s) => s.dataset.channelGroup) }))()`);
  check(`${theme} ${width}: klik Desktop memfilter`, filtered.checked.join() === "Desktop" && filtered.sections.every((s) => s === "desktop"), JSON.stringify(filtered));
  await shot(`p5-4-filter-desktop-${theme}-${width}`);
  await ev(`[...document.querySelectorAll('${GROUP} [role="radio"]')].find((r) => r.textContent.trim() === "All").click()`);
  await sleep(200);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) for (const width of [1280, 1712]) await suite(theme, width);
  // Sidebar sempit: lebar wadah filter dipaksa 120px; tiap segmen harus satu baris (ellipsis, bukan wrap).
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector('${GROUP}')`));
  await sleep(600);
  const narrow = await ev(`(() => { const g = document.querySelector('${GROUP}'); g.style.width = "120px"; const radios = [...g.querySelectorAll('[role="radio"]')]; return { heights: radios.map((r) => Math.round(r.getBoundingClientRect().height)), rows: new Set(radios.map((r) => Math.round(r.getBoundingClientRect().top))).size } })()`);
  check("sidebar sempit: satu baris", narrow && narrow.rows === 1 && narrow.heights.every((h) => h <= 28), JSON.stringify(narrow));
  await shot("p5-4-filter-narrow");
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
