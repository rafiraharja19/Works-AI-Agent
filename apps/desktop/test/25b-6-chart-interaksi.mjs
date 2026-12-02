/**
 * 25b.6 Chart + Parametric: uji interaksi Electron nyata (slider tetikus + papan ketik, legenda, tooltip, Show analysis)
 * + banding piksel dengan mockup komponen chat tab "chart" dan "param", tema light / dark, lebar 1280 dan 720.
 * Trek dan kenop slider (pseudo-element) diukur dari piksel tangkapan layar, dengan pengukur yang sama untuk mockup dan aplikasi.
 *   node apps/desktop/test/25b-6-chart-interaksi.mjs docs/status/komparasi/bukti/fase-25b-6   (butuh `npm run build -w @works/ui`)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets } from "./cdp.mjs";
import { diffMetrics, openMockupBrowser } from "./mockup-ukur.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-6"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-6-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Isi sama dengan mockup: grafik dua seri, parametrik y = a·sin(bx) (slider 70% dan 35%), plus grafik 10 seri untuk lipatan.
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul"]
artifacts = [
    {"type": "chart", "title": "Monthly visitors", "chart_kind": "line", "categories": months,
     "series": [{"name": "Website", "values": [50, 70, 80, 110, 105, 140, 160]}, {"name": "App", "values": [30, 40, 50, 60, 80, 82, 100]}]},
    {"type": "parametric-chart", "title": "y = a\\u00b7sin(bx)", "series": [{"name": "y", "expression": "a*sin(b*x)"}],
     "params": [{"name": "a", "label": "Amplitude a", "min": 0, "max": 2, "default": 1.4, "step": 0.1},
                {"name": "b", "label": "Frequency b", "min": 0, "max": 2.37, "default": 0.83, "step": 0.01}]},
    {"type": "chart", "title": "Ten series", "chart_kind": "bar", "categories": ["Q1", "Q2"],
     "series": [{"name": "Series %d" % i, "values": [i, i + 2]} for i in range(1, 11)]},
]
cid = db.insert("conversations", {"title": "Grafik"})["id"]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Buat grafik"})
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Berikut grafiknya.", "parent_id": u["id"], "artifacts": artifacts})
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
const report = { checks: {}, geometry: {}, mockup: {} };
const failures = [];
const consoleErrors = [];
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};
const capture = async () => (await page.send("Page.captureScreenshot", { format: "png" })).data;
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from(await capture(), "base64"));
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

const KEYS = {
  Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  Tab: { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
  ArrowLeft: { key: "ArrowLeft", code: "ArrowLeft", windowsVirtualKeyCode: 37 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 },
  Home: { key: "Home", code: "Home", windowsVirtualKeyCode: 36 },
  End: { key: "End", code: "End", windowsVirtualKeyCode: 35 },
};
async function press(name) {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...KEYS[name] });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...KEYS[name] });
  await sleep(200);
}
const mouse = (type, x, y, extra = {}) => page.send("Input.dispatchMouseEvent", { type, x, y, ...extra });
const center = async (find) => {
  await ev(`(${find}).scrollIntoView({ block: "center" })`);
  await sleep(300);
  return ev(`(() => { const r = (${find}).getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
};
async function click(find) {
  const p = await center(find);
  await mouse("mouseMoved", ...p);
  await mouse("mousePressed", ...p, { button: "left", clickCount: 1 });
  await mouse("mouseReleased", ...p, { button: "left", clickCount: 1 });
  await sleep(300);
}

const block = (title) => `[...document.querySelectorAll('[data-chat-block]')].find((el) => el.querySelector(':scope > header h3')?.textContent.trim() === ${JSON.stringify(title)})`;
const LINE = block("Monthly visitors");
const PARAM = block("y = a·sin(bx)");
const TEN = block("Ten series");
const slider = (label) => `${PARAM}.querySelector('input[type="range"][aria-label=${JSON.stringify(label)}]')`;
const sliderState = (label) => `(() => { const i = ${slider(label)}; return { value: i.value, shown: i.parentElement.lastElementChild.textContent, fill: i.style.getPropertyValue("--fill"), path: ${PARAM}.querySelector('path.recharts-curve')?.getAttribute("d") + "|" + [...${PARAM}.querySelectorAll('.recharts-yAxis .recharts-cartesian-axis-tick-value')].map((t) => t.textContent).join(",") }; })()`;
const buttonIn = (card, text) => `[...${card}.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`;

// Kunci sama di mockup dan aplikasi; angka toleransi 0,5 px, warna harus persis. `el` = kartu, mode = chart | param.
const METRICS = `(el, mode) => {
  const cs = (node) => getComputedStyle(node);
  const n = (v) => Math.round(parseFloat(v) * 10) / 10;
  const box = (node) => node.getBoundingClientRect();
  const q = (s) => el.querySelector(s);
  const chart = q('.chartbox, [data-chart-box]');
  const plot = chart.firstElementChild;
  const grid = chart.querySelector('.recharts-cartesian-grid-horizontal line') ?? chart.querySelector('svg line');
  const gridCs = cs(grid);
  const out = {
    cardBg: cs(el).backgroundColor, cardBorderColor: cs(el).borderTopColor, cardRadius: n(cs(el).borderTopLeftRadius),
    boxPadT: n(cs(chart).paddingTop), boxPadL: n(cs(chart).paddingLeft), boxPadB: n(cs(chart).paddingBottom), boxLineW: n(cs(chart).borderTopWidth) || n(cs(chart.closest('[data-chat-block-body]') ?? chart).borderTopWidth),
    boxFromCardL: n(box(chart).left - box(el).left), boxFromHead: n(box(chart).top - box(q(':scope > header')).bottom),
    boxH: n(box(chart).height), plotW: n(box(plot).width),
    gridStroke: gridCs.stroke, gridWidth: n(gridCs.strokeWidth),
  };
  if (mode === "chart") {
    const axis = chart.querySelector('.recharts-xAxis .recharts-cartesian-axis-tick-value') ?? chart.querySelector(':scope > div > span');
    const legend = q('.legend, [data-chart-legend]'), items = legend.children, item = items[0], sw = item.querySelector('i');
    Object.assign(out, {
      axisSize: n(cs(axis).fontSize), axisColor: axis.ownerSVGElement ? cs(axis).fill : cs(axis).color,
      legendPadT: n(cs(legend).paddingTop), legendPadL: n(cs(legend).paddingLeft), legendPadB: n(cs(legend).paddingBottom), legendGapRow: n(cs(legend).rowGap), legendGapCol: n(cs(legend).columnGap),
      legendSize: n(cs(legend).fontSize), legendWeight: cs(item).fontWeight, legendColor: cs(item).color, legendH: n(box(legend).height),
      itemGap: n(cs(item).columnGap), itemH: n(box(item).height), swW: n(box(sw).width), swH: n(box(sw).height), swRadius: n(cs(sw).borderTopLeftRadius), swColor: cs(sw).backgroundColor,
    });
  } else {
    const rows = [...el.querySelectorAll('.sl, [data-param-row]')], row = rows[0];
    const [label, control, value] = row.children;
    const foot = q('.sec, [data-param-foot]'), btn = foot.querySelector('button');
    Object.assign(out, {
      rows: rows.length, rowPadT: n(cs(row).paddingTop), rowPadL: n(cs(row).paddingLeft), rowGap: n(cs(row).columnGap), rowH: n(box(row).height),
      rowLineW: n(cs(row).borderTopWidth), rowLineColor: cs(row).borderTopColor,
      labelW: n(box(label).width), labelSize: n(cs(label).fontSize), labelColor: cs(label).color,
      controlW: n(box(control).width), controlLeft: n(box(control).left - box(row).left),
      valueW: n(box(value).width), valueSize: n(cs(value).fontSize), valueColor: cs(value).color, valueAlign: cs(value).textAlign,
      footPadT: n(cs(foot).paddingTop), footPadL: n(cs(foot).paddingLeft), footLineW: n(cs(foot).borderTopWidth), footLineColor: cs(foot).borderTopColor,
      btnH: n(box(btn).height), btnPadL: n(cs(btn).paddingLeft), btnSize: n(cs(btn).fontSize), btnWeight: cs(btn).fontWeight, btnColor: cs(btn).color, btnBg: cs(btn).backgroundColor, btnBorderColor: parseFloat(cs(btn).borderTopWidth) ? cs(btn).borderTopColor : 'rgba(0, 0, 0, 0)', btnRadius: n(cs(btn).borderTopLeftRadius),
    });
  }
  return out;
}`;

const SLIDER_RECT = `(() => { const r = el.getBoundingClientRect(); return { x: r.x, y: r.y, w: r.width, h: r.height }; })()`;
/** Ukur trek, isi, dan kenop dari piksel PNG. `knobX` = pusat kenop relatif kiri kontrol. */
async function sliderPixels(png, rect, knobX) {
  return ev(`(async () => {
    const img = new Image(); img.src = "data:image/png;base64,${png}"; await img.decode();
    const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
    const r = ${JSON.stringify(rect)}, mid = Math.floor(r.y + r.h / 2);
    const px = (x, y) => [...g.getImageData(Math.round(x), y, 1, 1).data].slice(0, 3);
    const far = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))) > 6;
    const run = (x) => { const bg = px(x, mid - 12); const ys = []; for (let y = mid - 11; y <= mid + 11; y++) if (far(px(x, y), bg)) ys.push(y); return ys.length ? ys[ys.length - 1] - ys[0] + 1 : 0; };
    const hex = (p) => "#" + p.map((v) => v.toString(16).padStart(2, "0")).join("");
    const knob = r.x + ${knobX};
    let left = knob, right = knob; const centre = px(knob, mid);
    while (!far(px(left - 1, mid), centre) && knob - left < 20) left--;
    while (!far(px(right + 1, mid), centre) && right - knob < 20) right++;
    return { trackH: run(r.x + 20), restH: run(r.x + r.w - 14), knobW: Math.round(right - left + 1), fillColor: hex(px(r.x + 20, mid)), restColor: hex(px(r.x + r.w - 14, mid)), knobColor: hex(centre) };
  })()`);
}

