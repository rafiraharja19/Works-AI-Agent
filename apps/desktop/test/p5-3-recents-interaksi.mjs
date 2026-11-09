/**
 * Uji 5.3 (Recents dan grup) di Electron nyata lewat CDP, terang dan gelap, lebar 1280 dan 1712: label "Recents" 12px, judul kanal 12px
 * dengan hover dan jumlah di kanan, label hari 11px, baris menjorok 28px, ikon bintang di Starred, tanpa garis pemisah. Data seed SEMENTARA.
 *
 *   node test/p5-3-recents-interaksi.mjs   (butuh `npm run build` di apps/ui; P53_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p53-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
// Bahan uji grup: beberapa kanal, satu Starred, dan tanggal lama (hanya di data SEMENTARA).
execFileSync(python, ["-I", "-c", [
  "import sqlite3,sys,datetime as d",
  "c=sqlite3.connect(sys.argv[1]+'/works.db')",
  "ids=[r[0] for r in c.execute('select id from conversations order by id')]",
  "iso=lambda n:(d.datetime.now(d.timezone.utc)-d.timedelta(days=n)).strftime('%Y-%m-%dT%H:%M:%SZ')",
  "[c.execute('update conversations set origin_channel=? where id=?',('telegram',i)) for i in ids[:3]]",
  "[c.execute('update conversations set origin_channel=? where id=?',('whatsapp',i)) for i in ids[3:5]]",
  "c.execute('update conversations set pinned=1 where id=?',(ids[5],))",
  "[c.execute('update conversations set last_message_at=? where id=?',(iso(n),i)) for i,n in zip(ids[6:12],[1,1,4,4,20,20])]",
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
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P53_OUT ?? join(here, "out", "shots");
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
  console.log(`
== tema ${theme} lebar ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sidebarCollapsed", "0"), localStorage.setItem("works.sidebarRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-sidebar-recents] [class*=history-row]") && document.readyState === "complete"`));
  await sleep(1000);
  const info = await ev(`(() => {
    const root = document.querySelector("[data-sidebar-recents]");
    const px = (el, p) => getComputedStyle(el)[p];
    const rec = [...root.querySelectorAll("p")].find((p) => p.textContent.trim() === "Recents");
    const grp = root.querySelector("[data-channel-group] > button[aria-expanded]");
    const days = [...root.querySelectorAll("p")].filter((p) => /^(Today|Yesterday|Previous 7 days|Older)$/.test(p.textContent.trim()));
    const chat = root.querySelector("[data-channel-group] [class*=history-row]");
    const starred = [...root.querySelectorAll("p")].find((p) => p.textContent.trim() === "Starred");
    const sections = [...root.querySelectorAll("[data-channel-group]")];
    return {
      rec: rec && px(rec, "fontSize"),
      grp: grp && { size: px(grp, "fontSize"), pad: px(grp, "padding"), radius: px(grp, "borderRadius"), ct: grp.lastElementChild.textContent },
      days: days.map((d) => ({ t: d.textContent.trim(), size: px(d, "fontSize"), pl: px(d, "paddingLeft") })),
      chatPl: chat && px(chat, "paddingLeft"),
      star: starred ? !!starred.querySelector("svg") : null,
      borders: sections.map((s) => px(s, "borderTopWidth")),
      grouped: sections.length,
    };
  })()`);
  check(`${theme} ${width}: label Recents 12px`, info.rec === "12px", String(info.rec));
  if (info.grp) {
    check(`${theme} ${width}: judul kanal 12px, padding 6/10, radius 8, jumlah`, info.grp.size === "12px" && info.grp.pad === "6px 10px" && info.grp.radius === "8px" && /^\d+$/.test(info.grp.ct), JSON.stringify(info.grp));
    check(`${theme} ${width}: baris chat menjorok 28px`, info.chatPl === "28px", String(info.chatPl));
    check(`${theme} ${width}: label hari 11px, kiri 28px`, info.days.length > 0 && info.days.every((d) => d.size === "11px" && d.pl === "28px"), JSON.stringify(info.days));
    check(`${theme} ${width}: tanpa garis pemisah`, info.borders.every((b) => b === "0px"), info.borders.join(","));
  } else console.log("  (seed hanya satu kanal: pemeriksaan grup dilewati)");
  if (info.star !== null) check(`${theme} ${width}: ikon bintang di Starred`, info.star === true);
  await shot(`p5-3-recents-${theme}-${width}`);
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
