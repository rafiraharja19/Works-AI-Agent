/**
 * Uji 5.5 (baris riwayat terpilih dan titik status) di Electron nyata lewat CDP, terang dan gelap, lebar 1280 dan 1712:
 * baris terpilih memakai latar surface-2 rata (tanpa box-shadow), titik 8px di kanan judul dengan warna per keadaan
 * (generating, awaiting_input, unread), dan ikon status tanpa animasi pada pembungkusnya (36.0h). Data seed SEMENTARA.
 *
 *   node test/p5-5-riwayat-interaksi.mjs   (butuh `npm run build` di apps/ui; P55_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p55-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
// Seed tanpa baris generating: tandai satu percakapan (data SEMENTARA) supaya ketiga keadaan titik tampil.
execFileSync(python, ["-I", "-c", "import sqlite3,sys,datetime as d;c=sqlite3.connect(sys.argv[1]+'/works.db');i=c.execute('select id from conversations where ai_status=\\'idle\\' and unread=0 order by id limit 1').fetchone()[0];ids=[r[0] for r in c.execute('select id from conversations order by id')];now=d.datetime.now(d.timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ');c.execute('update conversations set ai_status=?, ai_status_at=? where id=?',('generating',now,ids[1]));c.execute('update conversations set unread=0 where id=?',(ids[-1],));c.execute('update conversations set ai_status=?, unread=1 where id=?',('idle',ids[0]));c.commit()", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P55_OUT ?? join(here, "out", "shots");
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

async function suite(theme, width) {
  console.log(`\n== tema ${theme} lebar ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sidebarCollapsed", "0"), localStorage.setItem("works.sidebarRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-sidebar-recents] [class*=history-row]") && document.readyState === "complete"`));
  await sleep(1000);
  const info = await ev(`(() => {
    const root = document.querySelector("[data-sidebar-recents]");
    const dots = [...root.querySelectorAll("[data-conv-dot]")].map((d) => {
      const cs = getComputedStyle(d);
      const row = d.parentElement;
      const title = row.querySelector("button");
      return {
        lamp: d.dataset.convDot,
        status: d.dataset.status,
        w: cs.width,
        h: cs.height,
        bg: cs.backgroundColor,
        anim: cs.animationName,
        dotRightOfTitle: d.getBoundingClientRect().left >= title.getBoundingClientRect().right - 1,
      };
    });
    const selected = root.querySelector('[aria-current="page"]')?.parentElement;
    const sel = selected && getComputedStyle(selected);
    return {
      dots,
      selBg: sel?.backgroundColor ?? null,
      selShadow: sel?.boxShadow ?? null,
      selColor: sel?.color ?? null,
      selected: !!selected,
    };
  })()`);
  const dots = info.dots;
  const lamps = new Set(dots.map((d) => d.lamp));
  check(`${theme} ${width}: tiga keadaan titik ada (generating, awaiting_input, unread)`, ["generating", "awaiting_input", "unread"].every((l) => lamps.has(l)), [...lamps].join(","));
  check(`${theme} ${width}: ikon status 16px`, dots.length > 0 && dots.every((d) => d.w === "16px" && d.h === "16px"), JSON.stringify(dots.map((d) => [d.w, d.h])));
  const expected = { generating: ["working"], awaiting_input: ["question", "approval"], unread: ["unread", "failed"] };
  check(`${theme} ${width}: ikon sesuai keadaan`, dots.every((d) => expected[d.lamp]?.includes(d.status)), JSON.stringify(dots.map((d) => [d.lamp, d.status])));
  check(`${theme} ${width}: titik di kanan judul`, dots.length > 0 && dots.every((d) => d.dotRightOfTitle));
  check(`${theme} ${width}: pembungkus ikon tanpa animasi (gerak hanya pada gambarnya)`, dots.every((d) => d.anim === "none"), dots.map((d) => d.anim).join(","));
  check(`${theme} ${width}: baris terpilih tanpa box-shadow`, info.selected && info.selShadow === "none", String(info.selShadow));
  await shot(`p5-5-riwayat-${theme}-${width}`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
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