const mockupBrowser = await openMockupBrowser();
const mockupFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");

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
  check("tiga kartu grafik tampil", await waitFor(() => ev(`!!${LINE}?.querySelector('path.recharts-curve') && !!${PARAM}?.querySelector('path.recharts-curve') && !!${TEN}?.querySelector('.recharts-bar-rectangle')`), 30000));

  for (const theme of ["light", "dark"]) {
    await ev(`(async () => {
      localStorage.setItem("works.theme", ${JSON.stringify(theme)});
      document.documentElement.dataset.theme = ${JSON.stringify(theme)};
      await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
    })()`);
    for (const width of [1280, 720]) {
      const tag = `${theme}-${width}`;
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(800);
      await mouse("mouseMoved", 2, 2);
      check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
      const frames = await ev(`[...document.querySelectorAll('[data-chat-block]')].map((el) => ({ headers: el.querySelectorAll('header').length, nested: el.querySelectorAll('[data-chat-block]').length, legendBoxed: !!el.querySelector('.recharts-legend-wrapper'), inside: [...el.querySelectorAll('[data-chart-box] svg.recharts-surface, [data-param-row], [data-chart-legend]')].every((c) => c.getBoundingClientRect().right <= el.getBoundingClientRect().right + 0.5) }))`);
      check(`${tag}: satu bingkai per grafik, tanpa legenda Recharts, isi di dalam kartu`, frames.length === 3 && frames.every((f) => f.headers === 1 && f.nested === 0 && !f.legendBoxed && f.inside), frames);

      for (const [mode, find] of [["chart", LINE], ["param", PARAM]]) {
        await ev(`${find}.scrollIntoView({ block: "center" })`);
        await sleep(500);
        await shot(`${tag}-${mode}`);
        const hash = `v=${mode}&mode=new&w=${width}&theme=${theme}&bare=1`;
        const mockShot = join(outDir, `mockup-${tag}-${mode}.png`);
        const mk = await mockupBrowser.measure({ file: mockupFile, hash, width, expr: `(${METRICS})(document.querySelector('#root section.ab'), "${mode}")`, shot: mockShot });
        const app = await ev(`(${METRICS})(${find}, "${mode}")`);
        report.mockup[`${tag}-${mode}`] = { mockup: mk, app, diffs: diffMetrics(mk, app) };
        if (mode === "param") {
          const mkRect = await mockupBrowser.measure({ file: mockupFile, hash, width, expr: `((el) => ${SLIDER_RECT})(document.querySelector('#root .rng'))` });
          const appRect = await ev(`((el) => ${SLIDER_RECT})(${slider("Amplitude a")})`);
          const appPng = await capture();
          // Mockup menaruh pusat kenop di 70% lebar; input asli menjaga kenop di dalam kontrol (8px..lebar-8px).
          const mkPx = await sliderPixels(readFileSync(mockShot).toString("base64"), mkRect, mkRect.w * 0.7);
          const appPx = await sliderPixels(appPng, appRect, 8 + (appRect.w - 16) * 0.7);
          report.mockup[`${tag}-slider`] = { mockup: mkPx, app: appPx, diffs: diffMetrics(mkPx, appPx, 1) };
          check(`${tag}: trek 6, kenop 16 (diukur dari piksel)`, Math.abs(appPx.trackH - 6) <= 1 && Math.abs(appPx.restH - 6) <= 1 && Math.abs(appPx.knobW - 16) <= 2, appPx);
        }
      }

      // Slider lewat tetikus: seret kenop ke 25%, lalu lewat panah papan ketik.
      await ev(`${PARAM}.scrollIntoView({ block: "center" })`);
      await sleep(400);
      const before = await ev(sliderState("Amplitude a"));
      const r = await ev(`((el) => ${SLIDER_RECT})(${slider("Amplitude a")})`);
      const y = r.y + r.h / 2;
      const from = r.x + 8 + (r.w - 16) * Number(before.fill);
      await mouse("mouseMoved", from, y);
      await mouse("mousePressed", from, y, { button: "left", clickCount: 1, buttons: 1 });
      await mouse("mouseMoved", r.x + 8 + (r.w - 16) * 0.25, y, { button: "left", buttons: 1 });
      await mouse("mouseReleased", r.x + 8 + (r.w - 16) * 0.25, y, { button: "left", clickCount: 1 });
      await sleep(500);
      const dragged = await ev(sliderState("Amplitude a"));
      check(`${tag}: slider diseret tetikus mengubah nilai, angka, isi, dan grafik`, dragged.value === "0.5" && dragged.shown === "0.50" && dragged.fill === "0.25" && dragged.path !== before.path, { before: before.value, after: dragged.value, shown: dragged.shown, fill: dragged.fill });
      await ev(`${slider("Amplitude a")}.focus()`);
      await press("ArrowRight");
      await sleep(400);
      const right = await ev(sliderState("Amplitude a"));
      check(`${tag}: panah kanan menambah satu langkah dan mengubah grafik`, right.value === "0.6" && right.shown === "0.60" && right.path !== dragged.path, right.value);
      await press("ArrowLeft");
      check(`${tag}: panah kiri mengurangi satu langkah`, (await ev(sliderState("Amplitude a"))).value === "0.5");
      await press("End");
      const end = await ev(sliderState("Amplitude a"));
      await press("Home");
      const home = await ev(sliderState("Amplitude a"));
      check(`${tag}: End/Home ke ujung`, end.value === "2" && end.fill === "1" && home.value === "0" && home.fill === "0", [end.value, home.value]);
      await press("Tab");
      const focus = await ev(`(() => { const a = document.activeElement; return a.getAttribute("aria-label"); })()`);
      // Tanpa cincin fokus: keputusan pemilik 25c.2 (KC-1), berlaku di seluruh aplikasi.
      check(`${tag}: Tab pindah ke slider berikutnya`, focus === "Frequency b", focus);
      await shot(`${tag}-param-focus`);
      // Kembalikan ke nilai awal untuk putaran berikutnya.
      await ev(`${slider("Amplitude a")}.focus()`);
      for (let i = 0; i < 14; i++) await press("ArrowRight");
      check(`${tag}: nilai kembali 1.40`, (await ev(sliderState("Amplitude a"))).shown === "1.40");

      // Show analysis (kaki kartu): buka lewat klik, tutup lewat Enter.
      await click(buttonIn(PARAM, "Show analysis"));
      const opened = await ev(`({ pressed: ${buttonIn(PARAM, "Show analysis")}.getAttribute("aria-pressed"), text: ${PARAM}.textContent.includes("Roots") || ${PARAM}.textContent.includes("Max") })`);
      check(`${tag}: Show analysis membuka analisis`, opened.pressed === "true" && opened.text, opened);
      await shot(`${tag}-param-analysis`);
      await ev(`${buttonIn(PARAM, "Show analysis")}.focus()`);
      await press("Enter");
      check(`${tag}: Show analysis tertutup lewat Enter`, (await ev(`${buttonIn(PARAM, "Show analysis")}.getAttribute("aria-pressed")`)) === "false");

      // Legenda: klik menyembunyikan seri, Enter menampilkan lagi.
      await click(buttonIn(LINE, "App"));
      const lines = () => ev(`${LINE}.querySelectorAll('path.recharts-curve').length`);
      check(`${tag}: klik legenda menyembunyikan seri`, (await waitFor(async () => (await lines()) === 1, 5000)) === true && (await ev(`${buttonIn(LINE, "App")}.getAttribute("aria-pressed")`)) === "false", await lines());
      await shot(`${tag}-chart-hidden`);
      await ev(`${buttonIn(LINE, "App")}.focus()`);
      await press("Enter");
      check(`${tag}: Enter menampilkan seri lagi`, (await waitFor(async () => (await lines()) === 2, 5000)) === true, await lines());

      // Lipatan legenda di atas 6 seri.
      const shown = () => ev(`${TEN}.querySelectorAll('[data-chart-legend] button[aria-pressed]').length`);
      check(`${tag}: 10 seri dilipat jadi 6`, (await shown()) === 6, await shown());
      await click(buttonIn(TEN, "Show more"));
      check(`${tag}: Show more membuka 10 seri`, (await shown()) === 10, await shown());
      await shot(`${tag}-chart-ten`);
      await click(buttonIn(TEN, "Show less"));
      check(`${tag}: Show less melipat lagi`, (await shown()) === 6, await shown());

      // Tooltip bergaya popover.
      const p = await center(`${LINE}.querySelector('[data-chart-box] svg.recharts-surface')`);
      await mouse("mouseMoved", p[0] - 40, p[1]);
      await mouse("mouseMoved", ...p);
      const tip = await waitFor(() => ev(`(() => { const t = ${LINE}.querySelector('.recharts-default-tooltip'); if (!t) return null; const s = getComputedStyle(t); return { radius: s.borderTopLeftRadius, bg: s.backgroundColor, shadow: s.boxShadow !== "none", size: s.fontSize, pop: getComputedStyle(document.documentElement).getPropertyValue("--pop").trim() }; })()`), 5000);
      check(`${tag}: tooltip popover radius 12 berbayang`, tip?.radius === "12px" && tip.shadow && tip.size === "12px", tip);
      await sleep(500);
      await shot(`${tag}-chart-tooltip`);
      await mouse("mouseMoved", 2, 2);
    }
  }
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-6.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
  killProcessTree(electron);
  await sleep(1000);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan jika masih terkunci sebentar
  }
}

// Selisih piksel dicetak sekali per kunci; yang berasal dari komponen/token bersama dicatat di berkas status.
const diffs = new Map();
for (const [scene, r] of Object.entries(report.mockup)) for (const d of r.diffs) diffs.set(`${scene.split("-").slice(2).join("-")}.${d.key}`, `mockup ${d.mockup} | app ${d.app} (${scene})`);
console.log(`\nSelisih mockup (${diffs.size}):`);
for (const [key, value] of diffs) console.log(`  ${key}: ${value}`);

// Ditutup paling akhir: process.exit mendahului penghapusan profil berjeda yang bisa EPERM di Windows.
mockupBrowser.close();
if (failures.length) {
  console.error("\nGAGAL:", failures.join("\n"));
  process.exit(1);
}
console.log(`\nSEMUA LULUS (${Object.keys(report.checks).length} cek). Bukti: ${outDir}`);
process.exit(0);
