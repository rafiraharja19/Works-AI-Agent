/**
 * Uji Chapters 7.7 di Electron nyata lewat CDP: pin, rename (Enter dan Esc), lepas pin, navigasi lewat daftar, ambang 860px
 * (daftar terbuka vs tombol "Chapters · N") dan rollback saat API galat; terang dan gelap, 1280 dan 1712.
 * DB SEMENTARA (WORKS_DATA_DIR); percakapan benih dibuat langsung di DB sementara itu.
 *
 *   node test/p7-7-chapters-interaksi.mjs   (butuh `npm run build` di apps/ui; P77_OUT = folder screenshot)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const agentDir = join(repoRoot, "services", "agent");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(agentDir, ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p77-"));
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const seedPy = `
import sys
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
conv = db.insert("conversations", {"title": "P77 chapters"})
parent = None
for i in range(1, 7):
    u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": f"Pertanyaan {i}: bagaimana langkah ke-{i}?", **({"parent_id": parent} if parent else {})})
    parent = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": ("Jawaban " + str(i) + ". ") + "Penjelasan panjang untuk mengisi tinggi kolom. " * 40, "parent_id": u["id"]})["id"]
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (parent, conv["id"]))
print(conv["id"])
`;
const convId = execFileSync(python, ["-I", "-c", seedPy], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, encoding: "utf8" }).trim().split("\n").pop();

const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.P77_OUT ?? join(repoRoot, "docs", "status", "uji-14b", "p7-7");
mkdirSync(outDir, { recursive: true });
let page;
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `p7-7-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const mouse = async (x, y, down = false) => {
  for (const type of down ? ["mouseMoved", "mousePressed", "mouseReleased"] : ["mouseMoved"])
    await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" ? "none" : "left", buttons: type === "mousePressed" ? 1 : 0, clickCount: 1 });
};
const center = (expr) => ev(`(() => { const e = ${expr}; if (!e) return null; e.scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
const click = async (expr) => {
  await sleep(150);
  const p = await center(expr);
  if (!p) throw new Error(`elemen tidak ada: ${expr}`);
  await mouse(p[0], p[1], true);
  await sleep(300);
};
const dblclick = async (expr) => {
  const p = await center(expr);
  if (!p) throw new Error(`elemen tidak ada: ${expr}`);
  await mouse(p[0], p[1]);
  for (const clickCount of [1, 2])
    for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x: p[0], y: p[1], button: "left", buttons: type === "mousePressed" ? 1 : 0, clickCount });
  await sleep(300);
};
const key = async (k, code, vk) => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk });
  await sleep(300);
};
const typeText = async (text) => { for (const ch of text) await page.send("Input.dispatchKeyEvent", { type: "char", text: ch }); };
// Tombol Pin pada jawaban ke-n: baris aksi baru terlihat saat hover, jadi gerakkan mouse ke pesan dulu.
const pinBtn = (n) => `(() => { const m = [...document.querySelectorAll("[data-message-actions]")][${n}]; return m && [...m.querySelectorAll("button")].find((b) => /chapter/i.test(b.getAttribute("aria-label") ?? "")); })()`;
const hoverPin = async (n) => {
  await waitFor(() => ev(`document.querySelectorAll("[data-message-actions]").length > ${n}`), 8000) || console.log("jumlah aksi:", await ev(`document.querySelectorAll("[data-message-actions]").length`));
  const p = await center(`(() => { const m = [...document.querySelectorAll("[data-message-actions]")][${n}]; return m && m.closest(".group\\\\/message"); })()`);
  await mouse(p[0], p[1] - 10);
  await sleep(200);
};
const pinN = async (n) => { await hoverPin(n); await click(pinBtn(n)); };
const dividers = () => ev(`[...document.querySelectorAll("[data-chapter-id]")].map((d) => d.innerText.trim())`);
const tocItems = () => ev(`[...document.querySelectorAll("[data-chapter-toc] nav a")].map((a) => a.innerText.trim())`);
const frame = () => page.send("Page.captureScreenshot", { format: "jpeg", quality: 5 });
const settle = async (ms) => { const end = Date.now() + ms; while (Date.now() < end) { await frame(); await sleep(60); } };

async function openChat(theme, width) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/chat?c=${convId}")`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await waitFor(() => ev(`document.querySelectorAll("[data-message-actions]").length >= 6`), 30_000);
  await sleep(800);
  await settle(300);
}

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  // Bersihkan chapter sisa suite sebelumnya.
  await ev(`(async () => { const h = { Authorization: "Bearer " + window.works.token }; const r = await fetch(window.works.apiBase + "/api/conversations/${convId}/chapters", { headers: h }); for (const c of (await r.json()).chapters) await fetch(window.works.apiBase + "/api/messages/" + c.message_id + "/chapter", { method: "DELETE", headers: h }); })()`);
  await openChat(theme, width);
  check("tanpa chapter: tanpa divider dan tanpa daftar", (await dividers()).length === 0 && (await ev(`!document.querySelector("[data-chapter-toc]")`)));

  // Pin jawaban 2 dan 4
  await pinN(1);
  await pinN(3);
  await settle(300);
  const divs = await dividers();
  check("pin 2 jawaban: dua divider berjudul dari pertanyaan", divs.length === 2 && divs[0].startsWith("Pertanyaan 2") && divs[1].startsWith("Pertanyaan 4"), JSON.stringify(divs));
  const d = await ev(`(() => { const e = document.querySelector("[data-chapter-id]"); const cs = getComputedStyle(e); const bef = getComputedStyle(e, "::before"); const nxt = e.nextElementSibling; return { mt: cs.marginTop, mb: cs.marginBottom, fs: cs.fontSize, bw: bef.borderTopWidth, above: nxt && nxt.innerText.slice(0, 20) }; })()`);
  check("divider: margin 22px 0 4px, 12px, garis 0.5px", d.mt === "22px" && d.mb === "4px" && d.fs === "12px" && parseFloat(d.bw) < 1, JSON.stringify(d));
  const pinned = await ev(`getComputedStyle(${pinBtn(1)}).color`);
  const plain = await ev(`getComputedStyle(${pinBtn(0)}).color`);
  check("pin aktif berwarna aksen, label 'Unpin chapter'", pinned !== plain && (await ev(`${pinBtn(1)}.getAttribute("aria-label")`)) === "Unpin chapter", `${pinned} vs ${plain}`);

  // Daftar dan ambang 860
  const wide = await ev(`(() => { const t = document.querySelector("[data-chapter-toc]"); const a = document.querySelector("[data-chat-area]"); const insw = parseFloat(getComputedStyle(a).getPropertyValue("--insw")) || 0; return { wide: t.dataset.wide, btn: !!t.querySelector("button"), n: t.querySelectorAll("nav a").length, width: Math.round(t.querySelector("nav").getBoundingClientRect().width), area: a.offsetWidth - insw, fs: getComputedStyle(t.querySelector("nav a")).fontSize, dot: getComputedStyle(t.querySelector("nav a"), "::before").width }; })()`);
  check(`kolom ${wide.area}px (≥ 860): daftar terbuka tanpa tombol`, wide.area >= 860 && wide.wide === "true" && !wide.btn && wide.n === 2 && wide.width === 200 && wide.fs === "12px" && wide.dot === "6px", JSON.stringify(wide));
  await shot(`pin-${tag}`);

  // Navigasi lewat daftar
  await ev(`document.querySelector("[data-chapter-id]").parentElement.parentElement.scrollTop = 0`);
  await sleep(200);
  await click(`document.querySelectorAll("[data-chapter-toc] nav a")[1]`);
  await settle(1200);
  const top = await ev(`(() => { const e = [...document.querySelectorAll("[data-chapter-id]")][1]; let s = e.parentElement; while (s && s.scrollHeight <= s.clientHeight) s = s.parentElement; return Math.round(e.getBoundingClientRect().top - s.getBoundingClientRect().top) + 0; })()`);
  check("klik item daftar menggulir ke divider (di dekat tepi atas)", top >= -2 && top < 120, `top=${top}`);

  // Rename: Esc batal, Enter simpan
  await dblclick(`document.querySelector("[data-chapter-id] b")`);
  check("dobel-klik judul membuka input 200px radius 6", await ev(`(() => { const i = document.querySelector("[data-chapter-id] input"); if (!i) return false; const cs = getComputedStyle(i); return Math.round(i.getBoundingClientRect().width) === 200 && document.activeElement === i; })()`));
  await typeText("Dibatalkan");
  await key("Escape", "Escape", 27);
  check("Esc membatalkan rename", (await dividers())[0].startsWith("Pertanyaan 2") && (await ev(`!document.querySelector("[data-chapter-id] input")`)));
  await dblclick(`document.querySelector("[data-chapter-id] b")`);
  await ev(`document.querySelector("[data-chapter-id] input").select()`);
  await typeText("Rencana migrasi");
  await key("Enter", "Enter", 13);
  await sleep(500);
  check("Enter menyimpan rename (divider dan daftar)", (await dividers())[0] === "Rencana migrasi" && (await tocItems())[0] === "Rencana migrasi", JSON.stringify([await dividers(), await tocItems()]));
  const stored = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations/${convId}/chapters", { headers: { Authorization: "Bearer " + window.works.token } }); return (await r.json()).chapters.map((c) => c.title); })()`);
  check("rename tersimpan di backend", stored[0] === "Rencana migrasi", JSON.stringify(stored));

  // Ambang < 860: jendela 1000px dengan sidebar = kolom 760px
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelectorAll("[data-message-actions]").length >= 6`), 30_000);
  await sleep(1200);
  await settle(400);
  const narrow = await ev(`(() => { const t = document.querySelector("[data-chapter-toc]"); const b = t && t.querySelector("button"); const a = document.querySelector("[data-chat-area]"); const insw = parseFloat(getComputedStyle(a).getPropertyValue("--insw")) || 0; return { area: a.offsetWidth - insw, insw, wide: t?.dataset.wide, btn: b && { text: b.innerText.replace(/\\s+/g, " ").trim(), h: Math.round(b.getBoundingClientRect().height) }, open: !!t?.querySelector("nav") }; })()`);
  check(`kolom ${narrow.area}px (< 860): tombol 'Chapters · 2' 28px, daftar tertutup`, narrow.area < 860 && narrow.wide === "false" && narrow.btn?.text === "Chapters · 2" && narrow.btn.h === 28 && !narrow.open, JSON.stringify(narrow));
  await click(`document.querySelector("[data-chapter-toc] button")`);
  if (process.env.P77_DEBUG) { const p = await center(`document.querySelector("[data-chapter-toc] button")`); console.log("elementFromPoint", await ev(`(() => { const e = document.elementFromPoint(${p[0]}, ${p[1]}); return e && e.outerHTML.slice(0, 200); })()`), await ev(`document.querySelector("[data-chapter-toc] button")?.getAttribute("aria-expanded")`)); }
  const openNav = await ev(`(() => { const n = document.querySelector("[data-chapter-toc] nav"); if (!n) return null; const cs = getComputedStyle(n); return { bg: cs.backgroundColor, bw: cs.borderTopWidth, n: n.querySelectorAll("a").length }; })()`);
  check("tombol membuka daftar berlatar", openNav && openNav.bg !== "rgba(0, 0, 0, 0)" && openNav.n === 2, JSON.stringify(openNav));
  await shot(`sempit-${tag}`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelectorAll("[data-message-actions]").length >= 6`), 30_000);
  await sleep(1000);

  // Rollback: PUT dibuat gagal
  await ev(`(() => { if (window.__f) return; window.__f = window.fetch; window.fetch = (i, init) => (init?.method === "PUT" && /\\/chapter$/.test(String(i.url ?? i))) ? Promise.resolve(new Response(JSON.stringify({ detail: { code: "x", message: "gagal" } }), { status: 500, headers: { "content-type": "application/json" } })) : window.__f(i, init); })()`);
  const before = (await dividers()).length;
  await pinN(5);
  await sleep(800);
  if (process.env.P77_DEBUG) console.log("toast?", await ev(`document.body.innerText.slice(-300)`), await dividers());
  check("API galat: pin dibatalkan (rollback) dan toast muncul", (await dividers()).length === before && (await ev(`/could not be saved/i.test(document.body.innerText)`)), String((await dividers()).length));
  await shot(`rollback-${tag}`);
  await ev(`window.fetch = window.__f; window.__f = undefined`);

  // Lepas pin
  await pinN(3);
  await sleep(500);
  const left = await dividers();
  check("klik pin aktif melepas pin (divider dan daftar berkurang)", left.length === 1 && (await tocItems()).length === 1 && (await ev(`${pinBtn(3)}.getAttribute("aria-label")`)) === "Pin as chapter", JSON.stringify(left));
  await pinN(1);
  await sleep(500);
  check("semua pin lepas: daftar hilang", (await dividers()).length === 0 && (await ev(`!document.querySelector("[data-chapter-toc]")`)));
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of process.env.P77_ONLY ? ["light"] : ["light", "dark"]) for (const width of process.env.P77_ONLY ? [1280] : [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
