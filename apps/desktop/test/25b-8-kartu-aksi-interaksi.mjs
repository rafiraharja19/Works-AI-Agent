/**
 * 25b.8 Kartu aksi: uji interaksi Electron nyata (keadaan menunggu, menyunting, konfirmasi hapus, selesai, gagal, galat kirim;
 * papan ketik dan klik; backend sungguhan) + banding piksel dengan mockup komponen chat tab "action", tema light / dark,
 * lebar 1280 dan 720. WORKS_DATA_DIR terisolasi.
 *   node apps/desktop/test/25b-8-kartu-aksi-interaksi.mjs docs/status/komparasi/bukti/fase-25b-8   (butuh `npm run build -w @works/ui`)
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
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "status", "komparasi", "bukti", "fase-25b-8"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = join(repoRoot, ".tmp-works-data", `electron-25b-8-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });
const pyEnv = { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" };
const pyHead = `
import json, os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
`;
const runPy = (code) => JSON.parse(execFileSync(python, ["-c", pyHead + code], { env: pyEnv, encoding: "utf8" }).trim().split(/\r?\n/).pop());

// Teks operasi sama dengan mockup. Percakapan: view (menunggu + sunting), done (keputusan tersimpan), flow, reject, single, yes.
const ids = runPy(`
db.reset()
from action_decisions import claim_decision, finish_decision
def reminder(title):
    return db.insert("personal_reminders", {"title": title})["id"]
dentist, gym, old_pass = reminder("Dentist"), reminder("Old gym plan"), reminder("Old pass")
def op(i, kind, summary, **payload):
    return {"id": i, "kind": kind, "resource": "personal_reminder", "summary": summary, "payload": payload}
create = op("op-create", "create", "Buy a birthday gift for Rina", title="Buy a birthday gift for Rina", category="pekerjaan", due_at="2027-11-19T10:00:00")
update = op("op-update", "update", "Move \\u201cDentist\\u201d to 10:00 tomorrow", reminder_id=dentist, title="Dentist at 10:00")
delete = op("op-delete", "delete", "Remove \\u201cOld gym plan\\u201d", reminder_id=gym)
broken = op("op-broken", "complete", "Complete an unknown reminder")
def conv(title, ops):
    cid = db.insert("conversations", {"title": title})["id"]
    u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Atur pengingat saya"})
    a = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Ini usulan perubahannya.", "parent_id": u["id"], "artifacts": [{"type": "action", "operations": ops}]})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], cid))
    return cid, a["id"]
out = {"view": conv("Aksi menunggu", [create, update, delete])[0]}
cid, mid = conv("Aksi selesai", [create, update, delete])
out["done"] = cid
for oid, decision, status in (("op-create", "approve", "applied"), ("op-update", "approve", "applied"), ("op-delete", "reject", "rejected")):
    assert claim_decision(mid, oid, decision)
    finish_decision(mid, oid, status, None)
out["flow"] = conv("Aksi alur", [create, update, broken, delete])[0]
out["reject"] = conv("Aksi tolak semua", [create, update])[0]
out["single"] = conv("Aksi satu hapus", [delete])[0]
out["yes"] = conv("Aksi satu hapus disetujui", [op("op-delete", "delete", "Remove \\u201cOld pass\\u201d", reminder_id=old_pass)])[0]
print(json.dumps(out))
`);
const reminders = () => runPy(`print(json.dumps(db.rows("SELECT title, category, due_at FROM personal_reminders ORDER BY title")))`);

const port = await freePort();
const env = { ...pyEnv, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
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

const KEYS = {
  Enter: { key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  Space: { key: " ", code: "Space", windowsVirtualKeyCode: 32, text: " " },
  Tab: { key: "Tab", code: "Tab", windowsVirtualKeyCode: 9 },
  ArrowRight: { key: "ArrowRight", code: "ArrowRight", windowsVirtualKeyCode: 39 },
};
async function press(name) {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", ...KEYS[name] });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", ...KEYS[name] });
  await sleep(250);
}
const mouse = (type, x, y, extra = {}) => page.send("Input.dispatchMouseEvent", { type, x, y, ...extra });
/** Klik nyata di tengah elemen hasil ekspresi `find`. */
async function click(find) {
  await waitFor(() => ev(`!!(${find}) && !(${find}).disabled`), 10000);
  const p = await ev(`(() => { const el = ${find}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })()`);
  if (!p) throw new Error(`elemen tidak ada: ${find}`);
  await mouse("mouseMoved", ...p);
  await mouse("mousePressed", ...p, { button: "left", clickCount: 1 });
  await mouse("mouseReleased", ...p, { button: "left", clickCount: 1 });
  await sleep(300);
}
const CARD = `document.querySelector('[data-chat-block="action"]')`;
const row = (id) => `${CARD}.querySelector('[data-action-row="${id}"]')`;
const button = (scope, label) => `[...(${scope}).querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(label)})`;
const foot = (label) => button(`${CARD}.lastElementChild`, label);
const text = (id) => ev(`${row(id)}.textContent`);
const focused = `(document.activeElement?.getAttribute("aria-label") || document.activeElement?.textContent?.trim().slice(0, 40) || document.activeElement?.tagName)`;
/** Fokus elemen lalu tekan Enter (aktivasi tombol lewat papan ketik). */
async function enterOn(find) {
  await waitFor(() => ev(`!!(${find}) && !(${find}).disabled`), 10000);
  await ev(`(${find}).focus()`);
  await press("Enter");
}
async function open(cid, selector = "[data-action-row]") {
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${cid}`)}`);
  await page.send("Page.reload");
  await sleep(500);
  const ok = await waitFor(() => ev(`document.readyState === "complete" && !!${CARD}?.querySelector(${JSON.stringify(selector)})`), 30000);
  if (!ok) throw new Error(`kartu aksi tidak tampil: ${cid}`);
  await sleep(500);
}

