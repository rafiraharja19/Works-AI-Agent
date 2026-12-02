/**
 * 25b.3 Opsi dan resep: bandingkan ukuran di aplikasi Electron nyata dengan mockup tab 19 (options) dan 14 (recipe), tema light dan dark,
 * lebar 1280 dan 720; kotak centang dioperasikan dengan papan ketik; Options satu kolom bila kartu lebih sempit dari 560 px.
 * WORKS_DATA_DIR terisolasi; tidak menyentuh %APPDATA%\Works\works.db.
 *   node apps/desktop/test/25b-3-opsi-resep-interaksi.mjs docs/status/komparasi/bukti/fase-25b-3   (butuh `npm run build -w @works/ui`)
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-3"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

function freePort() {
  return new Promise((res, rej) => {
    const srv = createServer();
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      const p = typeof addr === "object" && addr ? addr.port : 19253;
      srv.close(() => res(p));
    });
    srv.on("error", rej);
  });
}

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-3-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

// Data palsu sama dengan mockup; kartu opsi kedua punya lima poin supaya "Show more" tampil.
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Opsi dan resep"})
cid = conv["id"]
def options(title, extra):
    return {"type": "options-card", "title": title, "options": [
      {"title": "Cloud folder", "description": "Sync the vault with OneDrive or Google Drive.", "bullets": ["Works on every device", "Free up to 5 GB", "Conflicts if two devices edit at once"] + extra},
      {"title": "Git repository", "description": "Commit the vault to a private GitHub repository.", "bullets": ["Full history of every change", "Needs a little setup", "Best for one main computer"]}]}
recipe = {"type": "recipe", "title": "Iced coffee", "description": "Strong, cold, and ready in five minutes.",
  "ingredients": [{"name": "Ground coffee", "amount": "20 g"}, {"name": "Hot water", "amount": "100 ml"}, {"name": "Ice", "amount": "1 cup"}, {"name": "Milk", "amount": "150 ml"}],
  "steps": [{"title": "Brew", "content": "Pour the hot water over the coffee and wait 4 minutes."}, {"title": "Chill", "content": "Fill a glass with ice and pour the coffee over it."}, {"title": "Finish", "content": "Top with milk and stir."}],
  "notes": "Use coarse grounds so the coffee does not turn bitter."}
artifacts = [options("Ways to back up your notes", []), options("More ways to back up", ["Costs more later", "Needs an account"]), recipe]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "How should I back up my notes?"})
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
async function key(name, code, vk, text) {
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: name, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: vk });
  await sleep(80);
}

// Metrik satu elemen; kunci sama di mockup dan aplikasi, angka toleransi 0,5 px, warna harus persis.
const MET = `(el) => { const cs = getComputedStyle(el), n = (v) => Math.round(parseFloat(v) * 10) / 10, r = el.getBoundingClientRect(); return {
  h: n(r.height), padT: n(cs.paddingTop), padB: n(cs.paddingBottom), padL: n(cs.paddingLeft), gap: cs.columnGap === "normal" ? 0 : n(cs.columnGap),
  fs: n(cs.fontSize), fw: cs.fontWeight, color: cs.color, bg: cs.backgroundColor, radius: n(cs.borderTopLeftRadius),
  bt: n(cs.borderTopWidth), btc: n(cs.borderTopWidth) ? cs.borderTopColor : "-", bl: n(cs.borderLeftWidth), blc: n(cs.borderLeftWidth) ? cs.borderLeftColor : "-" }; }`;
const PUT = `const M = ${MET}, out = {}, put = (p, el) => { const o = M(el); for (const k in o) out[p + "." + k] = o[k]; };
  const edge = (p, el, root) => { const a = el.getBoundingClientRect(), b = root.getBoundingClientRect(); out[p + ".insetL"] = Math.round(a.left - b.left); out[p + ".insetR"] = Math.round(b.right - a.right); };
  const inset = (cells, root) => { const r = root.getBoundingClientRect(); out["cell0.insetL"] = Math.round(cells[0].getBoundingClientRect().left - r.left); out["cell1.insetR"] = Math.round(r.right - cells[1].getBoundingClientRect().right); };
  const below = (p, a, b) => { out[p] = Math.round((b.getBoundingClientRect().top - a.getBoundingClientRect().bottom) * 10) / 10; };`;

const MK_OPTIONS = `(() => { ${PUT}
  const root = document.querySelector('#root section.ab'), cells = root.querySelectorAll('.optg > div'), c = cells[0];
  out.columns = cells[0].getBoundingClientRect().top === cells[1].getBoundingClientRect().top ? 2 : 1;
  put("cell0", c); put("cell1", cells[1]); inset(cells, root);
  put("title", c.querySelector('h4')); put("desc", c.querySelector('.hint'));
  const li = c.querySelectorAll('li'), label = li[0].querySelector('label'), box = label.querySelector('input');
  below("descToList", c.querySelector('.hint'), li[0]); below("itemGap", li[0], li[1]);
  put("label", label); out["box.w"] = box.getBoundingClientRect().width; out["box.h"] = box.getBoundingClientRect().height;
  out["box.gap"] = Math.round(parseFloat(getComputedStyle(label).columnGap));
  const more = root.querySelector('.optg + .sec'); put("more", more); put("moreBtn", more.querySelector('.btn'));
  box.click(); const cs = getComputedStyle(label); out["checked.color"] = cs.color; out["checked.line"] = cs.textDecorationLine;
  return out; })()`;

const APP_OPTIONS = `(() => { ${PUT}
  const roots = document.querySelectorAll('[data-chat-block="options-card"]'), root = roots[0], cells = root.querySelectorAll('[data-options="cell"]'), c = cells[0];
  out.columns = cells[0].getBoundingClientRect().top === cells[1].getBoundingClientRect().top ? 2 : 1;
  put("cell0", c); put("cell1", cells[1]); inset(cells, root);
  put("title", c.querySelector('h4')); put("desc", c.querySelector('h4 + p'));
  const li = c.querySelectorAll('li'), label = li[0].querySelector('label'), box = label.querySelector('[data-checkbox-box]');
  below("descToList", c.querySelector('h4 + p'), li[0]); below("itemGap", li[0], li[1]);
  const text = label.lastElementChild; put("label", text); out["box.w"] = box.getBoundingClientRect().width; out["box.h"] = box.getBoundingClientRect().height;
  out["box.gap"] = out["label.gap"] = Math.round(parseFloat(getComputedStyle(label).columnGap));
  const more = roots[1].querySelector('[data-options="more"]'); put("more", more); put("moreBtn", more.querySelector('button'));
  return out; })()`;

const MK_RECIPE = `(() => { ${PUT}
  const root = document.querySelector('#root section.ab'), secs = root.querySelectorAll('.sec');
  const desc = secs[0], head = root.querySelector('.sec.sub'), ing = root.querySelector('.r.ing'), step = root.querySelector('.r.step'), note = root.querySelector('.callout');
  put("desc", desc); put("descText", desc.querySelector('.hint')); edge("desc", desc, root);
  put("head", head); put("ing", ing); edge("ing", ing, root); put("name", ing.querySelector('b')); put("amount", ing.querySelector('code'));
  out["amount.mono"] = /mono|consolas/i.test(getComputedStyle(ing.querySelector('code')).fontFamily);
  put("step", step); put("number", step.querySelector('.no')); out["number.w"] = step.querySelector('.no').getBoundingClientRect().width; out["number.text"] = step.querySelector('.no').textContent;
  put("stepTitle", step.querySelector('b')); put("stepContent", step.querySelector('small')); put("note", note); put("noteSec", note.parentElement); edge("note", note, root);
  return out; })()`;

const APP_RECIPE = `(() => { ${PUT}
  const root = document.querySelector('[data-chat-block="recipe"]'), q = (s) => root.querySelector('[data-recipe="' + s + '"]');
  const desc = q("description"), head = q("heading"), ing = q("ingredient"), step = q("step"), note = q("note");
  put("desc", desc); put("descText", desc.querySelector("p")); edge("desc", desc, root);
  put("head", head); put("ing", ing); edge("ing", ing, root); put("name", q("name")); put("amount", q("amount"));
  out["amount.mono"] = /mono|consolas/i.test(getComputedStyle(q("amount")).fontFamily);
  put("step", step); put("number", q("number")); out["number.w"] = q("number").getBoundingClientRect().width; out["number.text"] = q("number").textContent;
  put("stepTitle", q("step-title")); put("stepContent", q("step-content")); put("note", note); put("noteSec", note.parentElement); edge("note", note, root);
  return out; })()`;

// Selisih yang bukan milik irisan ini dicatat sebagai info (alasan tertulis), bukan kegagalan.
const INFO = [
  [/^moreBtn\./, "diputuskan pemilik 2026-12-02: pertahankan app (primitif Button: 28 px, 12/600, plain teks foreground; sasaran sentuh 40 px di bawah 768 px)"],
  [/^(cell[01]|more)\.h$/, "diputuskan pemilik 2026-12-02: pertahankan app (tinggi mengikuti primitif Checkbox min-h-8/py-1 dan Button)"],
  [/^note\.bg$/, "diputuskan pemilik 2026-12-02: pertahankan app (token --status-info-bg gelap 0,12 vs --bg-accent mockup 0,18)"],
  [/^desc\.(bt|btc)$/, "bukan selisih: pada resep, garis rambut atas bagian pertama milik isi bingkai ChatBlock"],
];
const LINE_HEIGHT = "diputuskan pemilik 2026-12-02: pertahankan app (line-height token skala teks vs bawaan mockup 1,45)";
function cmp(mk, app) {
  const all = diffMetrics(mk, app);
  const why = (d) => {
    if (d.key.endsWith(".h") && !d.key.startsWith("box.") && Math.abs(d.mockup - d.app) <= 1.7) return LINE_HEIGHT;
    return INFO.find(([re]) => re.test(d.key))?.[1];
  };
  return { hard: all.filter((d) => !why(d)), info: all.filter(why).map((d) => ({ ...d, why: why(d) })) };
}
const mockupFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");
const mockupBrowser = await openMockupBrowser();
const block = (type, i = 0) => `document.querySelectorAll('[data-chat-block="${type}"]')[${i}]`;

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
      const at = `${theme}/${vp.label}`;
      await ev(`localStorage.setItem("works.theme", ${JSON.stringify(theme)}); location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
      await page.send("Page.reload");
      await page.send("Emulation.setDeviceMetricsOverride", { width: vp.width, height: 1400, deviceScaleFactor: 1, mobile: false });
      const ready = await waitFor(() => ev(`document.querySelectorAll('[data-chat-block="options-card"]').length >= 2 && !!${block("recipe")}`), 30000);
      check(`${at}: kartu opsi dan resep tampil`, ready);
      await ev(`document.documentElement.dataset.theme = ${JSON.stringify(theme)}; window.works?.desktop?.setTheme?.(${JSON.stringify(theme)})`);
      await sleep(400);
      check(`${at}: kotak centang kosong saat kartu dibuat`, await ev(`[...document.querySelectorAll('[data-chat-block="options-card"] input[type=checkbox]')].every((i) => !i.checked)`));

      for (const [tab, type, mkExpr, appExpr] of [["options", "options-card", MK_OPTIONS, APP_OPTIONS], ["recipe", "recipe", MK_RECIPE, APP_RECIPE]]) {
        await ev(`${block(type)}.scrollIntoView({ block: "start" })`);
        await sleep(150);
        await shot(`${theme}-${vp.label}-${tab}`);
        const mk = await mockupBrowser.measure({ file: mockupFile, hash: `v=${tab}&mode=new&w=${vp.label}&theme=${theme}&bare=1`, width: vp.width, expr: mkExpr, shot: join(outDir, `mockup-${theme}-${vp.label}-${tab}.png`) });
        const app = await ev(appExpr);
        if (tab === "options") {
          // Warna teks tercentang dibaca dari aplikasi setelah centang lewat papan ketik di bawah.
          await ev(`${block(type)}.querySelector('input').focus()`);
          await key(" ", "Space", 32, " ");
          Object.assign(app, await ev(`(() => { const cs = getComputedStyle(${block(type)}.querySelector('label').lastElementChild.firstElementChild); return { "checked.color": cs.color, "checked.line": cs.textDecorationLine }; })()`));
        }
        const { hard, info } = cmp(mk, app);
        report.mockup[`${theme}-${vp.label}-${tab}`] = { mockup: mk, app, hard, info };
        check(`${at}: "${tab}" cocok dengan mockup`, hard.length === 0, hard);
      }

      // Papan ketik: Spasi sudah mencentang poin pertama; Tab ke poin kedua, centang, lalu lepas poin kedua.
      const state = () => ev(`(() => { const a = document.activeElement; return { name: a?.labels?.[0]?.textContent, checked: [...${block("options-card")}.querySelectorAll('input')].slice(0, 2).map((i) => i.checked) }; })()`);
      await ev(`${block("options-card")}.scrollIntoView({ block: "start" })`);
      const first = await state();
      check(`${at}: Spasi mencentang; label = teks poin`, first.name === "Works on every device" && first.checked[0] === true, first);
      await key("Tab", "Tab", 9);
      await key(" ", "Space", 32, " ");
      const second = await state();
      check(`${at}: Tab lalu Spasi mencentang poin berikutnya`, second.name === "Free up to 5 GB" && second.checked[1] === true, second);
      await shot(`${theme}-${vp.label}-options-tercentang`);
      await key(" ", "Space", 32, " ");
      const third = await state();
      check(`${at}: Spasi lagi melepas centang`, third.checked[0] === true && third.checked[1] === false, third);

      // Show more dengan papan ketik: lima poin tampil, lalu dilipat lagi.
      const count = () => ev(`${block("options-card", 1)}.querySelectorAll('input').length`);
      const folded = await count();
      await ev(`${block("options-card", 1)}.querySelector('[data-options="more"] button').focus()`);
      await key("Enter", "Enter", 13, "\r");
      const open = await count();
      await ev(`${block("options-card", 1)}.scrollIntoView({ block: "start" })`);
      await shot(`${theme}-${vp.label}-options-terbuka`);
      await key("Enter", "Enter", 13, "\r");
      check(`${at}: Show more membuka dan melipat poin`, folded === 7 && open === 8 && (await count()) === 7, { folded, open });
      check(`${at}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
    }
    // Di bawah 560 px lebar kartu: satu kolom, dipisah garis rambut di atas.
    await page.send("Emulation.setDeviceMetricsOverride", { width: 520, height: 1400, deviceScaleFactor: 1, mobile: false });
    await sleep(500);
    await ev(`${block("options-card")}.scrollIntoView({ block: "start" })`);
    const narrow = await ev(`(() => { const root = ${block("options-card")}, [a, b] = root.querySelectorAll('[data-options="cell"]'), cs = getComputedStyle(b);
      return { card: Math.round(root.getBoundingClientRect().width), stacked: b.getBoundingClientRect().top >= a.getBoundingClientRect().bottom - 1, bt: parseFloat(cs.borderTopWidth) > 0, bl: parseFloat(cs.borderLeftWidth), scroll: document.documentElement.scrollWidth <= window.innerWidth }; })()`);
    await shot(`${theme}-520-options`);
    check(`${theme}/520: opsi satu kolom di bawah 560 px`, narrow.card < 560 && narrow.stacked && narrow.bt && narrow.bl === 0 && narrow.scroll, narrow);
  }
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-3.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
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
