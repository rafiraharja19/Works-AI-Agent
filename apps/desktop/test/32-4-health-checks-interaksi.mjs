/**
 * Uji interaksi Fase 32.4 (Health checks) di Electron nyata lewat CDP: kartu Health checks (belum dijalankan, hasil gagal-dulu, jalankan ulang) dan kartu Connection hanya di Developer mode; terang+gelap, 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR); tidak menyentuh %APPDATA%\Works.
 *
 *   node test/32-4-health-checks-interaksi.mjs   (butuh `npm run build` di apps/ui; USET_OUT = folder tangkapan layar)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-32-4-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.USET_OUT ?? join(here, "out", "shots");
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
    await sleep(200);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
let theme = "light";
const shot = async (name) => writeFileSync(join(outDir, `${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
async function clickAt(x, y) {
  await mouse("mouseMoved", x, y, 0);
  await mouse("mousePressed", x, y);
  await mouse("mouseReleased", x, y, 0);
}
const go = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await sleep(1200);
  await waitFor(() => ev(`document.readyState === "complete" && document.body.innerText.length > 20`));
};
/** Kotak elemen pertama yang cocok dengan ekspresi (mengembalikan elemen). */
const rectOf = (pick) => ev(`(() => { const el = (${pick}); if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; })()`);
/** Area klik efektif: dari tengah, geser ke atas/bawah/kiri/kanan sampai elemenFromPoint bukan lagi elemen itu atau turunannya. */
const hitExtent = (pick) => ev(`(() => {
  const el = (${pick}); if (!el) return null;
  el.scrollIntoView({ block: "center" });
  const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
  const probe = (dx, dy) => { let n = 0; while (n < 40 && hit(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n; };
  const up = probe(0, -1), down = probe(0, 1);
  return { h: up + down + 1, up, down };
})()`);

const THEME_SET = (t) => `(localStorage.setItem("works.theme", ${JSON.stringify(t)}), window.works.desktop.setTheme(${JSON.stringify(t)}))`;


try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);

  for (theme of ["light", "dark"]) {
    await ev(THEME_SET(theme));
    for (const width of [720, 1280, 1920]) {
      console.log(`\n== ${theme} ${width} ==`);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`localStorage.setItem("works.developerMode", "0")`);
      await go("#/settings?section=diagnostics");
      await waitFor(() => ev(`!!document.querySelector('[data-testid="health-checks"]')`));
      const dt = await ev(`document.documentElement.dataset.theme ?? document.documentElement.className`);
      const bg = await ev(`getComputedStyle(document.body).backgroundColor`);
      check(`tema ${theme} aktif (${width})`, String(dt).includes(theme), `${dt} ${bg}`);
      check(`Health checks belum dijalankan (${theme} ${width})`, await ev(`document.querySelector('[data-testid="health-checks"]').textContent.includes("Not run yet.")`));
      check(`tanpa Session token/Backend address di luar Developer mode (${theme} ${width})`, await ev(`!/Session token|Backend address/.test(document.body.innerText)`));
      await shot(`health-belum-dijalankan-${width}`);

      const run = await rectOf(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "Run checks")`);
      await clickAt(run.x, run.y);
      const done = await waitFor(() => ev(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim() === "Run again")`), 60_000);
      check(`hasil muncul dan tombol jadi Run again (${theme} ${width})`, !!done);
      const order = await ev(`[...document.querySelectorAll('[data-testid="health-checks"] span')].map((s) => s.textContent.trim()).filter((t) => ["Failed", "Warning", "OK"].includes(t))`);
      const rank = { Failed: 0, Warning: 1, OK: 2 };
      check(`9 hasil, gagal dulu (${theme} ${width})`, order.length === 9 && order.every((t, i) => i === 0 || rank[order[i - 1]] <= rank[t]), order.join(","));
      check(`0 gulir horizontal (${theme} ${width})`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
      await shot(`health-hasil-${width}`);

      await ev(`localStorage.setItem("works.developerMode", "1")`);
      await go("#/settings?section=diagnostics");
      await waitFor(() => ev(`/Session token/.test(document.body.innerText)`));
      check(`baris Address dan Session token muncul di Developer mode (${theme} ${width})`, await ev(`/Session token/.test(document.body.innerText) && /Address/.test(document.body.innerText) && !/shown when Developer mode is on/.test(document.body.innerText)`));
      await shot(`connection-developer-${width}`);
    }
  }
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  electron.kill();
  const bad = results.filter((r) => !r.ok);
  writeFileSync(join(outDir, "hasil.txt"), results.map((r) => `${r.ok ? "OK   " : "GAGAL"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`).join("\n") + `\n\n${results.length - bad.length}/${results.length} lulus\n`);
  console.log(`\n${results.length - bad.length}/${results.length} lulus`);
  process.exit(bad.length ? 1 : 0);
}
