/**
 * 25b.5 Dokumen dan gambar: uji interaksi Electron nyata (aksi kepala kartu, menu ⋯, ekspor, panel pratinjau) + banding piksel
 * dengan mockup komponen chat tab "doc" dan "image", tema light / dark, lebar 1280 dan 720. WORKS_DATA_DIR terisolasi.
 *   node apps/desktop/test/25b-5-dokumen-gambar-interaksi.mjs docs/status/komparasi/bukti/fase-25b-5   (butuh `npm run build -w @works/ui`)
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-5"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-5-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Satu percakapan: dokumen (isi sama dengan mockup) + gambar PNG 1200x800 palsu (harus dibatasi tinggi 320).
const seedCode = `
import base64, os, struct, sys, zlib
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
def chunk(t, d):
    return struct.pack(">I", len(d)) + t + d + struct.pack(">I", zlib.crc32(t + d))
w, h = 1200, 800
raw = b"".join(b"\\x00" + bytes((61, 95, 143)) * w for _ in range(h))
png = b"\\x89PNG\\r\\n\\x1a\\n" + chunk(b"IHDR", struct.pack(">IIBBBBB", w, h, 8, 2, 0, 0, 0)) + chunk(b"IDAT", zlib.compress(raw)) + chunk(b"IEND", b"")
md = "#### What's new\\n\\n- Install local models from the catalog with one click.\\n- See a live status table for every API key.\\n\\nUpdate from **Settings \\u203a About**. Your chats and settings stay as they are."
artifacts = [
    {"type": "document", "title": "Release notes 1.12.0", "content": md},
    {"type": "image", "title": "Mountain lake at dawn", "url": "data:image/png;base64," + base64.b64encode(png).decode()},
]
cid = db.insert("conversations", {"title": "Catatan rilis"})["id"]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Tulis catatan rilis dan gambarnya"})
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Berikut hasilnya.", "parent_id": u["id"], "artifacts": artifacts})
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
  await sleep(200);
}
const mouse = (type, x, y, extra = {}) => page.send("Input.dispatchMouseEvent", { type, x, y, ...extra });
/** Klik nyata di tengah elemen hasil ekspresi `find`. */
async function click(find) {
  const p = await ev(`(() => { const el = ${find}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  if (!p) throw new Error(`elemen tidak ada: ${find}`);
  await mouse("mouseMoved", ...p);
  await mouse("mousePressed", ...p, { button: "left", clickCount: 1 });
  await mouse("mouseReleased", ...p, { button: "left", clickCount: 1 });
  await sleep(300);
}
const card = (type) => `document.querySelector('[data-chat-block="${type}"]')`;
const headButton = (type, label) => `[...${card(type)}.querySelectorAll(':scope > header button')].find((b) => (b.getAttribute("aria-label") || b.textContent.trim()) === ${JSON.stringify(label)})`;
const menuItem = (label) => `[...document.querySelectorAll('[role="menu"] [role="menuitem"]')].find((i) => i.textContent.trim() === ${JSON.stringify(label)})`;
const focused = `(document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.trim().slice(0, 40) || document.activeElement?.tagName)`;
const actsOpacity = (type) => `getComputedStyle(${headButton(type, "Expand to panel")}.parentElement).opacity`;

const STRUCTURE = `(() => [...document.querySelectorAll('[data-chat-block]')].map((el) => ({
  type: el.dataset.chatBlock,
  headers: el.querySelectorAll('header').length,
  nested: el.querySelectorAll('[data-chat-block]').length + (el.parentElement.closest('[data-chat-block]') ? 1 : 0),
  actions: [...el.querySelectorAll(':scope > header button')].map((b) => b.getAttribute("aria-label") || b.textContent.trim()),
  bodyButtons: [...el.querySelectorAll(':scope > [data-chat-block-body] button')].filter((b) => !b.querySelector('img')).length,
})))()`;

// Kunci sama di mockup dan aplikasi; angka toleransi 0,5 px, warna harus persis.
const METRICS = `(el, kind) => {
  const cs = (node) => getComputedStyle(node);
  const n = (v) => Math.round(parseFloat(v) * 10) / 10;
  const box = (node) => node.getBoundingClientRect();
  const head = el.querySelector(':scope > header'), body = el.querySelector(':scope > [data-chat-block-body], :scope > .sec');
  const buttons = [...head.querySelectorAll('button')], text = buttons[0], icons = buttons.slice(1);
  const expand = icons[icons.length - 1];
  const button = (b, p) => ({ [p + "H"]: n(box(b).height), [p + "Bg"]: cs(b).backgroundColor, [p + "BorderW"]: n(cs(b).borderTopWidth), [p + "BorderColor"]: cs(b).borderTopColor, [p + "Radius"]: n(cs(b).borderTopLeftRadius), [p + "Color"]: cs(b).color });
  const out = {
    cardBg: cs(el).backgroundColor, cardBorderW: n(cs(el).borderTopWidth), cardBorderColor: cs(el).borderTopColor, cardRadius: n(cs(el).borderTopLeftRadius),
    headPadT: n(cs(head).paddingTop), headPadL: n(cs(head).paddingLeft), headGap: n(cs(head).columnGap),
    bodyPadT: n(cs(body).paddingTop), bodyPadL: n(cs(body).paddingLeft), bodyLineW: n(cs(body).borderTopWidth), bodyLineColor: cs(body).borderTopColor,
    actsGap: n(box(buttons[1]).left - box(text).right),
    actsRight: n(box(el).right - box(expand).right),
    actsCenter: n((box(text).top + box(text).height / 2) - (box(head).top + box(head).height / 2)),
    ...button(text, "btn"), btnPadL: n(cs(text).paddingLeft), btnSize: n(cs(text).fontSize), btnWeight: cs(text).fontWeight,
    ...button(expand, "icon"), iconW: n(box(expand).width),
  };
  if (kind === "doc") {
    const h = body.querySelector('h4'), ul = body.querySelector('ul'), li = ul.querySelector('li'), p = body.querySelector(':scope p'), b = p.querySelector('b, strong');
    Object.assign(out, {
      hSize: n(cs(h).fontSize), hWeight: cs(h).fontWeight, hColor: cs(h).color, hTop: n(cs(h).marginTop), hBottom: n(cs(h).marginBottom),
      ulTop: n(cs(ul).marginTop), ulBottom: n(cs(ul).marginBottom), ulPadL: n(cs(ul).paddingLeft), liPadL: n(cs(li).paddingLeft), liTop: n(cs(li).marginTop), liSize: n(cs(li).fontSize), liLine: n(cs(li).lineHeight), liColor: cs(li).color,
      pTop: n(cs(p).marginTop), pBottom: n(cs(p).marginBottom), boldWeight: cs(b).fontWeight, boldColor: cs(b).color,
    });
  } else {
    const img = body.querySelector('img, .img8');
    Object.assign(out, {
      imgRadius: n(cs(img).borderTopLeftRadius), imgBorderW: n(cs(img).borderTopWidth), imgBorderColor: cs(img).borderTopColor,
      imgMaxH: cs(img).maxHeight, imgTop: n(box(img).top - box(body).top), imgLeft: n(box(img).left - box(body).left),
    });
  }
  return out;
}`;
const MENU = `(el, menu) => {
  const cs = (node) => getComputedStyle(node);
  const n = (v) => Math.round(parseFloat(v) * 10) / 10;
  const box = (node) => node.getBoundingClientRect();
  const item = menu.querySelector('[role="menuitem"], button');
  const trigger = [...el.querySelectorAll(':scope > header button')].find((b) => b.getAttribute("aria-label") === "More actions");
  return {
    menuBg: cs(menu).backgroundColor, menuBorderW: n(cs(menu).borderTopWidth), menuBorderColor: cs(menu).borderTopColor, menuRadius: n(cs(menu).borderTopLeftRadius), menuPad: n(cs(menu).paddingTop),
    itemPadT: n(cs(item).paddingTop), itemPadL: n(cs(item).paddingLeft), itemRadius: n(cs(item).borderTopLeftRadius), itemSize: n(cs(item).fontSize), itemColor: cs(item).color,
    items: [...menu.querySelectorAll('[role="menuitem"], button')].map((i) => i.textContent.trim()).join("|"),
    menuRightFromTrigger: n(box(menu).right - box(trigger).right), menuTopFromTrigger: n(box(menu).top - box(trigger).bottom),
  };
}`;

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
  const ready = await waitFor(() => ev(`!!${card("document")} && !!${card("image")}?.querySelector('img')?.complete`), 30000);
  check("kartu dokumen dan gambar tampil inline", ready);
  check("panel pratinjau tidak terbuka sendiri", await ev(`!document.querySelector('[data-file-preview-dialog]')`));

  for (const theme of ["light", "dark"]) {
    await ev(`(async () => {
      localStorage.setItem("works.theme", ${JSON.stringify(theme)});
      document.documentElement.dataset.theme = ${JSON.stringify(theme)};
      await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)});
    })()`);
    for (const width of [1280, 720]) {
      const tag = `${theme}-${width}`;
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      await sleep(400);
      const s = await ev(STRUCTURE);
      report.geometry[tag] = s;
      check(`${tag}: satu bingkai + satu kepala per artefak`, s.length === 2 && s.every((b) => b.headers === 1 && b.nested === 0), s);
      check(`${tag}: aksi kepala dokumen`, s[0]?.actions.join("|") === "Copy|More actions|Expand to panel", s[0]?.actions);
      check(`${tag}: aksi kepala gambar`, s[1]?.actions.join("|") === "Download|Expand to panel", s[1]?.actions);
      const img = await ev(`(() => { const i = ${card("image")}.querySelector('img'), r = i.getBoundingClientRect(), b = i.closest('[data-chat-block-body]').getBoundingClientRect(); return { w: i.clientWidth, h: i.clientHeight, outerH: Math.round(r.height), inside: r.right <= b.right, natural: [i.naturalWidth, i.naturalHeight] }; })()`);
      check(`${tag}: gambar maks 320, rasio utuh, di dalam kartu`, img.outerH <= 320 && img.inside && Math.abs(img.w / img.h - 1.5) < 0.02, img);
      check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));

      for (const [kind, type] of [["doc", "document"], ["image", "image"]]) {
        await ev(`${card(type)}.scrollIntoView({ block: "center" })`);
        // Aksi kepala muncul saat hover (perilaku ChatBlock bersama); mouse ditaruh di judul kartu.
        const p = await ev(`(() => { const r = ${card(type)}.querySelector('h3').getBoundingClientRect(); return [r.x + 4, r.y + r.height / 2]; })()`);
        await mouse("mouseMoved", ...p);
        await sleep(300);
        // Mesin sibuk atau scroll chat bisa menggeser kartu: hitung ulang posisi lalu gerakkan lagi sampai tampil.
        const hovered = await waitFor(async () => {
          const q = await ev(`(() => { const r = ${card(type)}.querySelector('h3').getBoundingClientRect(); return [r.x + 5, r.y + r.height / 2]; })()`);
          await mouse("mouseMoved", ...q);
          await sleep(200);
          return (await ev(actsOpacity(type))) === "1";
        }, 5000);
        check(`${tag}: aksi kepala ${type} tampil saat hover`, hovered === true);
        await shot(`${tag}-${kind}`);
        const mk = await mockupBrowser.measure({ file: mockupFile, hash: `v=${kind}&mode=new&w=${width}&theme=${theme}&bare=1`, width, expr: `(${METRICS})(document.querySelector('#root section.ab'), "${kind}")`, shot: join(outDir, `mockup-${tag}-${kind}.png`) });
        const app = await ev(`(${METRICS})(${card(type)}, "${kind}")`);
        report.mockup[`${tag}-${kind}`] = { mockup: mk, app, diffs: diffMetrics(mk, app) };
      }

      await click(headButton("document", "More actions"));
      await mouse("mouseMoved", 2, 2);
      await sleep(300);
      check(`${tag}: menu ⋯ terbuka lewat klik, aksi kepala tetap tampil`, (await ev(`!!${menuItem("Request revision")}`)) && (await ev(actsOpacity("document"))) === "1", await ev(actsOpacity("document")));
      await shot(`${tag}-doc-menu`);
      const mkMenu = await mockupBrowser.measure({ file: mockupFile, hash: `v=doc&mode=new&st=menu&w=${width}&theme=${theme}&bare=1`, width, expr: `(${MENU})(document.querySelector('#root section.ab'), document.querySelector('#root .menu'))`, shot: join(outDir, `mockup-${tag}-doc-menu.png`) });
      const appMenu = await ev(`(${MENU})(${card("document")}, document.querySelector('[role="menu"]'))`);
      report.mockup[`${tag}-doc-menu`] = { mockup: mkMenu, app: appMenu, diffs: diffMetrics(mkMenu, appMenu) };
      await press("Escape");
    }
  }

  // Keyboard: Copy (Enter), Tab ke ⋯ dan Expand, menu lewat Enter, Escape mengembalikan fokus.
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await sleep(300);
  await mouse("mouseMoved", 2, 2);
  await ev(`${headButton("document", "Copy")}.focus()`);
  check("keyboard: aksi kepala tampil saat fokus", (await waitFor(async () => (await ev(actsOpacity("document"))) === "1", 3000)) === true);
  await press("Enter");
  check("keyboard: Copy lewat Enter", await waitFor(() => ev(`!!${headButton("document", "✓ Copied")}`), 3000));
  await press("Tab");
  check("keyboard: Tab ke More actions", (await ev(focused)) === "More actions", await ev(focused));
  await press("Tab");
  check("keyboard: Tab ke Expand", (await ev(focused)) === "Expand to panel", await ev(focused));
  await ev(`${headButton("document", "More actions")}.focus()`);
  await press("Enter");
  check("keyboard: menu terbuka lewat Enter", await ev(`!!${menuItem("Download as Word")}`));
  await press("Escape");
  check("keyboard: Escape menutup menu, fokus kembali ke ⋯", (await ev(focused)) === "More actions", await ev(focused));

  // Ekspor nyata ke backend; unduhan ditangkap di anchor supaya tidak membuka dialog simpan.
  await ev(`(() => {
    window.__downloads = [];
    const realClick = HTMLAnchorElement.prototype.click;
    HTMLAnchorElement.prototype.click = function () { if (this.download) { window.__downloads.push(this.download); return; } return realClick.call(this); };
    const realFetch = window.fetch.bind(window);
    window.__realFetch = realFetch;
  })()`);
  for (const [label, ext] of [["Download as Markdown", "md"], ["Download as PDF", "pdf"], ["Download as Word", "docx"]]) {
    await click(headButton("document", "More actions"));
    await click(menuItem(label));
    check(`ekspor ${ext} tersimpan`, await waitFor(() => ev(`window.__downloads.includes("Release notes 1.12.0.${ext}")`), 30000), await ev(`window.__downloads`));
    if (await ev(`!!document.querySelector('[role="menu"]')`)) await press("Escape");
  }

  // Status memuat: ekspor PDF ditahan, item menu nonaktif + spinner; setelah dilepas aktif lagi.
  await ev(`(() => { window.fetch = (url, init) => String(url).includes("export") ? new Promise((res) => { window.__release = () => res(window.__realFetch(url, init)); }) : window.__realFetch(url, init); })()`);
  await click(headButton("document", "More actions"));
  await click(menuItem("Download as PDF"));
  await click(headButton("document", "More actions"));
  const busy = await ev(`(() => { const i = ${menuItem("Download as PDF")}; return { disabled: i?.hasAttribute("data-disabled"), spinner: !!i?.querySelector(".animate-spin") }; })()`);
  check("status memuat ekspor tampil di item menu", busy.disabled && busy.spinner, busy);
  await shot("light-1280-doc-menu-exporting");
  await ev(`window.__release()`);
  check("item aktif lagi setelah ekspor selesai", await waitFor(() => ev(`!${menuItem("Download as PDF")}?.hasAttribute("data-disabled")`), 30000));
  await press("Escape");
  await ev(`window.fetch = window.__realFetch`);

  // Request revision dengan teks terpilih.
  await ev(`(() => { const li = ${card("document")}.querySelector('li'); const r = document.createRange(); r.selectNodeContents(li); const s = getSelection(); s.removeAllRanges(); s.addRange(r); })()`);
  await ev(`${headButton("document", "More actions")}.focus()`);
  await press("Enter");
  await waitFor(() => ev(`!!${menuItem("Request revision")}`), 5000);
  await sleep(300); // animasi buka menu selesai sebelum posisi klik dihitung
  await click(menuItem("Request revision"));
  const composer = await waitFor(() => ev(`document.activeElement?.matches("[data-composer-input]") && document.activeElement.textContent.startsWith("Revise") ? document.activeElement.textContent : null`), 5000);
  check("Request revision mengisi komposer dengan teks terpilih dan memindah fokus", composer?.includes("Install local models"), composer ?? (await ev(focused)));

  await click(headButton("image", "Download"));
  check("unduh gambar lewat klik", await waitFor(() => ev(`window.__downloads.some((d) => d.endsWith(".png"))`), 10000), await ev(`window.__downloads`));
  await ev(`window.__downloads = []; ${headButton("image", "Download")}.focus()`);
  await press("Enter");
  check("unduh gambar lewat Enter", await waitFor(() => ev(`window.__downloads.some((d) => d.endsWith(".png"))`), 10000));

  // Panel pratinjau: tanpa bingkai/kepala ganda, aksi tetap ada.
  for (const [type, actions] of [["document", ["Copy", "More actions"]], ["image", ["Download"]]]) {
    await click(headButton(type, "Expand to panel"));
    const panel = await waitFor(() => ev(`(() => { const d = document.querySelector('[data-file-preview-dialog]'); if (!d || !d.querySelector(${JSON.stringify(type === "image" ? "img[data-image-block]" : ".prose")})) return null; const labels = [...d.querySelectorAll('button')].map((b) => b.getAttribute("aria-label") || b.textContent.trim()); return { frames: d.querySelectorAll('[data-chat-block]').length, headers: d.querySelectorAll('header').length, labels }; })()`), 10000);
    check(`panel ${type}: tanpa bingkai ChatBlock, aksi ada`, panel && panel.frames === 0 && panel.headers <= 1 && actions.every((a) => panel.labels.includes(a)), panel);
    await shot(`light-1280-panel-${type}`);
    await press("Escape");
    await waitFor(() => ev(`!document.querySelector('[data-file-preview-dialog]')`), 5000);
  }
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-5.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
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
