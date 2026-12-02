/**
 * 25b.2 Carousel dan rekomendasi: aplikasi Electron nyata vs mockup tab 11 (carousel) dan 6 (reco), tema light dan dark, lebar 1280 dan 720,
 * plus navigasi (tombol dan papan ketik) dan checklist dicentang/dilepas. WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25b-2-carousel-interaksi.mjs docs/status/komparasi/bukti/fase-25b-2   (butuh `npm run build -w @works/ui`)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets } from "./cdp.mjs";
import { diffMetrics, openMockupBrowser } from "./mockup-ukur.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-2"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-2-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Satu percakapan: carousel empat langkah dan rekomendasi tiga item. Data palsu, teks sama dengan mockup.
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Model lokal"})
cid = conv["id"]
carousel = {"type": "carousel", "title": "Set up a local model", "description": "Four steps to run a model on this computer.", "slides": [
  {"title": "Install Ollama", "content": "Download the installer and run it.", "estimatedTime": "3 min"},
  {"title": "Pull the model", "content": "Download the model weights once; later runs start right away.", "estimatedTime": "5 min", "checklist": ["Check free memory in Task Manager", "Run the pull command"]},
  {"title": "Start the server", "content": "Keep it running while you use Works.", "estimatedTime": "2 min", "warning": "Port 11434 must be free before you start.", "codeBlock": "ollama serve"},
  {"title": "Connect Works", "content": "Pick the model in Settings."}]}
reco = {"type": "recommendation-carousel", "title": "Note-taking apps", "items": [
  {"name": "Obsidian", "subtitle": "Free for personal use · Windows, macOS, Linux", "blurb": "Plain Markdown files on disk, strong linking, and a large plugin library.", "url": "https://obsidian.md"},
  {"name": "Logseq", "subtitle": "Open source", "blurb": "Outliner with daily notes."},
  {"name": "Joplin", "subtitle": "Open source", "blurb": "Notes with end-to-end encrypted sync."}]}
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "How do I run a local model?"})
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Here you go.", "parent_id": u["id"], "artifacts": [carousel, reco]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], cid))
print(cid)
`;
const convId = execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" }).trim().split(/\r?\n/).pop();

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), ["--disable-background-timer-throttling", "--disable-backgrounding-occluded-windows", "--disable-renderer-backgrounding", desktopDir], { env, stdio: "ignore" });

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

// Metrik satu elemen; kunci sama di mockup dan aplikasi, angka toleransi 0,5 px, warna harus persis.
// `gapTop` = jarak ke elemen sebelumnya (atau tepi atas isi bagian), `left` = dari tepi kiri kartu.
const MET = `(el, card, sec, prev) => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(), n = (v) => Math.round(parseFloat(v) * 10) / 10; return {
  h: n(r.height), w: n(r.width), left: n(r.left - card.getBoundingClientRect().left), gapTop: n(r.top - (prev ? prev.getBoundingClientRect().bottom : sec.getBoundingClientRect().top + parseFloat(getComputedStyle(sec).borderTopWidth))),
  padT: n(cs.paddingTop), padL: n(cs.paddingLeft), mt: n(cs.marginTop), gap: cs.columnGap === "normal" ? 0 : n(cs.columnGap),
  fs: n(cs.fontSize), fw: cs.fontWeight, lh: n(cs.lineHeight), color: cs.color, bg: cs.backgroundColor, radius: Math.min(n(cs.borderTopLeftRadius), 999), bt: n(cs.borderTopWidth), btColor: cs.borderTopColor }; }`;
const KEYS = {
  sec: ["padT", "padL", "left", "bg", "radius"],
  desc: ["h", "left", "padT", "padL"],
  descText: ["fs", "fw", "lh", "color"],
  meta: ["h", "left", "gapTop", "fs", "fw", "lh", "color"],
  title: ["h", "left", "gapTop", "mt", "fs", "fw", "lh", "color"],
  text: ["h", "left", "gapTop", "fs", "fw", "lh", "color"],
  chk: ["h", "left", "gapTop", "gap", "fs", "color"],
  box: ["h", "w", "left", "radius"],
  warn: ["h", "left", "gapTop", "padT", "padL", "fs", "color", "bg", "radius"],
  code: ["h", "left", "gapTop", "padT", "padL", "fs", "bg", "radius"],
  btnVisit: ["h", "left", "gapTop", "padL", "fs", "fw", "color", "bg", "radius", "bt", "btColor"],
  foot: ["h", "padT", "padL", "gap", "bt", "btColor"],
  prev: ["h", "w", "left", "color", "bg", "radius", "bt", "btColor"],
  count: ["left", "fs", "fw", "color"],
  next: ["h", "w", "left", "color", "bg", "radius"],
  save: ["h", "w", "padL", "fs", "fw", "color", "bg", "radius", "bt", "btColor", "right"],
};
const PUT = `const M = ${MET}, KEYS = ${JSON.stringify(KEYS)}, out = {};
  const put = (p, el, card, sec, prev) => { if (!el) { out[p + ".ada"] = false; return; } const o = M(el, card, sec, prev); o.right = Math.round((card.getBoundingClientRect().right - el.getBoundingClientRect().right) * 10) / 10; for (const k of KEYS[p.replace(/[0-9]$/, "")]) out[p + "." + k] = o[k]; };`;

const MOCKUP_EXPR = (tab) => `(() => { ${PUT}
  const card = document.querySelector('#root section.ab'), secs = card.querySelectorAll(':scope > .sec');
  const slide = card.querySelector(':scope > .sec.slide'), foot = card.querySelector(':scope > .sec.foot');
  put("sec", slide, card, slide);
  if (${JSON.stringify(tab)} !== "reco") {
    put("desc", secs[0], card, secs[0]); put("descText", secs[0].querySelector('.hint'), card, secs[0]);
    put("meta", slide.querySelector('.meta'), card, slide);
    put("title", slide.querySelector('h4'), card, slide, slide.querySelector('.meta'));
    put("text", slide.querySelector('p'), card, slide, slide.querySelector('h4'));
    const chk = slide.querySelectorAll('.chk');
    if (chk.length) { put("chk0", chk[0], card, slide, slide.querySelector('p')); put("box0", chk[0].querySelector('input'), card, slide, slide.querySelector('p')); put("chk1", chk[1], card, slide, chk[0]); }
    if (slide.querySelector('.callout')) { put("warn", slide.querySelector('.callout'), card, slide, slide.querySelector('p')); put("code", slide.querySelector('.codeb'), card, slide, slide.querySelector('.callout')); }
    put("save", foot.querySelector('.btn'), card, foot);
  } else {
    put("title", slide.querySelector('h4'), card, slide);
    put("meta", slide.querySelector('.hint'), card, slide, slide.querySelector('h4'));
    put("text", slide.querySelector('p'), card, slide, slide.querySelector('.hint'));
    put("btnVisit", slide.querySelector('.btn'), card, slide, slide.querySelector('p'));
  }
  const ib = foot.querySelectorAll('.ibtn');
  put("foot", foot, card, foot); put("prev", ib[0], card, foot); put("count", foot.querySelector('.cnt'), card, foot); put("next", ib[1], card, foot);
  return out; })()`;

const BLOCK = (type) => `document.querySelector('[data-chat-block="${type}"]')`;
const APP_EXPR = (tab, index) => `(() => { ${PUT}
  const card = ${BLOCK(tab === "reco" ? "recommendation-carousel" : "carousel")};
  const slide = card.querySelectorAll('[data-carousel-slide]')[${index}], foot = card.querySelector('[data-carousel-foot]');
  put("sec", slide, card, slide);
  if (${JSON.stringify(tab)} !== "reco") {
    const desc = card.querySelector('[data-carousel-desc]'); put("desc", desc, card, desc); put("descText", desc, card, desc);
    put("meta", slide.querySelector('[data-carousel-meta]'), card, slide);
    put("title", slide.querySelector('h3'), card, slide, slide.querySelector('[data-carousel-meta]'));
    put("text", slide.querySelector('h3 + div p'), card, slide, slide.querySelector('h3'));
    const text = slide.querySelector('h3 + div p');
    const chk = slide.querySelectorAll('li label');
    if (chk.length) { put("chk0", chk[0], card, slide, text); put("box0", chk[0].querySelector('[data-checkbox-box]'), card, slide, text); put("chk1", chk[1], card, slide, chk[0]); }
    if (slide.querySelector('[data-carousel-warning]')) { const warn = slide.querySelector('[data-carousel-warning]'); put("warn", warn, card, slide, text); put("code", slide.querySelector('pre'), card, slide, warn); }
    put("save", [...foot.querySelectorAll('button')].find((b) => b.textContent.includes("Save as task")), card, foot);
  } else {
    put("title", slide.querySelector('h3'), card, slide);
    put("meta", slide.querySelector('[data-carousel-meta]'), card, slide, slide.querySelector('h3'));
    put("text", slide.querySelector('[data-carousel-blurb]'), card, slide, slide.querySelector('[data-carousel-meta]'));
    put("btnVisit", slide.querySelector('a'), card, slide, slide.querySelector('[data-carousel-blurb]'));
  }
  const btn = (l) => foot.querySelector('button[aria-label="' + l + '"]');
  put("foot", foot, card, foot); put("prev", btn("Back"), card, foot); put("count", foot.querySelector('[data-carousel-count]'), card, foot); put("next", btn("Next"), card, foot);
  return out; })()`;

// Selisih dari komponen/token bersama dicatat sebagai info (diputuskan pemilik 2026-12-02: pertahankan app), bukan kegagalan.
const INFO = [
  [/^(desc|meta|title)\.h$|^(descText|meta|title)\.lh$/, "token line-height teks"],
  [/^chk[01]\.(h|gapTop)$|^box0\.radius$/, "Checkbox bersama (min-h-8 py-1, kotak rounded-sm)"],
  [/^(save|btnVisit)\.(h|w|fs|fw|bg)$/, "Button sm bersama (28px/12px/600, 40px di bawah 768px)"],
  [/^(prev|next)\.(bg|h|w)$|^foot\.h$|^count\.left$|^next\.left$/, "IconButton bersama (bg-surface-2, 40px di bawah 768px) dan lebar teks hitungan"],
  [/^warn\.(h|bg)$/, "token --status-warning-bg dan line-height"],
  [/^code\.(h|padL|fs|bg)$/, "CodeView bersama (tema, ukuran font, dan nomor baris dari pengaturan pengguna)"],
];
function cmp(mk, app) {
  const all = diffMetrics(mk, app);
  const why = (d) => INFO.find(([re]) => re.test(d.key))?.[1];
  return { hard: all.filter((d) => !why(d)), info: all.filter(why).map((d) => ({ ...d, why: why(d) })) };
}
const mockupFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");
const mockupBrowser = await openMockupBrowser();

const count = (type) => ev(`${BLOCK(type)}.querySelector('[data-carousel-count]').textContent`);
const click = (type, label) => ev(`${BLOCK(type)}.querySelector('button[aria-label="${label}"]').click()`);
// Slide aktif harus sejajar dengan tepi kiri viewport embla (geser sungguhan, bukan hanya angka).
const aligned = (type, index) => waitFor(() => ev(`(() => { const c = ${BLOCK(type)}; const s = c.querySelectorAll('[data-carousel-slide]')[${index}]; return Math.abs(s.getBoundingClientRect().left - s.closest('[aria-roledescription="carousel"]').getBoundingClientRect().left) < 1; })()`), 5000);
const key = async (name, code) => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: name, code: name, windowsVirtualKeyCode: code });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: code });
};
// Diagnosa geser: frame per detik dan posisi tiap slide terhadap viewport.
const offsets = (type) => ev(`(async () => { const c = ${BLOCK(type)}, v = c.querySelector('[aria-roledescription="carousel"]'); let f = 0; const t = performance.now(); await new Promise((r) => { const tick = () => { f++; if (performance.now() - t < 1000) requestAnimationFrame(tick); else r(); }; requestAnimationFrame(tick); setTimeout(r, 1500); }); return { fps: f, vis: document.visibilityState, off: [...c.querySelectorAll('[data-carousel-slide]')].map((s) => Math.round(s.getBoundingClientRect().left - v.getBoundingClientRect().left)) }; })()`);
const boxState = () => ev(`[...${BLOCK("carousel")}.querySelectorAll('[data-carousel-slide]')[1].querySelectorAll('input[type="checkbox"]')].map((i) => i.checked)`);

async function compare(label, theme, vp, tab, state, index) {
  const type = tab === "reco" ? "recommendation-carousel" : "carousel";
  await ev(`${BLOCK(type)}.scrollIntoView({ block: "center" })`);
  await sleep(400);
  await shot(`${theme}-${vp.label}-${label}`);
  const mk = await mockupBrowser.measure({ file: mockupFile, hash: `v=${tab}&mode=new&w=${vp.label}&theme=${theme}${state ? `&st=${state}` : ""}&bare=1`, width: vp.width, expr: MOCKUP_EXPR(tab), shot: join(outDir, `mockup-${theme}-${vp.label}-${label}.png`) });
  const app = await ev(APP_EXPR(tab, index));
  const { hard, info } = cmp(mk, app);
  report.mockup[`${theme}-${vp.label}-${label}`] = { mockup: mk, app, hard, info };
  check(`${theme}/${vp.label}: "${label}" cocok dengan mockup`, hard.length === 0, hard);
}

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
      const tag = `${theme}/${vp.label}`;
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
      await page.send("Page.reload");
      await page.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: 1400, deviceScaleFactor: 1, mobile: false });
      check(`${tag}: dua kartu tampil`, await waitFor(() => ev(`!!${BLOCK("carousel")}?.querySelector('[data-carousel-count]') && !!${BLOCK("recommendation-carousel")}?.querySelector('[data-carousel-count]')`), 30000));
      await ev(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)})`);

      check(`${tag}: awal "1 of 4", Back mati`, (await count("carousel")) === "1 of 4" && (await ev(`${BLOCK("carousel")}.querySelector('button[aria-label="Back"]').disabled`)));
      await click("carousel", "Next");
      check(`${tag}: Next menggeser ke langkah 2`, (await aligned("carousel", 1)) && (await count("carousel")) === "2 of 4", await offsets("carousel"));
      const initial = await boxState();
      check(`${tag}: checklist kosong saat kartu dibuat`, initial.length === 2 && initial.every((v) => !v), initial);
      await compare("s1", theme, vp, "carousel", "s1", 1);
      await ev(`${BLOCK("carousel")}.querySelectorAll('[data-carousel-slide]')[1].querySelector('input').click()`);
      await sleep(150);
      const deco = await ev(`getComputedStyle(${BLOCK("carousel")}.querySelectorAll('[data-carousel-slide]')[1].querySelector('li label > span:last-child > span')).textDecorationLine`);
      check(`${tag}: centang pertama, teks dicoret`, JSON.stringify(await boxState()) === "[true,false]" && deco === "line-through", { state: await boxState(), deco });
      await shot(`${theme}-${vp.label}-s1-dicentang`);
      // Papan ketik: fokus kotak centang, Space melepas centang, panah menggeser.
      await ev(`${BLOCK("carousel")}.querySelectorAll('[data-carousel-slide]')[1].querySelector('input').focus()`);
      await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32, text: " " });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
      await sleep(150);
      check(`${tag}: Space melepas centang`, JSON.stringify(await boxState()) === "[false,false]", await boxState());
      await key("ArrowRight", 39);
      check(`${tag}: panah kanan ke langkah 3`, (await aligned("carousel", 2)) && (await count("carousel")) === "3 of 4", await count("carousel"));
      await compare("s2", theme, vp, "carousel", "s2", 2);
      await ev(`${BLOCK("carousel")}.querySelector('button[aria-label="Next"]').focus()`);
      await key("ArrowLeft", 37);
      check(`${tag}: panah kiri kembali ke langkah 2`, (await aligned("carousel", 1)) && (await count("carousel")) === "2 of 4", await count("carousel"));
      await click("carousel", "Next");
      await click("carousel", "Next");
      check(`${tag}: slide terakhir sejajar, Next mati`, (await aligned("carousel", 3)) && (await count("carousel")) === "4 of 4" &&(await ev(`${BLOCK("carousel")}.querySelector('button[aria-label="Next"]').disabled`)));

      await compare("reco", theme, vp, "reco", "", 0);
      await click("recommendation-carousel", "Next");
      check(`${tag}: rekomendasi menggeser ke item 2`, (await aligned("recommendation-carousel", 1)) && (await count("recommendation-carousel")) === "2 of 3", await count("recommendation-carousel"));
      await ev(`${BLOCK("recommendation-carousel")}.querySelector('button[aria-label="Next"]').focus()`);
      await key("ArrowLeft", 37);
      check(`${tag}: panah kiri di rekomendasi`, (await aligned("recommendation-carousel", 0)) && (await count("recommendation-carousel")) === "1 of 3", await count("recommendation-carousel"));
      check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    }
  }
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-2.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
  mockupBrowser.close();
  killProcessTree(electron);
  await sleep(500);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    // abaikan jika masih terkunci sebentar
  }
}

if (failures.length) {
  console.error(`\nGAGAL (${failures.length})`);
  process.exit(1);
}
console.log(`\nSEMUA LULUS (${Object.keys(report.checks).length} cek). Bukti: ${outDir}`);
process.exit(0); // timer pembersih profil mockup-ukur bisa gagal rm di Windows
