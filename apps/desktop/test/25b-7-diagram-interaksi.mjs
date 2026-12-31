/**
 * 25b.7 Diagram: uji interaksi Electron nyata (kepala kartu, menu ⋯, View source, zoom, gagal digambar, panel, layar penuh)
 * + banding piksel dengan mockup komponen chat tab "diagram" (tiga keadaan), tema light / dark, lebar 1280 dan 720.
 * WORKS_DATA_DIR terisolasi.
 *   node apps/desktop/test/25b-7-diagram-interaksi.mjs docs/status/komparasi/bukti/fase-25b-19   (butuh `npm run build -w @works/ui`)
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-19"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-7-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Satu percakapan: blok mermaid di teks, diagram isi mockup, diagram tinggi (kaki Fit to screen), dan diagram rusak.
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
artifacts = [
    {"type": "diagram", "title": "Sign-in flow", "content": "flowchart LR\\n  A[User] --> B[Sign-in page] --> C[Auth server] --> D[Home]"},
    {"type": "diagram", "title": "Deploy steps", "content": "flowchart TD\\n  A[Commit] --> B[Lint] --> C[Test] --> D[Build] --> E[Sign] --> F[Upload] --> G[Verify] --> H[Release]"},
    {"type": "diagram", "title": "Broken flow", "content": "flowchart LR\\n  A[User] -->> B[["},
]
cid = db.insert("conversations", {"title": "Alur masuk"})["id"]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Gambarkan alur masuk"})
fence = "Berikut alurnya.\\n\\n\\u0060\\u0060\\u0060mermaid\\nflowchart LR\\n  Q[Question] --> R[Answer]\\n\\u0060\\u0060\\u0060\\n"
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": fence, "parent_id": u["id"], "artifacts": artifacts})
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

const KEYS = { Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" }, Tab: { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 }, Escape: { key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 } };
async function press(name) {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...KEYS[name] });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...KEYS[name] });
  await sleep(250);
}
const mouse = (type, x, y, extra = {}) => page.send("Input.dispatchMouseEvent", { type, x, y, ...extra });
/** Klik nyata di tengah elemen hasil ekspresi `find`. */
async function click(find) {
  await ev(`(${find})?.scrollIntoView({ block: "center" })`);
  await sleep(150);
  const p = await ev(`(() => { const el = ${find}; if (!el) return null; const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  if (!p) throw new Error(`elemen tidak ada: ${find}`);
  await mouse("mouseMoved", ...p);
  await mouse("mousePressed", ...p, { button: "left", clickCount: 1 });
  await mouse("mouseReleased", ...p, { button: "left", clickCount: 1 });
  await sleep(300);
}
/** Hover berulang sampai `ok` benar (scroll chat bisa menggeser kartu saat mesin sibuk). */
const hover = (find, ok) =>
  waitFor(async () => {
    const p = await ev(`(() => { const r = (${find}).getBoundingClientRect(); return [r.x + 5, r.y + r.height / 2]; })()`);
    await mouse("mouseMoved", ...p);
    await sleep(250);
    return ev(ok);
  }, 6000);

const card = (title) => `document.querySelector('[data-chat-block="diagram"][aria-label=${JSON.stringify(title)}]')`;
const buttonIn = (root, label) => `[...(${root}).querySelectorAll('button')].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === ${JSON.stringify(label)})`;
const headButton = (title, label) => buttonIn(`${card(title)}.querySelector(':scope > header')`, label);
const MENU_ITEMS = `[role="menu"] [role^="menuitem"]`;
const menuItem = (label) => `[...document.querySelectorAll('${MENU_ITEMS}')].find((i) => i.textContent.trim() === ${JSON.stringify(label)})`;
const menuLabels = `[...document.querySelectorAll('${MENU_ITEMS}')].map((i) => i.textContent.trim()).join("|")`;
const focused = `(document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.trim().slice(0, 40) || document.activeElement?.tagName)`;
const actsOpacity = (title) => `getComputedStyle(${headButton(title, "More actions")}.parentElement).opacity`;
const zoomGroup = (root) => `(${root}).querySelector('[role="group"][aria-label="Zoom"]')`;
const drawingWidth = (root) => `Math.round((${root}).querySelector('[data-diagram-canvas] svg').getBoundingClientRect().width)`;
const FULLSCREEN = `document.querySelector('[role="dialog"][aria-modal="true"][aria-label="Sign-in flow"]')`;

const STRUCTURE = `(() => [...document.querySelectorAll('[data-chat-block="diagram"]')].map((el) => ({
  title: el.getAttribute("aria-label"),
  head: el.querySelector(':scope > header').textContent.trim(),
  headers: el.querySelectorAll('header').length,
  nested: el.querySelectorAll('[data-chat-block]').length + (el.parentElement.closest('[data-chat-block]') ? 1 : 0),
  actions: [...el.querySelectorAll(':scope > header button')].map((b) => b.getAttribute("aria-label") || b.textContent.trim()),
  drawn: !!el.querySelector('[data-diagram-canvas] svg'),
  error: !!el.querySelector('[data-diagram-error]'),
  footer: el.querySelector(':scope > footer')?.textContent.trim() ?? null,
  inside: [...el.querySelectorAll('[data-chat-block-body] [role="group"], [data-diagram-error] button')].every((n) => n.getBoundingClientRect().right <= el.getBoundingClientRect().right),
})))()`;

// 25b.19 (P-3): kanvas digulir sampai dasar, lalu kotak node terbawah (dan semua node) tidak boleh menyentuh grup zoom.
const CLEARANCE = `(root) => {
  const canvas = root.querySelector('[data-diagram-canvas] > div');
  canvas.scrollTop = canvas.scrollHeight;
  const z = root.querySelector('[role="group"][aria-label="Zoom"]').getBoundingClientRect();
  const nodes = [...canvas.querySelectorAll('g.node')].map((g) => g.getBoundingClientRect());
  const hit = (r) => r.left < z.right && r.right > z.left && r.top < z.bottom && r.bottom > z.top;
  const lowest = nodes.reduce((a, b) => (b.bottom > a.bottom ? b : a));
  const result = { lowestBottom: Math.round(lowest.bottom * 10) / 10, zoomTop: Math.round(z.top * 10) / 10, zoomH: Math.round(z.height * 10) / 10, lowestHit: hit(lowest), hits: nodes.filter(hit).length, padBottom: parseFloat(getComputedStyle(canvas).paddingBottom), zoomOffset: root.querySelector('[role="group"][aria-label="Zoom"]').offsetHeight };
  canvas.scrollTop = 0;
  return result;
}`;
// Ruang bawah kanvas dan skala diisi ResizeObserver sesudah frame berikutnya; diukur sebelum itu, node tampak tertutup zoom.
const SETTLED = `(root) => {
  const zoom = root?.querySelector('[role="group"][aria-label="Zoom"]');
  if (!zoom) return false;
  root.scrollIntoView({ block: "center" });
  const base = root.matches('[data-chat-block]') ? 18 : 12;
  return Math.abs(parseFloat(getComputedStyle(root.querySelector('[data-diagram-canvas] > div')).paddingBottom) - base - zoom.offsetHeight) < 1;
}`;
const checkClearance = async (name, root) => {
  // Tidak pernah mapan = bug nyata: pengukuran di bawah tetap jalan dan gagal.
  // Jendela tertutup jendela lain (hidden) tidak menghasilkan frame; tangkapan 1 px memaksanya.
  await waitFor(async () => {
    await page.send("Page.captureScreenshot", { format: "png", clip: { x: 0, y: 0, width: 1, height: 1, scale: 1 } });
    return ev(`(${SETTLED})(${root})`);
  });
  const r = await ev(`(${CLEARANCE})(${root})`);
  check(name, !r.lowestHit && r.hits === 0 && r.lowestBottom <= r.zoomTop, r);
};

// Kunci sama di mockup dan aplikasi; angka toleransi 0,5 px, warna harus persis.
const HELPERS = `const cs = (node) => getComputedStyle(node);
  const n = (v) => Math.round(parseFloat(v) * 10) / 10;
  const box = (node) => node.getBoundingClientRect();
  const button = (b, p) => ({ [p + "H"]: n(box(b).height), [p + "Bg"]: cs(b).backgroundColor, [p + "BorderW"]: n(cs(b).borderTopWidth), [p + "BorderColor"]: cs(b).borderTopColor, [p + "Radius"]: n(cs(b).borderTopLeftRadius), [p + "Color"]: cs(b).color });`;
const FRAME = `(el) => {
  ${HELPERS}
  const head = el.querySelector(':scope > header'), title = head.querySelector('h3'), type = head.querySelector('h3 + span');
  const [copy, more, expand] = head.querySelectorAll('button');
  return {
    cardBg: cs(el).backgroundColor, cardBorderW: n(cs(el).borderTopWidth), cardBorderColor: cs(el).borderTopColor, cardRadius: n(cs(el).borderTopLeftRadius),
    headPadT: n(cs(head).paddingTop), headPadL: n(cs(head).paddingLeft), headGap: n(cs(head).columnGap),
    titleSize: n(cs(title).fontSize), titleWeight: cs(title).fontWeight, titleColor: cs(title).color, typeSize: n(cs(type).fontSize), typeColor: cs(type).color,
    actsGap: n(box(more).left - box(copy).right), actsRight: n(box(el).right - box(expand).right),
    actsCenter: n((box(copy).top + box(copy).height / 2) - (box(head).top + box(head).height / 2)),
    ...button(copy, "icon"), iconW: n(box(copy).width),
  };
}`;
const NORMAL = `(el, app) => {
  ${HELPERS}
  const body = app ? el.querySelector(':scope > [data-chat-block-body]') : el.querySelector('.dgm');
  const canvas = app ? el.querySelector('[data-diagram-canvas] > div') : body;
  const rect = app ? el.querySelector('g.node rect') : null, node = app ? null : el.querySelector('.node');
  const label = app ? el.querySelector('g.node .nodeLabel, g.node text') : node;
  const zoom = el.querySelector('[role="group"][aria-label="Zoom"]'), z = zoom.querySelectorAll('button')[1];
  const host = app ? el.querySelector('[data-diagram-canvas]') : body;
  return {
    bodyLineW: n(cs(body).borderTopWidth), bodyLineColor: cs(body).borderTopColor,
    canvasPadT: n(cs(canvas).paddingTop), canvasPadL: n(cs(canvas).paddingLeft), canvasBg: cs(canvas).backgroundColor, canvasBorderW: n(app ? cs(canvas).borderLeftWidth : cs(canvas).borderLeftWidth), canvasRadius: n(cs(canvas).borderTopLeftRadius),
    nodeBg: app ? cs(rect).fill : cs(node).backgroundColor, nodeBorderColor: app ? cs(rect).stroke : cs(node).borderTopColor,
    nodeBorderW: n(app ? cs(rect).strokeWidth : cs(node).borderTopWidth), nodeRadius: n(app ? cs(rect).rx : cs(node).borderTopLeftRadius),
    nodeSize: n(cs(label).fontSize), nodeColor: cs(label).color,
    edgeColor: app ? cs(el.querySelector('path.flowchart-link')).stroke : cs(el.querySelector('.arrow')).color,
    zoomRight: n(box(host).right - box(zoom).right), zoomBottom: n(box(host).bottom - box(zoom).bottom),
    zoomBg: cs(zoom).backgroundColor, zoomRadius: n(cs(zoom).borderTopLeftRadius), zoomPad: n(cs(zoom).paddingTop), zoomGap: n(cs(zoom).columnGap),
    zoomBtnPadT: n(cs(z).paddingTop), zoomBtnPadL: n(cs(z).paddingLeft), zoomBtnRadius: n(cs(z).borderTopLeftRadius), zoomBtnSize: n(cs(z).fontSize), zoomBtnColor: cs(z).color, zoomBtnH: n(box(z).height),
    zoomText: [...zoom.querySelectorAll('button')].map((b) => b.textContent.trim()).join("|"),
  };
}`;
const ERROR = `(el, app) => {
  ${HELPERS}
  const callout = app ? el.querySelector('[data-diagram-error]') : el.querySelector('.callout.bad');
  const sec = callout.parentElement, strong = callout.querySelector('b, span.font-semibold'), fix = callout.querySelector('button');
  return {
    secPadT: n(cs(sec).paddingTop), secPadL: n(cs(sec).paddingLeft),
    calloutBg: cs(callout).backgroundColor, calloutColor: cs(callout).color, calloutRadius: n(cs(callout).borderTopLeftRadius), calloutPadT: n(cs(callout).paddingTop), calloutPadL: n(cs(callout).paddingLeft), calloutGap: n(cs(callout).columnGap), calloutSize: n(cs(callout).fontSize), calloutBorderW: n(cs(callout).borderTopWidth),
    boldWeight: cs(strong).fontWeight, boldText: strong.textContent.trim(),
    ...button(fix, "fix"), fixSize: n(cs(fix).fontSize), fixWeight: cs(fix).fontWeight, fixPadL: n(cs(fix).paddingLeft), fixText: fix.textContent.trim(),
  };
}`;
const MENU = `(el, menu) => {
  ${HELPERS}
  const items = [...menu.querySelectorAll('[role^="menuitem"], button')], item = items[0];
  const sep = menu.querySelector('[role="separator"], :scope > div[style]');
  const trigger = el.querySelector(':scope > header button[aria-label="More actions"]');
  return {
    menuBg: cs(menu).backgroundColor, menuBorderW: n(cs(menu).borderTopWidth), menuBorderColor: cs(menu).borderTopColor, menuRadius: n(cs(menu).borderTopLeftRadius), menuPad: n(cs(menu).paddingTop),
    itemPadT: n(cs(item).paddingTop), itemPadL: n(cs(item).paddingLeft), itemRadius: n(cs(item).borderTopLeftRadius), itemSize: n(cs(item).fontSize), itemColor: cs(item).color,
    items: items.map((i) => i.textContent.trim()).join("|"),
    sepH: n(box(sep).height), sepColor: cs(sep).backgroundColor,
    menuRightFromTrigger: n(box(menu).right - box(trigger).right), menuTopFromTrigger: n(box(menu).top - box(trigger).bottom),
  };
}`;

const mockupBrowser = await openMockupBrowser();
const mockupFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");
const mockupRoot = `document.querySelector('#root section.ab')`;
async function compare(tag, state, width, theme, appExpr, mockupExpr) {
  const st = state === "n" ? "" : `&st=${state}`;
  const mk = await mockupBrowser.measure({ file: mockupFile, hash: `v=diagram&mode=new${st}&w=${width}&theme=${theme}&bare=1`, width, expr: mockupExpr, shot: join(outDir, `mockup-${tag}-${state}.png`) });
  const app = await ev(appExpr);
  report.mockup[`${tag}-${state}`] = { mockup: mk, app, diffs: diffMetrics(mk, app) };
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
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  const ready = await waitFor(() => ev(`!!${card("Sign-in flow")}?.querySelector('g.node') && !!${card("Diagram")}?.querySelector('g.node') && !!${card("Broken flow")}?.querySelector('[data-diagram-error]')`), 60000);
  check("empat kartu diagram tampil (dua digambar, blok mermaid, gagal)", ready, await ev(STRUCTURE));

  for (const theme of ["light", "dark"]) {
    await ev(`(async () => {
      localStorage.setItem("works.theme", ${JSON.stringify(theme)});
      document.documentElement.dataset.theme = ${JSON.stringify(theme)};
      await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
    })()`);
    for (const width of [1280, 720]) {
      const tag = `${theme}-${width}`;
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(1200); // render ulang Mermaid untuk tema baru
      const s = await ev(STRUCTURE);
      report.geometry[tag] = s;
      const by = Object.fromEntries(s.map((b) => [b.title, b]));
      check(`${tag}: satu bingkai + satu kepala per diagram`, s.length === 4 && s.every((b) => b.headers === 1 && b.nested === 0 && b.inside), s);
      check(`${tag}: aksi kepala artefak`, by["Sign-in flow"]?.actions.join("|") === "Copy diagram code|More actions|Expand to panel", by["Sign-in flow"]?.actions);
      check(`${tag}: blok mermaid berbingkai, judul sekali, tanpa Expand`, by.Diagram?.head === "Diagram" && by.Diagram.actions.join("|") === "Copy diagram code|More actions", by.Diagram);
      const frames = await ev(`[${card("Diagram")}, ${card("Sign-in flow")}].map((el) => { const h = el.querySelector(':scope > header'), t = getComputedStyle(h.querySelector('h3')); return [Math.round(h.getBoundingClientRect().height), t.fontSize, t.lineHeight, t.marginTop].join(" "); })`);
      check(`${tag}: kepala blok mermaid sama dengan kartu artefak`, frames[0] === frames[1], frames);
      // Kolom teks jawaban boleh sedikit lebih sempit daripada kartu artefak; kartu harus mengisinya penuh.
      const widths = await ev(`(() => { const el = ${card("Diagram")}; return [el.getBoundingClientRect().width, Math.min(768, el.closest(".chat-prose").getBoundingClientRect().width)].map(Math.round); })()`);
      check(`${tag}: blok mermaid mengisi kolom teks`, widths[0] === widths[1], widths);
      check(`${tag}: Fit to screen hanya di kaki diagram tinggi`, by["Deploy steps"]?.footer === "Fit to screen" && by["Sign-in flow"]?.footer === null, [by["Deploy steps"]?.footer, by["Sign-in flow"]?.footer]);
      check(`${tag}: keadaan gagal`, by["Broken flow"]?.error && !by["Broken flow"].drawn, by["Broken flow"]);
      check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
      for (const title of ["Sign-in flow", "Deploy steps", "Diagram"]) await checkClearance(`${tag}: node "${title}" tidak di bawah kontrol zoom`, card(title));

      // Keadaan biasa: aksi kepala dan zoom muncul saat hover.
      await ev(`${card("Sign-in flow")}.scrollIntoView({ block: "center" })`);
      await mouse("mouseMoved", 2, 2);
      await sleep(400);
      check(`${tag}: zoom tersembunyi tanpa hover`, (await ev(`getComputedStyle(${zoomGroup(card("Sign-in flow"))}).opacity`)) === "0");
      const hovered = await hover(`${card("Sign-in flow")}.querySelector('[data-diagram-canvas]')`, `getComputedStyle(${zoomGroup(card("Sign-in flow"))}).opacity === "1" && ${actsOpacity("Sign-in flow")} === "1"`);
      check(`${tag}: aksi kepala dan zoom tampil saat hover`, hovered === true);
      await shot(`${tag}-n`);
      await compare(tag, "n", width, theme, `({ ...(${FRAME})(${card("Sign-in flow")}), ...(${NORMAL})(${card("Sign-in flow")}, true) })`, `({ ...(${FRAME})(${mockupRoot}), ...(${NORMAL})(${mockupRoot}, false) })`);

      // Menu ⋯ lewat klik.
      await click(headButton("Sign-in flow", "More actions"));
      await mouse("mouseMoved", 2, 2);
      await sleep(300);
      check(`${tag}: isi menu ⋯, aksi kepala tetap tampil`, (await ev(menuLabels)) === "Save as SVG|Save as PNG|View source" && (await ev(actsOpacity("Sign-in flow"))) === "1", await ev(menuLabels));
      await shot(`${tag}-menu`);
      await compare(tag, "menu", width, theme, `(${MENU})(${card("Sign-in flow")}, document.querySelector('[role="menu"]'))`, `(${MENU})(${mockupRoot}, document.querySelector('#root .menu'))`);
      await press("Escape");

      // Gagal digambar.
      await ev(`${card("Broken flow")}.scrollIntoView({ block: "center" })`);
      await hover(`${card("Broken flow")}.querySelector('h3')`, `${actsOpacity("Broken flow")} === "1"`);
      await shot(`${tag}-err`);
      await compare(tag, "err", width, theme, `({ ...(${FRAME})(${card("Broken flow")}), ...(${ERROR})(${card("Broken flow")}, true) })`, `({ ...(${FRAME})(${mockupRoot}), ...(${ERROR})(${mockupRoot}, false) })`);
      await ev(`${card("Diagram")}.scrollIntoView({ block: "center" })`);
      await sleep(300);
      await shot(`${tag}-blok-mermaid`);
    }
  }

  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(1200);
  await ev(`(() => {
    window.__downloads = [];
    const realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__downloads.push(this.download); return; } return realClick.call(this); };
  })()`);

  // Zoom lewat klik dan keyboard.
  const sign = card("Sign-in flow");
  await ev(`${sign}.scrollIntoView({ block: "center" })`);
  const natural = await ev(drawingWidth(sign));
  await click(buttonIn(zoomGroup(sign), "Zoom in on diagram"));
  const bigger = await ev(drawingWidth(sign));
  check("zoom in lewat klik memperbesar diagram", Math.abs(bigger - natural * 1.25) <= 2, [natural, bigger]);
  await ev(`${buttonIn(zoomGroup(sign), "Reset zoom")}.focus()`);
  check("keyboard: zoom tampil saat fokus", (await waitFor(() => ev(`getComputedStyle(${zoomGroup(sign)}).opacity === "1"`), 3000)) === true);
  await press("Enter");
  check("reset zoom lewat Enter", Math.abs((await ev(drawingWidth(sign))) - natural) <= 1);
  await press("Tab");
  check("keyboard: Tab ke zoom in", (await ev(focused)) === "Zoom in on diagram", await ev(focused));

  // Klik node menyorot.
  await click(`${sign}.querySelector('g.node rect')`);
  check("klik node menyorot", await ev(`!!${sign}.querySelector('g.node.works-node-selected')`));

  // Aksi kepala lewat keyboard.
  await mouse("mouseMoved", 2, 2);
  await ev(`${headButton("Sign-in flow", "Copy diagram code")}.focus()`);
  check("keyboard: aksi kepala tampil saat fokus", (await waitFor(async () => (await ev(actsOpacity("Sign-in flow"))) === "1", 3000)) === true);
  await press("Enter");
  check("keyboard: Copy lewat Enter", await waitFor(() => ev(`${headButton("Sign-in flow", "Copy diagram code")}.title === "✓ Copied"`), 3000));
  await press("Tab");
  check("keyboard: Tab ke More actions", (await ev(focused)) === "More actions", await ev(focused));
  await press("Tab");
  check("keyboard: Tab ke Expand", (await ev(focused)) === "Expand to panel", await ev(focused));
  await ev(`${headButton("Sign-in flow", "More actions")}.focus()`);
  await press("Enter");
  check("keyboard: menu terbuka lewat Enter", await ev(`!!${menuItem("View source")}`));
  await press("Escape");
  check("keyboard: Escape menutup menu, fokus kembali ke ⋯", (await ev(focused)) === "More actions", await ev(focused));

  // Simpan SVG dan PNG nyata (unduhan ditangkap di anchor).
  for (const ext of ["svg", "png"]) {
    await click(headButton("Sign-in flow", "More actions"));
    await click(menuItem(`Save as ${ext.toUpperCase()}`));
    check(`simpan ${ext}`, await waitFor(() => ev(`window.__downloads.includes("Sign-in flow.${ext}")`), 15000), await ev(`window.__downloads`));
  }

  // View source: bercentang, buka lalu tutup.
  await click(headButton("Sign-in flow", "More actions"));
  await click(menuItem("View source"));
  const source = await waitFor(() => ev(`(() => { const s = ${sign}.querySelector('[data-diagram-source]'); return s && s.textContent.includes("Sign-in page") ? { top: s.getBoundingClientRect().top - ${sign}.querySelector('[data-diagram-canvas]').getBoundingClientRect().bottom } : null; })()`), 5000);
  check("View source membuka kode di bawah kanvas", source && Math.abs(source.top) <= 1, source);
  await ev(`${sign}.scrollIntoView({ block: "center" })`);
  await shot("light-1280-view-source");
  await click(headButton("Sign-in flow", "More actions"));
  check("View source tercentang", (await ev(`${menuItem("View source")}.getAttribute("aria-checked")`)) === "true");
  await click(menuItem("View source"));
  check("View source menutup", await waitFor(() => ev(`!${sign}.querySelector('[data-diagram-source]')`), 5000));

  // Fit to screen di kaki kartu.
  const tall = card("Deploy steps");
  const before = await ev(`${tall}.querySelector('[data-diagram-canvas] > div').scrollHeight`);
  await click(buttonIn(tall, "Fit to screen"));
  const fit = await ev(`(() => { const c = ${tall}.querySelector('[data-diagram-canvas] > div'); return { scroll: c.scrollHeight, client: c.clientHeight, pressed: ${buttonIn(tall, "Fit to screen")}.getAttribute("aria-pressed") }; })()`);
  check("Fit to screen: seluruh diagram muat 420 tanpa scroll", fit.pressed === "true" && fit.client <= 420 && fit.scroll <= fit.client + 1, { before, ...fit });
  await shot("light-1280-fit");

  // Gagal digambar: menu hanya View source; Try to fix mengirim permintaan regenerasi (ditahan, tidak sampai ke model).
  await click(headButton("Broken flow", "More actions"));
  check("gagal: menu hanya View source", (await ev(menuLabels)) === "View source", await ev(menuLabels));
  await click(menuItem("View source"));
  check("gagal: kode sumber bisa dilihat", await waitFor(() => ev(`${card("Broken flow")}.querySelector('[data-diagram-source]')?.textContent.includes("-->>")`), 5000));
  await ev(`${card("Broken flow")}.scrollIntoView({ block: "center" })`);
  await shot("light-1280-err-source");
  await ev(`(() => { window.__realFetch = window.fetch.bind(window); window.__posts = []; window.fetch = (url, init) => { if (init?.method === "POST") { window.__posts.push({ url: String(url), body: init.body instanceof FormData ? JSON.stringify([...init.body].filter(([, v]) => typeof v === "string")) : String(init.body) }); return new Promise(() => {}); } return window.__realFetch(url, init); }; })()`);
  await click(buttonIn(card("Broken flow"), "Try to fix"));
  const post = await waitFor(() => ev(`window.__posts.find((p) => p.body.includes("Invalid Mermaid syntax")) ?? null`), 10000);
  check("Try to fix mengirim regenerasi dengan hint galat", post, post?.url ?? (await ev(`window.__posts`)));
  await ev(`window.fetch = window.__realFetch`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!${sign}?.querySelector('g.node')`), 60000);

  // Panel pratinjau + layar penuh.
  await click(headButton("Sign-in flow", "Expand to panel"));
  const PANEL = `document.querySelector('[data-file-preview-dialog]')`;
  const panel = await waitFor(() => ev(`(() => { const d = ${PANEL}; if (!d?.querySelector('[data-diagram-canvas] g.node')) return null; return { frames: d.querySelectorAll('[data-chat-block]').length, labels: [...d.querySelectorAll('button')].map((b) => b.getAttribute("aria-label") || b.textContent.trim()) }; })()`), 15000);
  check("panel: tanpa bingkai, aksi Copy, ⋯, layar penuh, zoom", panel && panel.frames === 0 && ["Copy diagram code", "More actions", "Expand to fullscreen", "Zoom in on diagram"].every((a) => panel.labels.includes(a)), panel);
  await checkClearance("panel: node tidak di bawah kontrol zoom", PANEL);
  await shot("light-1280-panel");
  await ev(`${buttonIn(PANEL, "Expand to fullscreen")}.focus()`);
  await press("Enter");
  const full = await waitFor(() => ev(`(() => { const d = ${FULLSCREEN}; if (!d?.querySelector('g.node')) return null; const c = d.firstElementChild; return { radius: getComputedStyle(c).borderTopLeftRadius, bg: getComputedStyle(c).backgroundColor, exits: [...d.querySelectorAll('button')].filter((b) => b.getAttribute("aria-label") === "Exit fullscreen").length, focus: ${focused} }; })()`), 10000);
  check("layar penuh lewat Enter: radius 16, satu tombol keluar, fokus di sana", full?.radius === "16px" && full.exits === 1 && full.focus === "Exit fullscreen", full);
  await checkClearance("layar penuh: node tidak di bawah kontrol zoom", FULLSCREEN);
  await shot("light-1280-fullscreen");
  await ev(`${buttonIn(FULLSCREEN, "More actions")}.focus()`);
  await press("Enter");
  check("layar penuh: menu tampil di atas dialog", await ev(`(() => { const i = ${menuItem("Save as SVG")}; const r = i.getBoundingClientRect(); return i.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2)); })()`));
  await press("Escape");
  check("layar penuh: Escape pertama hanya menutup menu", await waitFor(() => ev(`!!${FULLSCREEN} && !document.querySelector('[role="menu"]')`), 5000));
  await click(buttonIn(FULLSCREEN, "More actions"));
  await click(menuItem("View source"));
  check("layar penuh: View source lewat klik, dialog tetap", await waitFor(() => ev(`!!${FULLSCREEN}?.querySelector('[data-diagram-source]')`), 5000));
  await shot("light-1280-fullscreen-source");
  await ev(`${buttonIn(FULLSCREEN, "Exit fullscreen")}.focus()`);
  await press("Escape");
  check("layar penuh: Escape keluar", await waitFor(() => ev(`!${FULLSCREEN} && !!${PANEL}`), 5000));
  check("layar penuh: fokus kembali ke pemicu", (await ev(focused)) === "Expand to fullscreen", await ev(focused));
  await click(buttonIn(PANEL, "Expand to fullscreen"));
  await waitFor(() => ev(`!!${FULLSCREEN}`), 5000);
  await click(buttonIn(FULLSCREEN, "Exit fullscreen"));
  check("layar penuh: tombol keluar lewat klik", await waitFor(() => ev(`!${FULLSCREEN}`), 5000));

  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} catch (error) {
  // Dicetak di sini: pembersihan profil mockup bisa gagal EPERM dan menutupi galat asli.
  console.error(error);
  failures.push(String(error?.message ?? error));
} finally {
  writeFileSync(join(outDir, "hasil-25b-7.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
  mockupBrowser.close();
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
for (const [scene, r] of Object.entries(report.mockup)) for (const d of r.diffs) diffs.set(`${scene.split("-").slice(2).join("-")}.${d.key}`, `mockup ${d.mockup} | app ${d.app}`);
console.log(`\nSelisih mockup (${diffs.size}):`);
for (const [key, value] of diffs) console.log(`  ${key}: ${value}`);

if (failures.length) {
  console.error("\nGAGAL:", failures.join("\n"));
  process.exit(1);
}
console.log(`\nSEMUA LULUS (${Object.keys(report.checks).length} cek). Bukti: ${outDir}`);
process.exit(0);
