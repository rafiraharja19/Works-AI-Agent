/**
 * Uji kartu rail 6.3 (Context, Connectors, Background) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712: bar Context
 * di header, titik status Connectors, durasi + tombol Stop Background, ringkasan "N finished". Data seed SEMENTARA (WORKS_DATA_DIR):
 * satu tugas berjalan dan dua selesai ditambahkan langsung ke DB sementara itu.
 *
 *   node test/p6-3-kartu-interaksi.mjs   (butuh `npm run build` di apps/ui; P63_OUT = folder screenshot)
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
const agentDir = join(repoRoot, "services", "agent");

const dataDir = mkdtempSync(join(tmpdir(), "works-p63-"));
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
// Dijalankan SETELAH aplikasi naik: backend menandai tugas `running` yatim sebagai failed saat start.
// Isi: satu tugas berjalan (9 menit) dan dua selesai; model percakapan dipasang agar batas konteks dikenal (bar Context tampil).
const seedBg = `
import sys, datetime
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
import background, model_registry
conv = db.scalar("SELECT id FROM conversations ORDER BY rowid LIMIT 1")
db.execute("UPDATE conversations SET model_override = ? WHERE id = ?", (next(iter(model_registry.MODELS)), conv))
now = datetime.datetime.now(datetime.timezone.utc)
run = background._create("bg", "Menjalankan run_offline_tests.py penuh", conv)
db.execute("UPDATE background_runs SET created_at=? WHERE id=?", ((now - datetime.timedelta(minutes=9)).isoformat(), run["id"]))
for title in ("Cek tautan dokumen", "Rangkum log CI"):
    done = background._create("bg", title, conv)
    db.execute("UPDATE background_runs SET status='completed', finished_at=? WHERE id=?", (now.isoformat(), done["id"]))
print(conv)
`;
const seedPy = () => execFileSync(python, ["-I", "-c", seedBg], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, encoding: "utf8" }).trim().split("\n").pop();
let convId = "";

const port = 19000 + Math.floor(Math.random() * 900);
const work = mkdtempSync(join(tmpdir(), "works-p63-kerja-"));
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P63_OUT ?? join(repoRoot, "docs", "status", "uji-14b", "p6-3");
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
const shot = async (name) => writeFileSync(join(outDir, `p6-3-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const openChat = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
};
const section = (label) => `document.querySelector('[data-session-rail] section[aria-label="${label}"]')`;

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await openChat(convId);
  await waitFor(() => ev(`!!${section("Background tasks")}`));
  await sleep(600);

  // Context: bar 56×4 radius 2 di header (mockup `.bar`)
  const bar = await ev(`(() => { const m = ${section("Context")}?.querySelector('[role="meter"]'); if (!m) return null; const r = m.getBoundingClientRect(); return { w: r.width, h: r.height, rad: getComputedStyle(m).borderRadius, now: m.getAttribute("aria-valuenow"), level: m.dataset.level }; })()`);
  check("Context: bar 56×4 radius 2 di header", bar !== null && bar.w === 56 && bar.h === 4 && bar.rad === "2px", JSON.stringify(bar));
  check("Context: warna bar mengikuti ambang", bar !== null && ["ok", "warn", "high"].includes(bar.level), JSON.stringify(bar));

  // Connectors: titik status 6px per baris
  const dots = await ev(`[...(${section("Connectors")}?.querySelectorAll("li > span[aria-hidden]") ?? [])].map((d) => { const r = d.getBoundingClientRect(); return [r.width, r.height]; })`);
  check("Connectors: titik status 6px per baris", dots.length > 0 && dots.every(([w, h]) => w === 6 && h === 6), JSON.stringify(dots));

  // Background: durasi tabular-nums, Stop 16px (kotak 6px), ringkasan "2 finished"
  const bg = await ev(`(() => { const s = ${section("Background tasks")}; const dur = [...s.querySelectorAll("span")].find((x) => /^\\d+m$/.test(x.textContent.trim())); const stop = s.querySelector("button[aria-label^='Stop']"); const inner = stop?.firstElementChild?.getBoundingClientRect(); const box = stop?.getBoundingClientRect(); return { dur: dur?.textContent.trim(), tabular: Boolean(dur) && getComputedStyle(dur).fontVariantNumeric.includes("tabular"), stop: box && [box.width, box.height], inner: inner && [inner.width, inner.height], finished: s.innerText.includes("2 finished") }; })()`);
  check("Background: durasi tabular-nums", Boolean(bg?.dur) && bg.tabular, JSON.stringify(bg));
  check("Background: Stop 16px dengan kotak 6px", bg?.stop?.[0] === 16 && bg.stop[1] === 16 && bg.inner?.[0] === 6 && bg.inner[1] === 6, JSON.stringify(bg));
  check("Background: ringkasan \"2 finished\"", Boolean(bg?.finished), JSON.stringify(bg));

  await shot(`${tag}-rail`);
  const inside = await ev(`(() => { const r = ${section("Context")}.getBoundingClientRect(); return r.left >= 0 && r.right <= innerWidth; })()`);
  check("rail tetap di dalam viewport", inside, `${width}px`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  convId = seedPy();
  await sleep(500);
  for (const theme of ["light", "dark"]) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
