/**
 * Uji Electron nyata Fase 34.10b: viewer notebook/CSV/media + "Add to chat".
 * Seed berkas ke WORKS_DATA_DIR terisolasi, buka pratinjau dari kartu berkas, cek keamanan
 * (HTML/JS notebook tidak dieksekusi), batas CSV, media blob:, dan chip di composer.
 * Screenshot terang/gelap ke docs/design/screenshots/fase-34-10b-viewers-add-to-chat/.
 *   node apps/desktop/test/fase-34-10b-viewers-add-to-chat-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = resolve(process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-10b-viewers-add-to-chat"));
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = join(repoRoot, ".tmp-works-data", `electron-34-10b-${Date.now()}`);
mkdirSync(dataDir, { recursive: true });

const seedCode = `
import base64, json, os, struct, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
cid = db.insert("conversations", {"title": "Viewers"})["id"]
fdir = db.files_dir() / "ai-generated" / cid
fdir.mkdir(parents=True, exist_ok=True)
png = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg=="
nb = {"nbformat": 4, "nbformat_minor": 5, "metadata": {"kernelspec": {"language": "python"}}, "cells": [
  {"cell_type": "markdown", "metadata": {}, "source": ["# Analysis\\n", "Some **notes** <script>window.__pwned=1</script>"]},
  {"cell_type": "code", "metadata": {}, "execution_count": 1, "source": ["print('hi')\\n", "1/0"], "outputs": [
    {"output_type": "stream", "name": "stdout", "text": ["hi\\n"]},
    {"output_type": "display_data", "metadata": {}, "data": {"text/html": ["<img src=x onerror=\\"window.__pwned=2\\"><script>window.__pwned=3</script>"], "text/plain": ["<html output>"]}},
    {"output_type": "display_data", "metadata": {}, "data": {"image/svg+xml": ["<svg onload=\\"window.__pwned=4\\"></svg>"]}},
    {"output_type": "display_data", "metadata": {}, "data": {"application/javascript": ["window.__pwned=5"]}},
    {"output_type": "display_data", "metadata": {}, "data": {"image/png": png}},
    {"output_type": "error", "ename": "ZeroDivisionError", "evalue": "division by zero", "traceback": ["Traceback (most recent call last)", "ZeroDivisionError: division by zero"]},
  ]},
]}
(fdir / "analysis.ipynb").write_text(json.dumps(nb), encoding="utf-8")
rows = ['"Name","Note","' + '","'.join(f"c{i}" for i in range(60)) + '"']
rows.append('"Smith, J","said ""hi""\\nline2",' + ",".join(["=1+1"] * 60))
for i in range(260): rows.append(f"r{i},v{i}," + ",".join(str(i * j) for j in range(60)))
(fdir / "data.csv").write_text("\\n".join(rows), encoding="utf-8")
(fdir / "app.py").write_text("\\n".join(f"line_{i} = {i}" for i in range(1, 12)), encoding="utf-8")
wav = b"RIFF" + struct.pack("<I", 36 + 800) + b"WAVEfmt " + struct.pack("<IHHIIHH", 16, 1, 1, 8000, 8000, 1, 8) + b"data" + struct.pack("<I", 800) + b"\\x80" * 800
(fdir / "tone.wav").write_bytes(wav)
def art(name, mime, size): return {"type": "file", "name": name, "storage_path": f"ai-generated/{cid}/{name}", "mime_type": mime, "size": size}
arts = [art("analysis.ipynb", "application/x-ipynb+json", len(json.dumps(nb))), art("data.csv", "text/csv", 100), art("app.py", "text/x-python", 100), art("tone.wav", "audio/wav", len(wav))]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Show files"})
a = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Here are the files.", "parent_id": u["id"], "artifacts": arts})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], cid))
print(cid)
`;

const convId = execFileSync(python, ["-c", seedCode], {
  env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
  encoding: "utf8",
}).trim().split(/\r?\n/).pop();

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const ev = (expr) => page.evaluate(expr);
const failures = [];
const report = { checks: {} };
const check = (name, ok, detail) => {
  report.checks[name] = { ok: Boolean(ok), detail };
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail !== undefined ? ` — ${JSON.stringify(detail)}` : ""}`);
  if (!ok) failures.push(`${name}: ${JSON.stringify(detail ?? ok)}`);
};
const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
async function waitFor(fn, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try { const v = await fn(); if (v) return v; } catch { /* ulangi */ }
    await sleep(150);
  }
  return null;
}
const mouse = (type, x, y, button = "left", buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button, buttons, clickCount: 1 });
async function clickCenter(sel, button = "left") {
  const pt = await ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "center" }); const r = el.getBoundingClientRect(); if (!r.width || !r.height) return null; return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!pt) return false;
  const b = button === "right" ? 2 : 1;
  await mouse("mouseMoved", pt.x, pt.y, "none", 0);
  await mouse("mousePressed", pt.x, pt.y, button, b);
  await mouse("mouseReleased", pt.x, pt.y, button, 0);
  return true;
}
const hScroll = () => ev(`document.documentElement.scrollWidth > window.innerWidth`);
const dlg = (expr) => ev(`(() => { const d = document.querySelector('[data-file-preview-dialog]'); return d ? (${expr}) : null; })()`);
const chips = () => ev(`document.querySelectorAll('[data-attachment-kind]').length`);
const openFile = async (name) => {
  const ok = await clickCenter(`[...document.querySelectorAll('[data-file-result]')].find((el) => el.textContent?.includes(${JSON.stringify(name)}))?.querySelector('button:last-of-type')`);
  await waitFor(() => ev(`!!document.querySelector('[data-file-preview-dialog]')`), 8000);
  return ok;
};
const closeDlg = async () => {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  return waitFor(() => ev(`!document.querySelector('[data-file-preview-dialog]')`), 5000);
};
const clearChips = async () => {
  for (let i = 0; i < 6 && (await chips()) > 0; i += 1) {
    await clickCenter(`document.querySelector('[data-attachment-kind] button[aria-label*="emove"]')`);
    await sleep(150);
  }
};

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 60000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60000);
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelectorAll('[data-file-result]').length >= 4`), 30000);

  const viewports = [{ l: "1280", w: 1280, h: 800 }, { l: "720", w: 720, h: 800 }, { l: "720x600", w: 720, h: 600 }];
  const bgs = {};
  for (const theme of ["light", "dark"]) {
    await ev(`(async () => { localStorage.setItem("works.theme", ${JSON.stringify(theme)}); document.documentElement.dataset.theme = ${JSON.stringify(theme)}; await window.works?.desktop?.setTheme?.(${JSON.stringify(theme)}); })()`);
    await sleep(300);
    bgs[theme] = await ev(`getComputedStyle(document.body).backgroundColor`);
    check(`${theme}: data-theme aktif`, (await ev(`document.documentElement.dataset.theme`)) === theme);

    for (const vp of viewports) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: vp.w, height: vp.h, deviceScaleFactor: 1, mobile: false });
      await sleep(250);
      const t = `${theme}/${vp.l}`;

      // Notebook: HTML/JS/SVG tidak dieksekusi, "not shown for safety", gambar PNG tampil
      check(`${t}: buka notebook`, await openFile("analysis.ipynb"));
      await waitFor(() => dlg(`!!d.querySelector('[data-notebook-preview]')`), 8000);
      const nb = await dlg(`({ hidden: d.querySelectorAll('[data-notebook-hidden]').length, imgs: [...d.querySelectorAll('img')].map((i) => i.src.slice(0, 22)), scripts: d.querySelectorAll('script, svg[onload], img[onerror]').length, text: d.textContent })`);
      check(`${t}: notebook output HTML/JS/SVG disembunyikan`, nb && nb.hidden >= 3 && nb.text.includes("not shown for safety") && nb.scripts === 0, nb && { hidden: nb.hidden, scripts: nb.scripts });
      check(`${t}: notebook gambar PNG data: tampil, error & stream tampil`, nb && nb.imgs.some((s) => s.startsWith("data:image/png")) && nb.text.includes("ZeroDivisionError") && nb.text.includes("hi"));
      check(`${t}: window.__pwned tidak terset`, (await ev(`typeof window.__pwned`)) === "undefined");
      check(`${t}: notebook tanpa scroll horizontal`, !(await hScroll()));
      if (vp.l === "1280") await shot(`${theme}-notebook`);
      check(`${t}: tutup notebook`, Boolean(await closeDlg()));

      // CSV: kutip RFC 4180, dipotong 200x50 dengan catatan, sel formula teks polos
      check(`${t}: buka CSV`, await openFile("data.csv"));
      await waitFor(() => dlg(`!!d.querySelector('[data-table-preview]')`), 8000);
      const csv = await dlg(`({ rows: d.querySelectorAll('tbody tr').length, cols: d.querySelectorAll('thead th').length, text: d.textContent })`);
      check(`${t}: CSV dipotong dan ada catatan`, csv && csv.rows <= 200 && csv.cols <= 51 && /Showing|showing/.test(csv.text), csv && { rows: csv.rows, cols: csv.cols });
      check(`${t}: CSV kutip & koma dalam sel utuh, formula tetap teks`, csv && csv.text.includes("Smith, J") && csv.text.includes("=1+1"));
      check(`${t}: CSV tanpa scroll horizontal halaman`, !(await hScroll()));
      if (vp.l === "1280") await shot(`${theme}-csv`);
      check(`${t}: tutup CSV`, Boolean(await closeDlg()));

      if (vp.l !== "1280") continue;

      // Media: blob: lokal + Add to chat dari header pratinjau => chip, tidak terkirim
      await clearChips();
      const msgsBefore = await ev(`document.querySelectorAll('[data-message-role]').length`);
      check(`${t}: buka audio`, await openFile("tone.wav"));
      await waitFor(() => dlg(`!!d.querySelector('audio')`), 8000);
      const src = await dlg(`d.querySelector('audio')?.src ?? ''`);
      check(`${t}: audio dari blob: lokal`, typeof src === "string" && src.startsWith("blob:"), src);
      await shot(`${theme}-media-add-to-chat`);
      check(`${t}: klik Add to chat (header pratinjau)`, await clickCenter(`[...document.querySelectorAll('[data-file-preview-dialog] button')].find((b) => b.textContent?.includes('Add to chat'))`));
      check(`${t}: chip muncul di composer`, Boolean(await waitFor(async () => (await chips()) >= 1, 5000)));
      await closeDlg();
      check(`${t}: tidak ada pesan terkirim`, (await ev(`document.querySelectorAll('[data-message-role]').length`)) === msgsBefore);

      // Seleksi kode -> klik kanan -> Add to chat
      await clearChips();
      check(`${t}: buka app.py`, await openFile("app.py"));
      await waitFor(() => dlg(`d.querySelectorAll('[data-line]').length >= 5`), 8000);
      await ev(`(() => { const ls = document.querySelectorAll('[data-file-preview-dialog] [data-line]'); const r = document.createRange(); r.setStart(ls[1], 0); r.setEnd(ls[3], ls[3].childNodes.length); const s = getSelection(); s.removeAllRanges(); s.addRange(r); })()`);
      await clickCenter(`document.querySelectorAll('[data-file-preview-dialog] [data-line]')[2]`, "right");
      const menu = await waitFor(() => ev(`[...document.querySelectorAll('[role="menuitem"]')].some((m) => m.textContent?.includes('Add to chat'))`), 4000);
      check(`${t}: menu klik kanan menampilkan Add to chat`, Boolean(menu));
      if (theme === "light" || theme === "dark") await shot(`${theme}-code-selection-menu`);
      await clickCenter(`[...document.querySelectorAll('[role="menuitem"]')].find((m) => m.textContent?.includes('Add to chat'))`);
      check(`${t}: seleksi kode menjadi chip`, Boolean(await waitFor(async () => (await chips()) >= 1, 5000)));
      await closeDlg();
      await clearChips();
    }
  }
  check("latar light berbeda dari dark", bgs.light && bgs.dark && bgs.light !== bgs.dark, bgs);
} finally {
  writeFileSync(join(outDir, "hasil-34-10b.json"), JSON.stringify({ ...report, failures }, null, 2));
  try { electron.kill(); } catch { /* abaikan */ }
  await sleep(500);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* abaikan */ }
}
if (failures.length) {
  console.error("\nGAGAL:\n" + failures.join("\n"));
  process.exit(1);
}
console.log(`\nSEMUA LULUS (${Object.keys(report.checks).length} cek). Bukti: ${outDir}`);