// Fungsi yang sama dipakai di mockup dan aplikasi; angka toleransi 0,5 px, warna harus persis.
const METRICS = `(el) => {
  const cs = (node) => getComputedStyle(node);
  const n = (v) => Math.round(parseFloat(v) * 10) / 10;
  const box = (node) => node.getBoundingClientRect();
  const head = el.querySelector(':scope > header'), title = head.querySelector('h3'), type = title.nextElementSibling;
  const mock = !!el.querySelector('.r');
  const rows = [...el.querySelectorAll(mock ? '.r' : 'li[data-action-row]')];
  const out = {
    cardBg: cs(el).backgroundColor, cardBorderW: n(cs(el).borderTopWidth), cardBorderColor: cs(el).borderTopColor, cardRadius: n(cs(el).borderTopLeftRadius),
    headPadT: n(cs(head).paddingTop), headPadL: n(cs(head).paddingLeft), headGap: n(cs(head).columnGap), headH: n(box(head).height),
    titleSize: n(cs(title).fontSize), titleWeight: cs(title).fontWeight, titleColor: cs(title).color, typeSize: n(cs(type).fontSize), typeColor: cs(type).color, typeText: type.textContent.trim(),
  };
  const line = (p, node) => Object.assign(out, { [p + "LineW"]: n(cs(node).borderTopWidth), [p + "LineColor"]: cs(node).borderTopColor });
  const btn = (p, b) => Object.assign(out, { [p + "H"]: n(box(b).height), [p + "PadL"]: n(cs(b).paddingLeft), [p + "Size"]: n(cs(b).fontSize), [p + "Weight"]: cs(b).fontWeight, [p + "Color"]: cs(b).color, [p + "Bg"]: cs(b).backgroundColor, [p + "BorderW"]: n(cs(b).borderTopWidth), [p + "BorderColor"]: cs(b).borderTopColor, [p + "Radius"]: n(cs(b).borderTopLeftRadius), [p + "Opacity"]: cs(b).opacity });
  const editing = !!el.querySelector('input');
  rows.forEach((r, i) => {
    const badge = mock ? r.querySelector('.badge') : r.firstElementChild.firstElementChild;
    const summary = mock ? r.querySelector('.l b') : r.children[1].querySelector(':scope > p');
    const last = r.lastElementChild;
    const p = "row" + i;
    Object.assign(out, { [p + "PadT"]: n(cs(r).paddingTop), [p + "PadL"]: n(cs(r).paddingLeft), [p + "Gap"]: n(cs(r).columnGap), [p + "MinH"]: n(cs(r).minHeight) });
    if (i) line(p, r); // garis atas baris pertama = garis bawah kepala, diukur terpisah
    else Object.assign(out, { row0Top: n(box(r).top - box(head).bottom) });
    if (i === 0 || i === 2) Object.assign(out, { [p + "BadgeText"]: badge.textContent.trim(), [p + "BadgeBg"]: cs(badge).backgroundColor, [p + "BadgeColor"]: cs(badge).color, [p + "BadgeSize"]: n(cs(badge).fontSize), [p + "BadgeWeight"]: cs(badge).fontWeight, [p + "BadgePadL"]: n(cs(badge).paddingLeft), [p + "BadgeRadius"]: Math.min(n(cs(badge).borderTopLeftRadius), 999), [p + "BadgeH"]: n(box(badge).height), [p + "BadgeTop"]: n(box(badge).top - box(r).top), [p + "BadgeLeft"]: n(box(badge).left - box(el).left) });
    if (summary && i === 1) Object.assign(out, { sumSize: n(cs(summary).fontSize), sumWeight: cs(summary).fontWeight, sumColor: cs(summary).color, sumLine: n(cs(summary).lineHeight), sumTop: n(box(summary).top - box(r).top), sumGap: n(box(summary).left - box(badge).right), row1H: n(box(r).height) });
    if (i === 1 && last.matches('button')) { btn("edit", last); out.editRight = n(box(el).right - box(last).right); }
    if (el.dataset.state === "done" && i !== 1) Object.assign(out, { [p + "StatusText"]: last.textContent.trim(), [p + "StatusSize"]: n(cs(last).fontSize), [p + "StatusColor"]: cs(last).color, [p + "StatusRight"]: n(box(el).right - box(last).right), [p + "StatusTop"]: n(box(last).top - box(r).top) });
  });
  const f = el.lastElementChild;
  const footButtons = [...f.querySelectorAll('button')].filter((b) => /all$/.test(b.textContent.trim()));
  if (footButtons.length === 2) {
    const [reject, approve] = footButtons;
    line("foot", f); out.footPadT = n(cs(f).paddingTop); out.footPadL = n(cs(f).paddingLeft);
    out.footGap = n(box(approve).left - box(reject).right); out.footRight = n(box(el).right - box(approve).right);
    btn("reject", reject); btn("approve", approve);
  } else out.footButtons = footButtons.length;
  if (!editing && el.dataset.state === "pending") {
    const r = rows[0], b = r.querySelector(mock ? '.l b' : 'p'), small = r.querySelector(mock ? '.l small' : '[data-action-subtitle]');
    Object.assign(out, small ? { subSize: n(cs(small).fontSize), subWeight: cs(small).fontWeight, subColor: cs(small).color, subLine: n(cs(small).lineHeight), subTop: n(box(small).top - box(r).top), subLeft: n(box(small).left - box(b).left), row0H: n(box(r).height) } : { subMissing: true });
  }
  if (editing) {
    const r = rows[0], label = r.querySelector(mock ? '.lbl' : 'span[aria-hidden="true"].block'), input = r.querySelector('input'), seg = r.querySelector(mock ? '.seg' : '[role="radiogroup"]');
    const items = [...seg.querySelectorAll(mock ? 'button' : '[role="radio"]')];
    const on = items.find((b) => b.textContent.trim() === "Work"), off = items.find((b) => b.textContent.trim() === "Finance");
    const done = [...r.querySelectorAll('button')].find((b) => b.textContent.trim() === "Done editing");
    Object.assign(out, {
      lblSize: n(cs(label).fontSize), lblColor: cs(label).color, lblBottom: n(box(input).top - box(label).bottom),
      inpH: n(box(input).height), inpPadT: n(cs(input).paddingTop), inpPadL: n(cs(input).paddingLeft), inpSize: n(cs(input).fontSize), inpBg: cs(input).backgroundColor, inpColor: cs(input).color, inpBorderW: n(cs(input).borderTopWidth), inpBorderColor: cs(input).borderTopColor, inpRadius: n(cs(input).borderTopLeftRadius), inpLeft: n(box(input).left - box(el).left), inpRight: n(box(el).right - box(input).right),
      segBg: cs(seg).backgroundColor, segPad: n(cs(seg).paddingTop), segGap: n(cs(seg).columnGap), segRadius: n(cs(seg).borderTopLeftRadius), segItemH: n(box(on).height), segItemPadL: n(cs(on).paddingLeft), segItemSize: n(cs(on).fontSize), segItemRadius: n(cs(on).borderTopLeftRadius), segOnBg: cs(on).backgroundColor, segOnColor: cs(on).color, segOnWeight: cs(on).fontWeight, segOffColor: cs(off).color,
      doneRight: n(box(el).right - box(done).right), doneMidVsSeg: n(box(done).top + box(done).height / 2 - box(seg).top - box(seg).height / 2),
    });
    btn("done", done);
  }
  return out;
}`;
const measure = (state) => `(() => { const el = %el; el.dataset.state = "${state}"; return (${METRICS})(el); })()`;

