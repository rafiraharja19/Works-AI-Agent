/**
 * 25b.10 Kalkulator: banding piksel Electron nyata vs mockup tab 22 "Calc" dan 23 "Calc tools",
 * light + dark, lebar 1280 dan 720, toleransi 0,5 px (warna harus persis). WORKS_DATA_DIR terisolasi; data palsu.
 *   node apps/desktop/test/25b-10-kalkulator-interaksi.mjs docs/status/komparasi/bukti/fase-25b-17   (butuh `npm run build -w @works/ui`)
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-10"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19254;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-10-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Satu percakapan: pesan asisten dengan fence calc + [[calc:e1]]. Data palsu.
const MODEL = {
  variables: [
    { id: "p", symbol: "P", label: "P", value: 10000000, unit: null, units: [] },
    { id: "r", symbol: "r", label: "r", value: 0.06, unit: "pct", units: [{ symbol: "pct", factor: 0.01, offset: 0 }, { symbol: "frac", factor: 1, offset: 0 }] },
    { id: "n", symbol: "n", label: "n", value: 12, unit: null, units: [] },
    { id: "t", symbol: "t", label: "t", value: 5, unit: null, units: [] },
    { id: "a", symbol: "A", label: "A", value: null, unit: null, units: [] },
  ],
  equations: [{ id: "e1", target: "a", expr: "p * pow(1 + r / n, n * t)", latex: "@{a} = @{p}\\left(1 + \\frac{@{r}}{@{n}}\\right)^{@{n}@{t}}" }],
};
const CONTENT = "Compound interest:\n\n```calc\n" + JSON.stringify(MODEL) + "\n```\n\n[[calc:e1]]";
const seedCode = `
import json, os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Compound interest"})
cid = conv["id"]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Compound interest on 10 million"})
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": os.environ["SEED_CONTENT"], "parent_id": u["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], cid))
print(cid)
`;
const convId = execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, SEED_CONTENT: CONTENT, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" }).trim().split(/\r?\n/).pop();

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

// Peta kunci → elemen, ditulis sebagai ekspresi JS di tiap sisi. Properti yang diukur sama di kedua sisi.
const byText = (scope, tag, text) => `[...${scope}.querySelectorAll('${tag}')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`;
const SIDES = {
  calc: {
    mockup: `({
      vars: document.querySelector('#root .vars'),
      chip: document.querySelector('#root .vars li:first-child .vchip'),
      chipLbl: document.querySelector('#root .vars li:first-child .vchip > span'),
      chipVal: document.querySelector('#root .vars li:first-child .vchip b'),
      res: document.querySelector('#root .vchip.res'),
      resVal: document.querySelector('#root .vchip.res b'),
      ved: document.querySelector('#root .ved'),
      lbl: document.querySelector('#root .ved .lbl'),
      inp: document.querySelector('#root .ved input.inp'),
      reset: ${byText("document", "#root .ved button", "Reset")},
      apply: ${byText("document", "#root .ved button", "Apply")},
    })`,
    app: `(() => { const ul = document.querySelector('ul[aria-label="Formula variables"]'); const ed = ul?.parentElement?.querySelector('[class*="border-t-[0.5px]"]');
      return {
      vars: ul,
      chip: ul?.querySelector('li:first-child button'),
      chipLbl: ul?.querySelector('li:first-child button > span:first-child'),
      chipVal: ul?.querySelector('li:first-child button > span:last-child'),
      res: ul?.querySelector('li:last-child > span.rounded-full'),
      resVal: ul?.querySelector('li:last-child > span.rounded-full > span:last-child'),
      ved: ed,
      lbl: ed?.querySelector('label span'),
      inp: ed?.querySelector('input'),
      reset: ${byText("(ed ?? document)", "button", "Reset")},
      apply: ${byText("(ed ?? document)", "button", "Apply")},
    }; })()`,
  },
  cmp: {
    mockup: `({
      btn: document.querySelector('#root .btn.sm'),
      seg: document.querySelector('#root .seg'),
      segOn: document.querySelector('#root .seg [aria-checked=true]'),
      segOff: document.querySelector('#root .seg [aria-checked=false]'),
      add: document.querySelector('#root .ibtn'),
      th: document.querySelector('#root table thead th.on'),
      td: document.querySelector('#root table td.n.on'),
      tdOff: document.querySelector('#root table td.n:not(.on)'),
      rowTh: document.querySelector('#root table tbody th'),
    })`,
    app: `({
      btn: ${byText("document", "button", "Find a value")},
      seg: document.querySelector('[role=radiogroup][aria-label=Scenarios]'),
      segOn: document.querySelector('[role=radiogroup][aria-label=Scenarios] [aria-checked=true]'),
      segOff: document.querySelector('[role=radiogroup][aria-label=Scenarios] [aria-checked=false]'),
      add: document.querySelector('button[aria-label="Add scenario"]'),
      th: document.querySelector('table thead th[class*="bg-accent"]'),
      td: document.querySelector('table tbody td[class*="bg-accent"]'),
      tdOff: document.querySelector('table tbody td:not([class*="bg-accent"])'),
      rowTh: document.querySelector('table tbody th'),
    })`,
  },
  goal: {
    mockup: `({
      btn: document.querySelector('#root .btn.sm'),
      ved: document.querySelector('#root .ved'),
      lbl: document.querySelector('#root .ved .lbl'),
      inp: document.querySelector('#root .ved input.inp'),
      sel: document.querySelector('#root .ved select.inp'),
      solve: ${byText("document", "#root .ved button", "Solve")},
    })`,
    app: `(() => { const f = document.querySelector('form[class*="border-t-[0.5px]"]'); return {
      btn: ${byText("document", "button", "Find a value")},
      ved: f,
      lbl: f?.querySelector('label span'),
      inp: f?.querySelector('input'),
      sel: f?.querySelector('[role=combobox]'),
      solve: ${byText("(f ?? document)", "button", "Solve")},
    }; })()`,
  },
};
const MEASURE = (mapExpr) => `(() => {
  const map = ${mapExpr};
  const n = (v) => Math.round(parseFloat(v) * 10) / 10;
  const out = {};
  for (const [k, el] of Object.entries(map)) {
    if (!el) { out[k + ".missing"] = true; continue; }
    const c = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    out[k + ".h"] = n(r.height); out[k + ".padT"] = n(c.paddingTop); out[k + ".padL"] = n(c.paddingLeft);
    out[k + ".fs"] = n(c.fontSize); out[k + ".fw"] = c.fontWeight; out[k + ".color"] = c.color; out[k + ".bg"] = c.backgroundColor;
    out[k + ".bw"] = n(c.borderTopWidth); out[k + ".bc"] = c.borderTopColor; out[k + ".radius"] = n(c.borderTopLeftRadius);
    out[k + ".gap"] = n(c.columnGap) || 0; out[k + ".mt"] = n(c.marginTop);
  }
  return out;
})()`;

const mockupFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");
const mockupBrowser = await openMockupBrowser();

const clickText = (text, scopeSel) =>
  ev(`(() => { const b = [...(document.querySelector(${JSON.stringify(scopeSel ?? "body")}) ?? document).querySelectorAll('button')].find((x) => x.textContent.trim() === ${JSON.stringify(text)}); if (!b) return false; b.click(); return true; })()`);

async function reloadChat() {
  await page.send("Page.reload");
  await sleep(500);
  return waitFor(() => ev(`!!document.querySelector('ul[aria-label="Formula variables"]')`), 30000);
}

const STATES = [
  { id: "n", tab: "calc", st: "n", side: "calc", prep: async () => true },
  { id: "edit", tab: "calc", st: "edit", side: "calc", prep: () => ev(`(() => { const b = [...document.querySelectorAll('ul[aria-label="Formula variables"] button')].find((x) => /^r/.test(x.textContent.trim())); if (!b) return false; b.click(); return true; })()`) },
  { id: "cmp", tab: "calctools", st: "cmp", side: "cmp", prep: () => clickText("Compare scenarios") },
  { id: "goal", tab: "calctools", st: "goal", side: "goal", prep: () => clickText("Find a value") },
];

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
  check("kartu kalkulator tampil", await reloadChat());

  for (const state of STATES.filter((x) => !process.env.ONLY || x.id === process.env.ONLY)) {
    const okReload = await reloadChat();
    const okPrep = okReload && (await state.prep());
    await sleep(300);
    if (process.env.PROBE) console.log('alive', await Promise.race([ev('1+1'), sleep(5000).then(() => 'DEAD')]), await Promise.race([ev(`document.querySelector('ul[aria-label="Formula variables"]')?.outerHTML.slice(0, 900)`), sleep(3000).then(() => 'DEAD')]));
    check(`siap: ${state.id}`, okReload && okPrep, { okReload, okPrep, buttons: await ev(`[...document.querySelectorAll('button')].map((b) => b.textContent.trim() || b.getAttribute('aria-label')).filter(Boolean).slice(0, 40)`).catch((e) => String(e)) });
    for (const theme of ["light", "dark"]) {
      await ev(`(async () => {
        localStorage.setItem("works.theme", ${JSON.stringify(theme)});
        document.documentElement.dataset.theme = ${JSON.stringify(theme)};
        await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
      })()`);
      for (const vp of [{ label: "1280", width: 1280 }, { label: "720", width: 720 }]) {
        await page.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: 900, deviceScaleFactor: 1, mobile: false });
        await sleep(300);
        const name = `${state.id}-${theme}-${vp.label}`;
        await ev(`document.querySelector('ul[aria-label="Formula variables"], [role=radiogroup], form')?.scrollIntoView({ block: "center" })`);
        await sleep(150);
        await shot(name);
        const mk = await mockupBrowser.measure({
          file: mockupFile,
          hash: `v=${state.tab}&mode=new&w=${vp.label}&theme=${theme}&bare=1&st=${state.st}`,
          width: vp.width,
          expr: MEASURE(SIDES[state.side].mockup),
          shot: join(outDir, `mockup-${name}.png`),
        });
        const app = await ev(MEASURE(SIDES[state.side].app));
        const diffs = diffMetrics(mk, app);
        report.mockup[name] = { mockup: mk, app, diffs };
        // Selisih ukuran/font/warna/bentuk berasal dari komponen bersama dan skala token (diputuskan pemilik 2026-12-02:
        // merge apa adanya, irisan token menyusul): dicatat, tidak memblokir. Jarak antar-blok milik slice: wajib cocok.
        const strict = diffs.filter((d) => /\.(mt|padT)$/.test(d.key) && /^(vars|ved)\./.test(d.key));
        report.mockup[name].diketahui = diffs.length - strict.length;
        check(`${name}: jarak blok slice cocok mockup tab ${state.tab}`, strict.length === 0, strict);
        // 25b.17 (A14): ukuran chip dan tombol tambah skenario wajib cocok; di bawah 768 tombol tetap 40 (target sentuh).
        const touch = vp.label === "720";
        const wajib = {
          calc: /^(chip\.(fs|fw|padT|padL|bg|bc|radius)|res\.(h|fs|fw|padT|padL|color|bc|radius))$/,
          cmp: /^add\.(bg|bc|bw|radius|color)$/,
          goal: /^inp\.(padL|radius)$/,
        }[state.side];
        const pil = (d) => d.key.endsWith(".radius") && d.mockup >= 999 && d.app >= 999; // rounded-full = 9999
        // 25b.18: latar hasil gelap = --bg-accent mockup; terang tetap 12% accent-link (keputusan pemilik).
        const meleset = diffs.filter((d) => (wajib.test(d.key) || (name.includes("dark") && d.key === "res.bg")) && !pil(d));
        check(`${name}: A14/A12 cocok mockup`, meleset.length === 0, meleset);
        const key = state.side === "calc" ? "chip" : state.side === "cmp" ? "add" : null;
        if (key) {
          const expected = touch ? 40 : mk[`${key}.h`];
          check(`${name}: tinggi ${key} ${expected}`, Math.abs(app[`${key}.h`] - expected) <= 0.5, app[`${key}.h`]);
        }
        const layout = await ev(`(() => {
          const sec = document.querySelector('section[aria-label="Interactive formula"]');
          const ul = sec.querySelector('ul[aria-label="Formula variables"]');
          const bar = [...sec.querySelectorAll('button')].find((b) => b.textContent.trim() === "Compare scenarios")?.parentElement;
          const tabs = sec.querySelector('[role=radiogroup][aria-label=Scenarios]')?.parentElement;
          const table = sec.querySelector('table')?.parentElement;
          const r = (el) => el.getBoundingClientRect();
          const n = (v) => Math.round(v * 10) / 10;
          return {
            hasilTerakhir: !ul.lastElementChild.querySelector('button'),
            tanpaSamaDengan: !ul.textContent.includes("="),
            chipKeAlat: bar ? r(bar).top >= r(ul).bottom : false,
            alatKeTab: tabs ? n(r(tabs).top - r(bar).bottom) : null,
            tabKeTabel: tabs && table ? n(r(table).top - r(tabs).bottom) : null,
            primary: sec.querySelectorAll('[data-variant=primary]').length,
          };
        })()`);
        const urut = layout.hasilTerakhir && layout.tanpaSamaDengan && layout.chipKeAlat && layout.primary <= 1 &&
          (state.id !== "cmp" || (Math.abs(layout.alatKeTab - 12) <= 0.5 && Math.abs(layout.tabKeTabel - 10) <= 0.5));
        check(`${name}: urutan mockup (A10) dan maksimal satu primary`, urut, layout);
      }
    }
  }
  // A3: penyunting variabel dan solver saling menutup, di Electron nyata.
  await reloadChat();
  const dua = async () => {
    await sleep(300);
    return ev(`(() => { const s = document.querySelector('section[aria-label="Interactive formula"]'); return [...s.querySelectorAll('[data-variant=primary]')].map((b) => b.textContent.trim()); })()`);
  };
  const klikR = () => STATES[1].prep();
  await klikR();
  await clickText("Find a value");
  const a = await dua();
  check("A3: membuka solver menutup penyunting", a.join() === "Solve", a);
  await klikR();
  const b = await dua();
  check("A3: memilih variabel menutup solver", b.join() === "Apply", b);
  await shot("a3-penyunting");
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-10.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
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
