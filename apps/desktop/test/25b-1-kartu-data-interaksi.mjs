/**
 * 25b.1 Kartu data sederhana: bandingkan lima kartu (featured, compare, kpi, progress, status) di aplikasi Electron nyata
 * dengan mockup tab 1, 2, 3, 4, 16, tema light dan dark, lebar 1280 dan 720. WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25b-1-kartu-data-interaksi.mjs docs/status/komparasi/bukti/fase-25b-1   (butuh `npm run build -w @works/ui`)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";
import { diffMetrics, openMockupBrowser } from "./mockup-ukur.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-1"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-1-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Data palsu, sama dengan isi mockup supaya tinggi baris bisa dibandingkan.
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Kartu data"})
cid = conv["id"]
names = ["Ollama", "LM Studio", "llama.cpp"]
rows = [["Install", "One installer", "One installer", "Build or download binary"], ["Model downloads", "From Works", "In its own app", "Manual"], ["Server", "Starts on login", "Start in app", "Command line"], ["License", "MIT", "Proprietary (free)", "MIT"]]
artifacts = [
  {"type": "featured-card", "title": "Ollama", "subtitle": "Run models on your own computer", "url": "https://ollama.com", "description": "Ollama runs open models like Llama, Qwen, and Gemma locally. Works can use it as a provider without an API key."},
  {"type": "comparison-card", "title": "Local model runners", "items": [{"name": n, "url": "https://example.com", "attributes": [{"label": r[0], "value": r[i + 1]} for r in rows]} for i, n in enumerate(names)]},
  {"type": "kpi-card", "title": "This week", "items": [{"label": "Revenue", "value": "$48.2k", "change": "+12%", "trend": "up"}, {"label": "Orders", "value": "1,284", "change": "-3%", "trend": "down"}, {"label": "Refund rate", "value": "1.9%", "change": "No change", "trend": "neutral"}]},
  {"type": "progress", "title": "Book translation", "items": [{"label": "Translate chapters", "value": 72, "caption": "18 of 25 chapters"}, {"label": "Review glossary", "value": 40}, {"label": "Proofread", "value": 0, "caption": "Starts after review"}]},
  {"type": "status", "title": "Release 1.12.0", "items": [{"label": "Build installer", "status": "completed", "detail": "Done in 4 min"}, {"label": "Upload to release", "status": "active", "detail": "12 of 40 MB"}, {"label": "Notify testers", "status": "pending"}, {"label": "Update docs site", "status": "failed", "detail": "Permission denied"}]},
]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Show me the cards"})
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Here you go.", "parent_id": u["id"], "artifacts": artifacts})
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

// Metrik satu elemen; kunci sama di mockup dan aplikasi, angka toleransi 0,5 px, warna harus persis.
const MET = `(el) => { const cs = getComputedStyle(el), n = (v) => Math.round(parseFloat(v) * 10) / 10, r = el.getBoundingClientRect(), bt = n(cs.borderTopWidth), bl = n(cs.borderLeftWidth); return {
  h: n(r.height), padT: n(cs.paddingTop), padL: n(cs.paddingLeft), mt: n(cs.marginTop), gap: cs.columnGap === "normal" ? 0 : n(cs.columnGap),
  fs: n(cs.fontSize), fw: cs.fontWeight, mono: /mono/i.test(cs.fontFamily), color: cs.color, bg: cs.backgroundColor, radius: Math.min(n(cs.borderTopLeftRadius), 999),
  bt, btc: bt ? cs.borderTopColor : "-", bl, blc: bl ? cs.borderLeftColor : "-" }; }`;
// edge.*: jarak isi ke tepi kartu (isi harus menempel tepi seperti mockup).
const PUT = `const M = ${MET}, out = {};
  const put = (p, el, keys) => { const o = M(el); for (const k of keys.split(" ")) out[p + "." + k] = o[k]; };
  const edge = (first, last) => { const c = root.getBoundingClientRect(), a = first.getBoundingClientRect(), z = last.getBoundingClientRect(), n = (v) => Math.round(v * 10) / 10; out["edge.left"] = n(a.left - c.left); out["edge.right"] = n(c.right - a.right); out["edge.bottom"] = n(c.bottom - z.bottom); };
  const TEXT = "fs fw color", BOX = "h padT padL bt btc";
  put("card", root, "bg radius bt btc");`;

// Tiap kartu: ukuran yang sama untuk elemen setara; hanya cara mengambil elemennya yang beda.
const MEASURE = {
  featured: `edge(e.sec0, e.sec1); put("sec", e.sec0, "h padT padL"); put("headline", e.line, "bt btc"); put("sub", e.sub, TEXT); put("desc", e.desc, TEXT + " mt"); put("foot", e.sec1, BOX); put("btn", e.btn, "h padL fs fw color bg radius");`,
  compare: `edge(e.scroll, e.scroll); put("corner", e.corner, "h padT padL"); put("head", e.head, "h padT padL"); put("link", e.link, TEXT); put("rowhead", e.rowHead, TEXT + " padT padL bt btc"); put("cell", e.cell, TEXT + " h padT padL bt btc bg"); out["rowhead.w"] = Math.round(e.rowHead.getBoundingClientRect().width);`,
  kpi: `edge(e.grid, e.grid); put("cell", e.cells[1], "h padT padL bl blc bg radius"); put("label", e.cells[1].children[0], TEXT); put("value", e.cells[1].children[1], TEXT + " mt h"); put("up", e.cells[0].children[2], TEXT + " mt gap"); put("down", e.cells[1].children[2], TEXT); put("flat", e.cells[2].children[2], TEXT); out["cell.dy"] = Math.round(e.cells[1].getBoundingClientRect().top - e.cells[0].getBoundingClientRect().top);`,
  progress: `edge(e.rows[0], e.rows[2]); put("row0", e.rows[0], "h padT padL"); put("row1", e.rows[1], BOX); put("label", e.label, TEXT); put("pct", e.pct, TEXT + " mono"); put("bar", e.bar, "h mt bg radius"); put("fill", e.bar.firstElementChild, "h bg"); put("caption", e.caption, TEXT + " mt"); out["fill.pct"] = Math.round(e.bar.firstElementChild.getBoundingClientRect().width / e.bar.getBoundingClientRect().width * 100);`,
  status: `edge(e.rows[0], e.rows[3]); put("row0", e.rows[0], "h padT padL gap"); put("row1", e.rows[1], BOX); put("row2", e.rows[2], "h"); for (const [i, n] of ["completed", "active", "pending", "failed"].entries()) { const d = e.dot(e.rows[i]); put("dot-" + n, d, "h bg"); out["dot-" + n + ".round"] = parseFloat(getComputedStyle(d).borderTopLeftRadius) >= 4; } out["dot.w"] = Math.round(e.dot(e.rows[0]).getBoundingClientRect().width); put("label", e.label(e.rows[0]), TEXT); put("detail", e.detail(e.rows[0]), TEXT); put("faildetail", e.detail(e.rows[3]), TEXT); put("word", e.rows[0].lastElementChild, TEXT);`,
};
const MK_PICK = {
  featured: `const s = root.querySelectorAll('.sec'); return { line: s[0], sec0: s[0], sec1: s[1], sub: s[0].querySelector('.hint'), desc: s[0].querySelector('p'), btn: s[1].querySelector('.btn') };`,
  compare: `const th = root.querySelectorAll('thead th'); return { scroll: root.querySelector('.scroll-x'), corner: th[0], head: th[1], link: th[1].querySelector('a'), rowHead: root.querySelector('tbody th'), cell: root.querySelector('tbody td') };`,
  kpi: `const g = root.querySelector('.kpi'); return { grid: g, cells: g.children };`,
  progress: `const rows = root.querySelectorAll('.sec.pr'); return { rows, label: rows[0].querySelector('.top b'), pct: rows[0].querySelector('.top code'), bar: rows[0].querySelector('.bar'), caption: rows[0].querySelector('small') };`,
  status: `return { rows: root.querySelectorAll('.r'), dot: (r) => r.querySelector('.st i'), label: (r) => r.querySelector('.l b'), detail: (r) => r.querySelector('.l small') };`,
};
const APP_PICK = {
  featured: `return { line: root.querySelector('[data-chat-block-body]'), sec0: w.children[0], sec1: w.children[1], sub: w.children[0].children[0], desc: w.children[0].children[1], btn: w.querySelector('a') };`,
  compare: `return { scroll: w, corner: w.querySelector('thead td'), head: w.querySelector('thead th'), link: w.querySelector('thead th a'), rowHead: w.querySelector('tbody th'), cell: w.querySelector('tbody td') };`,
  kpi: `return { grid: w, cells: w.firstElementChild.children };`,
  progress: `const rows = w.children, r = rows[0]; return { rows, label: r.children[0].children[0], pct: r.children[0].children[1], bar: r.querySelector('[role="progressbar"]'), caption: r.children[2] };`,
  status: `return { rows: w.children, dot: (r) => r.children[0], label: (r) => r.children[1].children[0], detail: (r) => r.children[1].children[1] };`,
};
const CARDS = [["featured", "featured-card"], ["compare", "comparison-card"], ["kpi", "kpi-card"], ["progress", "progress"], ["status", "status"]];
const MOCKUP_EXPR = (tab) => `(() => { const root = document.querySelector('#root section.ab'); ${PUT} const e = (() => { ${MK_PICK[tab]} })(); ${MEASURE[tab]} return out; })()`;
const APP_EXPR = (tab, type) => `(() => { const root = document.querySelector('[data-chat-block="${type}"]'); ${PUT} const w = root.querySelector('[data-chat-block-body]').firstElementChild; const e = (() => { ${APP_PICK[tab]} })(); ${MEASURE[tab]} return out; })()`;

// Selisih yang bukan milik irisan ini dicatat sebagai info [tab, kunci, alasan], bukan kegagalan.
// Diputuskan pemilik 2026-12-02: komponen dan token bersama dipertahankan seperti aplikasi.
const LINE = "line-height token skala teks vs 1,45 bawaan mockup";
const INFO = [
  ["featured", /^btn./, "primitif Button bersama (secondary sm: 28 px, 12/600, bg surface-2)"],
  ["featured", /^foot.h$/, "tinggi mengikuti Button bersama (28 px)"],
  ["featured", /^sec.h$/, LINE],
  ["kpi", /^(value|cell).h$/, LINE],
  ["progress", /^row0.h$/, LINE],
  ["progress", /^fill.bg$/, "token bg-accent aplikasi = --accent-link (sama dengan bar kuis 25b.4); mockup --accent"],
  ["status", /^row[012].h$/, LINE],
  ["status", /^dot-failed.bg$/, "token --status-danger aplikasi berbeda dari --danger mockup"],
];
function cmp(tab, mk, app) {
  const all = diffMetrics(mk, app);
  const why = (d) => INFO.find(([t, re]) => (t === "*" || t === tab) && re.test(d.key))?.[2];
  return { hard: all.filter((d) => !why(d)), info: all.filter(why).map((d) => ({ ...d, why: why(d) })) };
}
const mockupFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");
const mockupBrowser = await openMockupBrowser();
const clipShot = async (type, name) => {
  await ev(`document.querySelector('[data-chat-block="${type}"]').scrollIntoView({ block: "center", behavior: "instant" })`);
  await sleep(300);
  const r = await ev(`(() => { const el = document.querySelector('[data-chat-block="${type}"]'); const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height }; })()`);
  await sleep(150);
  const { data } = await page.send("Page.captureScreenshot", { format: "png", clip: { ...r, scale: 1 } });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};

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

  for (const theme of ["light", "dark"]) {
    for (const vp of [{ label: "1280", width: 1280 }, { label: "720", width: 720 }]) {
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
      await page.send("Page.reload");
      await page.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: 1000, deviceScaleFactor: 1, mobile: false });
      const ready = await waitFor(() => ev(`${JSON.stringify(CARDS.map((c) => c[1]))}.every((t) => document.querySelector('[data-chat-block="' + t + '"]'))`), 30000);
      check(`${theme}/${vp.label}: lima kartu tampil`, ready);
      await ev(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)})`);
      await sleep(2000); // sapaan pembuka dan gulir otomatis selesai dulu
      for (const [tab, type] of CARDS) {
        const key = `${theme}-${vp.label}-${tab}`;
        await clipShot(type, key);
        const mk = await mockupBrowser.measure({ file: mockupFile, hash: `v=${tab}&mode=new&w=${vp.label}&theme=${theme}&bare=1`, width: vp.width, expr: MOCKUP_EXPR(tab), shot: join(outDir, `mockup-${key}.png`) });
        const app = await ev(APP_EXPR(tab, type));
        const { hard, info } = cmp(tab, mk, app);
        report.mockup[key] = { mockup: mk, app, hard, info };
        check(`${theme}/${vp.label}: kartu ${tab} cocok dengan mockup`, hard.length === 0, hard);
      }
      check(`${theme}/${vp.label}: progressbar berlabel`, await ev(`[...document.querySelectorAll('[data-chat-block="progress"] [role="progressbar"]')].map((b) => b.getAttribute("aria-label") + ":" + b.getAttribute("aria-valuenow")).join() === "Translate chapters:72,Review glossary:40,Proofread:0"`));
      check(`${theme}/${vp.label}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    }
  }
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-1.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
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
process.exit(0); // timer pembersih profil mockup-ukur bisa gagal rm di Windows