const mockupBrowser = await openMockupBrowser();
const mockupFile = join(repoRoot, "docs", "design", "mockup-komponen-chat.html");

async function compare(state, theme, width) {
  const tag = `${theme}-${width}-${state}`;
  await mouse("mouseMoved", 2, 2);
  await ev(`(document.activeElement?.blur(), ${CARD}.scrollIntoView({ block: "center" }))`);
  await sleep(400);
  await shot(tag);
  const st = state === "pending" ? "" : `&st=${state}`;
  const mk = await mockupBrowser.measure({ file: mockupFile, hash: `v=action&mode=new${st}&w=${width}&theme=${theme}&bare=1`, width, expr: measure(state).replace("%el", `document.querySelector('#root section.ab')`), shot: join(outDir, `mockup-${tag}.png`) });
  const app = await ev(measure(state).replace("%el", CARD));
  report.mockup[tag] = { mockup: mk, app, diffs: diffMetrics(mk, app) };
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
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);

  for (const theme of ["light", "dark"]) {
    await ev(`(async () => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
    for (const width of [1280, 720]) {
      const tag = `${theme}-${width}`;
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });

      await open(ids.view);
      check(`${tag}: tema terpasang`, (await ev(`document.documentElement.dataset.theme`)) === theme);
      const s = await ev(`(() => { const el = ${CARD}; return { title: el.querySelector('h3').textContent, type: el.querySelector('h3').nextElementSibling.textContent, nested: el.querySelectorAll('[data-chat-block]').length, rows: el.querySelectorAll('[data-action-row]').length, buttons: [...el.querySelectorAll('button')].map((b) => b.textContent.trim()).join("|"), primary: el.querySelectorAll('[data-variant="primary"]').length, hscroll: document.documentElement.scrollWidth > window.innerWidth }; })()`);
      check(`${tag}: menunggu — kepala, 3 baris, Edit per baris, kaki`, s.title === "Proposed changes" && s.type === "3 actions" && s.nested === 0 && s.rows === 3 && s.buttons === "Edit|Edit|Edit|Reject all|Approve all" && s.primary === 1 && !s.hscroll, s);
      await compare("pending", theme, width);
      check(`${tag}: subjudul kategori · tenggat`, (await ev(`${row("op-create")}.querySelector('[data-action-subtitle]')?.textContent`)) === "Work · due Nov 19, 2027");

      await click(button(row("op-create"), "Edit"));
      const e = await ev(`(() => { const el = ${CARD}, r = ${row("op-create")}, b = r.getBoundingClientRect(); return { buttons: [...r.querySelectorAll('button:not([role=radio])')].map((x) => x.getAttribute("aria-label") || x.textContent.trim()), approveAll: ${foot("Approve all")}.disabled, segFit: [...r.querySelectorAll('[role="radio"]')].every((x) => x.scrollWidth <= x.clientWidth), inside: [...r.querySelectorAll('input, textarea, button')].every((x) => { const q = x.getBoundingClientRect(); return q.left >= b.left && q.right <= b.right + 0.5; }), hscroll: document.documentElement.scrollWidth > window.innerWidth }; })()`);
      check(`${tag}: menyunting — hanya Done editing, Approve all terkunci, isi di dalam kartu`, e.buttons.includes("Done editing") && !e.buttons.includes("Reject") && !e.buttons.includes("Approve") && e.approveAll && e.segFit && e.inside && !e.hscroll, e);
      await compare("edit", theme, width);
      await click(button(row("op-create"), "Done editing"));

      // 25b.23: Approve all multi-operasi yang memuat hapus meminta konfirmasi di kaki; Cancel tidak menerapkan apa pun.
      await open(ids.view);
      const untouched = JSON.stringify(reminders());
      await click(foot("Approve all"));
      const c = await ev(`(() => { const el = ${CARD}, f = el.lastElementChild, b = el.getBoundingClientRect(); return { text: f.textContent, buttons: [...f.querySelectorAll('button')].map((x) => x.textContent.trim()).join("|"), focus: ${focused}, inside: [...f.querySelectorAll('button')].every((x) => { const q = x.getBoundingClientRect(); return q.left >= b.left && q.right <= b.right + 0.5; }), hscroll: document.documentElement.scrollWidth > window.innerWidth }; })()`);
      check(`${tag}: Approve all memuat hapus — konfirmasi di kaki`, c.text.includes("Delete for sure?") && c.buttons === "Yes, delete|Cancel" && c.focus === "Cancel" && c.inside && !c.hscroll, c);
      await ev(`${CARD}.scrollIntoView({ block: "center" })`);
      await shot(`${tag}-confirm-all`);
      await click(foot("Cancel"));
      await sleep(500);
      check(`${tag}: Cancel mengembalikan kaki, tidak ada yang diterapkan`, (await ev(`!!${foot("Approve all")} && !!${foot("Reject all")} && ${CARD}.querySelectorAll('[data-action-row] button').length === 3`)) && JSON.stringify(reminders()) === untouched);

      await open(ids.single);
      await click(foot("Approve all"));
      check(`${tag}: konfirmasi hapus tampil`, (await text("op-delete")).includes("Delete for sure?"));
      await ev(`${CARD}.scrollIntoView({ block: "center" })`);
      await shot(`${tag}-confirm-delete`);
      await click(button(row("op-delete"), "Cancel"));

      await open(ids.done);
      await waitFor(async () => (await text("op-delete")).includes("Cancelled"), 10000);
      const d = [await text("op-create"), await text("op-update"), await text("op-delete")];
      check(`${tag}: selesai — status per baris, tanpa tombol dan kaki`, d[0].endsWith("✓ Created") && d[1].endsWith("✓ Updated") && d[2].endsWith("Cancelled") && (await ev(`${CARD}.querySelectorAll('button').length`)) === 0, d);
      await compare("done", theme, width);
    }
  }

  // 25b.15: dari 768 px segmen kategori dan tombol sebaris; segmen yang tidak muat digulir dan tiap pilihan terlihat saat difokuskan.
  for (const width of [1280, 768]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
    await open(ids.view);
    await click(button(row("op-create"), "Edit"));
    const fit = await ev(`(() => { const r = ${row("op-create")}, g = r.querySelector('[role="radiogroup"]'), done = [...r.querySelectorAll('button')].find((x) => x.textContent.trim() === "Done editing"); const mid = (x) => { const q = x.getBoundingClientRect(); return q.top + q.height / 2; }; const reach = [...g.querySelectorAll('[role="radio"]')].map((x) => { x.focus(); const q = x.getBoundingClientRect(), s = g.getBoundingClientRect(); return q.left >= s.left - 0.5 && q.right <= s.right + 0.5; }); return { sameLine: Math.abs(mid(done) - mid(g)) <= 1, reach, inside: done.getBoundingClientRect().right <= r.getBoundingClientRect().right + 0.5, vScroll: g.scrollHeight - g.clientHeight, scrollX: g.scrollWidth - g.clientWidth }; })()`);
    check(`${width}: sunting sebaris, semua kategori terjangkau`, fit.sameLine && fit.inside && fit.reach.every(Boolean) && fit.vScroll <= 0 && (width < 1280 || fit.scrollX <= 0), fit);
    await ev(`${CARD}.scrollIntoView({ block: "center" })`);
    await shot(`light-${width}-edit-baris`);
    await click(button(row("op-create"), "Done editing"));
  }

  // Alur nyata ke backend: papan ketik dan klik. Satu percakapan per tema karena keputusan tersimpan permanen.
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(`(async () => { localStorage.setItem("works.theme", "light"); await window.works?.desktop?.setTheme?.("light"); })()`);
  await open(ids.flow);

  // Galat kirim: hanya endpoint keputusan yang digagalkan.
  await ev(`(() => { window.__realFetch = window.fetch.bind(window); window.fetch = (url, init) => String(url).includes("action-response") ? Promise.resolve(new Response("{}", { status: 500, headers: { "Content-Type": "application/json" } })) : window.__realFetch(url, init); })()`);
  await click(foot("Reject all"));
  check("galat kirim tampil di kaki, tombol tetap ada", await waitFor(() => ev(`${CARD}.querySelector('[role="alert"]')?.textContent === "Failed to send decision, try again." && !!${foot("Reject all")}`), 10000));
  await ev(`${CARD}.scrollIntoView({ block: "center" })`);
  await shot("light-1280-send-error");
  await ev(`window.fetch = window.__realFetch`);

  // Sunting seluruhnya lewat papan ketik.
  await enterOn(button(row("op-create"), "Edit"));
  await ev(`(() => { const i = ${row("op-create")}.querySelector('input[aria-label="Title"]'); i.focus(); i.select(); })()`);
  await page.send("Input.insertText", { text: "Buy oat milk" });
  await press("Tab");
  check("keyboard: Tab ke Detail", (await ev(focused)) === "Detail (optional)", await ev(focused));
  await page.send("Input.insertText", { text: "Two liters" });
  await press("Tab");
  check("keyboard: Tab ke Due date", (await ev(focused)) === "Due date", await ev(focused));
  await page.send("Input.insertText", { text: "2026-12-05 14:30" });
  await press("Tab");
  await press("Tab");
  check("keyboard: Tab ke kategori terpilih", (await ev(focused)) === "Work", await ev(focused));
  await press("ArrowRight");
  await press("Space");
  const checked = `${row("op-create")}.querySelector('[role="radio"][aria-checked="true"]').textContent`;
  check("keyboard: panah memilih kategori Finance", (await ev(checked)) === "Finance", await ev(checked));
  await shot("light-1280-edit-filled");
  await enterOn(button(row("op-create"), "Done editing"));
  check("keyboard: Done editing menutup form", await ev(`!${CARD}.querySelector('input')`));

  // Approve all: satu operasi gagal di backend (complete tanpa reminder_id), sisanya diterapkan.
  await enterOn(foot("Approve all"));
  check("keyboard: Approve all memuat hapus meminta konfirmasi, fokus di Cancel", (await ev(focused)) === "Cancel" && !reminders().some((r) => r.title === "Buy oat milk"), await ev(focused));
  await enterOn(foot("Yes, delete"));
  check("gagal: detail backend tampil di baris", await waitFor(async () => (await text("op-broken")).includes("reminder_id is missing."), 15000), await text("op-broken"));
  check("keyboard: Approve all menerapkan sisanya", await waitFor(async () => (await text("op-create")).includes("✓ Created") && (await text("op-update")).includes("✓ Updated") && (await text("op-delete")).includes("✓ Applied"), 15000));
  check("kaki hilang setelah semua diputuskan", await ev(`!${foot("Approve all")}`));
  await ev(`${CARD}.scrollIntoView({ block: "center" })`);
  await shot("light-1280-flow-done");
  const after = reminders();
  const made = after.find((r) => r.title === "Buy oat milk");
  check("backend: override sunting tersimpan", made?.category === "keuangan" && Boolean(made?.due_at), made);
  check("backend: update diterapkan, hapus menghilangkan pengingat", after.some((r) => r.title === "Dentist at 10:00") && !after.some((r) => r.title === "Old gym plan"), after.map((r) => r.title));
  await open(ids.flow);
  check("status tetap setelah muat ulang", await waitFor(async () => (await text("op-create")).includes("✓ Created") && (await text("op-broken")).includes("reminder_id is missing."), 10000));

  // Hapus tunggal: konfirmasi lalu Yes, delete lewat papan ketik.
  await open(ids.yes);
  await enterOn(foot("Approve all"));
  check("keyboard: Approve all hapus meminta konfirmasi", (await text("op-delete")).includes("Delete for sure?"));
  await enterOn(button(row("op-delete"), "Yes, delete"));
  check("keyboard: Yes, delete menerapkan", await waitFor(async () => (await text("op-delete")).includes("✓ Applied"), 15000), await text("op-delete"));
  check("backend: Yes, delete menghilangkan pengingat", !reminders().some((r) => r.title === "Old pass"));

  await open(ids.single);
  await click(foot("Approve all"));
  check("satu hapus: Approve all meminta konfirmasi dulu", (await text("op-delete")).includes("Delete for sure?"));
  await click(foot("Reject all"));
  check("satu hapus: Reject all lewat klik", await waitFor(async () => (await text("op-delete")).includes("Cancelled"), 15000));

  const before = reminders().length;
  await open(ids.reject);
  await click(foot("Reject all"));
  check("Reject all lewat klik membatalkan semua", await waitFor(async () => (await text("op-create")).includes("Cancelled") && (await text("op-update")).includes("Cancelled"), 15000));
  check("backend: tidak ada perubahan setelah Reject all", reminders().length === before);
  check("tidak ada error konsol", consoleErrors.length === 0, consoleErrors);
} finally {
  writeFileSync(join(outDir, "hasil-25b-8.json"), JSON.stringify({ ...report, failures, consoleErrors }, null, 2));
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
for (const [scene, r] of Object.entries(report.mockup)) for (const d of r.diffs) diffs.set(`${scene.split("-")[2]}.${d.key}`, `mockup ${d.mockup} | app ${d.app}`);
console.log(`\nSelisih mockup (${diffs.size}):`);
for (const [key, value] of diffs) console.log(`  ${key}: ${value}`);

if (failures.length) {
  console.error("\nGAGAL:", failures.join("\n"));
  process.exit(1);
}
console.log(`\nSEMUA LULUS (${Object.keys(report.checks).length} cek). Bukti: ${outDir}`);
process.exit(0);
