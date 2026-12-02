/**
 * 25b.9 Pratinjau berkas kantor: uji Electron nyata (xlsx palsu) dibandingkan dengan mockup tab "office" (#8),
 * tema light dan dark, lebar 1280 dan 720. WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25b-9-pratinjau-kantor-interaksi.mjs docs/status/komparasi/bukti/fase-25b-9   (butuh `npm run build -w @works/ui`)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";
import { diffMetrics, openMockupBrowser } from "./mockup-ukur.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-9"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19259;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-9-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Satu percakapan dengan satu berkas xlsx palsu: 3 lembar, lembar pertama >500 baris agar kaki tampil.
const seedCode = `
import os, sys
from pathlib import Path
import openpyxl
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Penjualan November"})
cid = conv["id"]
fdir = db.files_dir() / "ai-generated" / cid
fdir.mkdir(parents=True, exist_ok=True)
wb = openpyxl.Workbook()
ws = wb.active
ws.title = "Orders"
ws.append(["Date", "City", "Orders", "Revenue"])
cities = ["Jakarta", "Bandung", "Surabaya", "Medan"]
for i in range(600):
    ws.append([f"2026-11-{1 + i % 28:02d}", cities[i % 4], 40 + i % 90, "$" + format(5000 + i * 37, ",")])
for name in ("Returns", "Summary"):
    w = wb.create_sheet(name)
    w.append(["City", "Count"])
    w.append(["Jakarta", 12])
wb.save(fdir / "sales-november.xlsx")
size = (fdir / "sales-november.xlsx").stat().st_size
artifacts = [{"type": "file", "name": "sales-november.xlsx", "storage_path": f"ai-generated/{cid}/sales-november.xlsx", "mime_type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "size": size}]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Buat laporan penjualan"})
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Berikut berkasnya.", "parent_id": u["id"], "artifacts": artifacts})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], cid))
print(cid)
`;
const convId = execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" }).trim().split(/\r?\n/).pop();

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const ev = (expr) => page.evaluate(expr);
const report = { checks: {}, mockup: {} };
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};
const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
async function waitFor(fn, timeout = 30000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      // ulangi
    }
    await sleep(150);
  }
  return null;
}
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
async function clickCenter(sel) {
  const pt = await ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "center" }); const r = el.getBoundingClientRect(); return r.width ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null; })()`);
  if (!pt) return false;
  await mouse("mouseMoved", pt.x, pt.y, 0);
  await mouse("mousePressed", pt.x, pt.y);
  await mouse("mouseReleased", pt.x, pt.y, 0);
  return true;
}

// Metrik per elemen: fungsi sama untuk mockup dan app, hanya pemilih yang beda. Angka toleransi 0,5 px; warna dan bobot harus persis.
const METRICS = `(els) => {
  const cs = (el) => getComputedStyle(el);
  const n = (v) => Math.round(parseFloat(v) * 10) / 10;
  const out = {};
  const box = (k, el, props) => { for (const p of props) { const v = cs(el)[p]; out[k + "." + p] = /px$/.test(v) ? n(v) : v; } };
  box("seg", els.seg, ["paddingTop", "paddingLeft", "columnGap", "borderTopLeftRadius", "backgroundColor"]);
  box("tab", els.tab, ["paddingTop", "paddingLeft", "fontSize", "fontWeight", "color", "backgroundColor", "borderTopLeftRadius"]);
  box("sec", els.sec, ["paddingTop", "paddingLeft", "borderTopWidth", "borderTopColor"]);
  box("th", els.th, ["fontSize", "fontWeight", "color", "backgroundColor", "paddingTop", "paddingLeft", "borderTopWidth", "borderTopColor", "position"]);
  box("thn", els.thn, ["textAlign"]);
  box("td", els.td, ["fontSize", "fontWeight", "color", "paddingTop", "paddingLeft", "borderTopWidth", "borderTopColor", "textAlign"]);
  box("tdn", els.tdn, ["textAlign"]);
  box("foot", els.foot, ["fontSize", "color", "paddingTop", "paddingLeft", "borderTopWidth", "borderTopColor"]);
  return out;
}`;
const MOCKUP_Q = `(() => { const r = document.querySelector('#root section.ab'), q = (s) => r.querySelector(s), secs = r.querySelectorAll(':scope > .sec');
  return (${METRICS})({ seg: q('.seg'), tab: q('.seg button[aria-checked=true]'), sec: secs[0], th: q('.otab thead th'), thn: q('.otab thead th:last-child'), td: q('.otab tbody td'), tdn: q('.otab tbody td.n'), foot: secs[secs.length - 1] }); })()`;
const APP_Q = `(() => { const r = document.querySelector('[data-file-preview-dialog]'), q = (s) => r.querySelector(s), seg = q('[role=tablist]');
  return (${METRICS})({ seg, tab: q('[role=tablist] [role=tab][aria-selected=true]'), sec: seg.parentElement, th: q('thead th'), thn: q('thead th:last-child'), td: q('tbody td'), tdn: q('tbody td:last-child'), foot: [...r.querySelectorAll('p')].find((p) => /^Showing /.test(p.textContent)) }); })()`;
const mockupBrowser = await openMockupBrowser();

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 60000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  page.on((evt) => {
    if (evt.method === "Runtime.consoleAPICalled" && evt.params?.type === "error") consoleErrors.push(evt.params.args?.map((a) => a.value ?? a.description).join(" ") ?? "error");
    if (evt.method === "Runtime.exceptionThrown") consoleErrors.push(evt.params?.exceptionDetails?.text ?? "exception");
  });
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60000);
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelectorAll('[data-file-result]').length >= 1`), 30000);
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  const opened = await clickCenter(`document.querySelector('[data-file-result] button:last-of-type')`);
  const tableReady = await waitFor(() => ev(`!!document.querySelector('[data-file-preview-dialog] tbody td')`), 20000);
  check("xlsx terbuka dan tabel tampil", opened && tableReady);

  for (const theme of ["light", "dark"]) {
    await ev(`(async () => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
    for (const vp of [{ label: "1280", width: 1280 }, { label: "720", width: 720 }]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(400);
      const app = await ev(APP_Q);
      await shot(`${theme}-${vp.label}`);
      const mk = await mockupBrowser.measure({
        file: join(repoRoot, "docs", "design", "mockup-komponen-chat.html"),
        hash: `v=office&mode=new&w=${vp.label}&theme=${theme}&bare=1`,
        width: vp.width,
        expr: MOCKUP_Q,
        shot: join(outDir, `mockup-${theme}-${vp.label}.png`),
      });
      const diffs = diffMetrics(mk, app);
      report.mockup[`${theme}-${vp.label}`] = { mockup: mk, app, diffs };
      check(`${theme}/${vp.label}: pratinjau cocok dengan mockup tab 8`, diffs.length === 0, diffs);
      check(`${theme}/${vp.label}: tanpa scroll horizontal halaman`, !(await ev("document.documentElement.scrollWidth > window.innerWidth")));
    }
  }

  // Tab lembar lewat papan ketik: ArrowRight memilih lembar berikut.
  await ev(`document.querySelector('[data-file-preview-dialog] [role=tab][aria-selected=true]').focus()`);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 });
  const moved = await waitFor(() => ev(`[...document.querySelectorAll('[data-file-preview-dialog] [role=tab]')].find((el) => el.textContent.trim() === 'Returns')?.getAttribute('aria-selected') === 'true'`), 3000);
  check("ArrowRight memilih lembar Returns", moved);
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-9.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
  mockupBrowser.close();
  try {
    electron.kill();
  } catch {
    // abaikan
  }
  await sleep(500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan jika masih terkunci sebentar
  }
}

if (failures.length) {
  console.error("\nGAGAL:", failures.join("\n"));
  process.exit(1);
}
console.log(`\nSEMUA LULUS (${Object.keys(report.checks).length} cek). Bukti: ${outDir}`);
