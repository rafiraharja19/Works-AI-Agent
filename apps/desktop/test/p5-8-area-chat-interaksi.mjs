/**
 * Uji interaksi 4.6 (kartu rail) di Electron nyata lewat CDP, terang dan gelap: ikon depan, chevron paling akhir dan berputar,
 * body animasi buka/tutup, hover header. Data seed SEMENTARA (WORKS_DATA_DIR).
 *
 *   node test/p5-8-token-interaksi.mjs   (butuh `npm run build` di apps/ui; P58_OUT = folder screenshot)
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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p58-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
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
const outDir = process.env.P58_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p5-8-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
// Side chat tidak punya tombol toolbar: dibuka lewat Ctrl+; dan ditutup lewat tombol X panel.
async function openSide() {
  if (await ev(`!!document.querySelector("[data-side-chat-wrapper]")`)) return;
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers: 2, key: ";", code: "Semicolon", windowsVirtualKeyCode: 186 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: ";", code: "Semicolon", windowsVirtualKeyCode: 186 });
  await waitFor(() => ev(`!!document.querySelector("[data-side-chat-wrapper]")`), 8000);
}
async function closeSide() {
  await click(`document.querySelector('[data-side-chat] [aria-label="Close Side Chat panel"]')`);
  await waitFor(() => ev(`!document.querySelector("[data-side-chat-wrapper]")`), 8000);
}
const frame = () => page.send("Page.captureScreenshot", { format: "jpeg", quality: 5 }); // memaksa frame (jendela tersembunyi tidak menggambar animasi)
const settle = async (ms) => { const end = Date.now() + ms; while (Date.now() < end) { await frame(); await sleep(60); } };
const geo = () =>
  ev(`(() => {
    const q = (s) => document.querySelector(s);
    const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { l: Math.round(r.left), r: Math.round(r.right), t: Math.round(r.top), w: Math.round(r.width) }; };
    const rail = q("[data-session-rail]"); const cs = rail && getComputedStyle(rail);
    return {
      vw: innerWidth, scrollW: document.documentElement.scrollWidth,
      rail: box(rail), railBg: cs?.backgroundColor, railBorder: cs?.borderLeftWidth, railOpacity: cs?.opacity,
      col: box(q("[data-chat-column]")), dock: box(q("[data-dock]")), scroll: box(q("[data-page-scroll]")),
      scrollPadR: q("[data-page-scroll]") && getComputedStyle(q("[data-page-scroll]")).paddingRight,
      insw: q("[data-chat-area]") && getComputedStyle(q("[data-chat-area]")).getPropertyValue("--insw").trim(),
      side: box(q("[data-side-chat-wrapper]")), crashed: /could not be shown|Something went wrong/i.test(document.body.innerText),
    };
  })()`);

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations[0]?.id; })()`);
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
  const closed = await geo();
  check("rail tertutup: --insw 0, tanpa rail", closed.insw === "0px" && !closed.rail, JSON.stringify([closed.insw, closed.rail]));
  await shot(`${tag}-1-tertutup`);
  // buka rail: sampel posisi kolom selama transisi
  await sleep(300);
  await click(`document.querySelector("[data-rail-toggle]")`);
  const samples = [];
  for (let i = 0; i < 8; i++) {
    samples.push((await ev(`Math.round(document.querySelector("[data-chat-column]").getBoundingClientRect().left)`)));
    await frame();
  }
  await settle(900);
  const open = await geo();
  const pushNow = Math.min(276, Math.max(0, 600 + 768 - (await ev(`document.querySelector("[data-page-scroll]").offsetWidth`)))); // 11.2p: di lebar longgar kolom memang tidak bergeser
  check("kolom bergeser mulus (nilai antara ada) bila perlu bergeser", pushNow < 8 || new Set(samples).size > 1, JSON.stringify(samples));
  // 11.2p: kolom terpusat di area penuh, bergeser hanya sejauh perlu (jarak 24 px ke rail).
  const colW = open.col.r - open.col.l;
  const wantPush = Math.min(276, Math.max(0, 600 + 768 - open.scroll.w)); // 768 = lebar token kolom bawaan
  check("--insw 282px; padding kanan scroll = 24 + geser seperlunya", open.insw === "282px" && Math.abs(parseFloat(open.scrollPadR) - (24 + wantPush)) <= 1, `${open.insw}/${open.scrollPadR}/${wantPush}`);
  check("kolom jarak ≥ 24px ke rail dan tidak bergeser bila muat", open.rail.l - open.col.r >= 23 && (wantPush > 0 || colW < 768 || Math.abs(open.col.l + colW / 2 - (open.scroll.l + open.scroll.w / 2)) <= 6), JSON.stringify([open.col, open.rail, open.scroll]));
  check("rail mengambang: tanpa latar dan border", open.railBg === "rgba(0, 0, 0, 0)" && open.railBorder === "0px", `${open.railBg}/${open.railBorder}`);
  check("rail lebar 258, kanan 18px, top 4px dari area", open.rail && open.rail.w === 258 && open.vw - open.rail.r === 18, JSON.stringify(open.rail));
  check("kolom chat tidak tertimpa rail", open.col.r <= open.rail.l, `${open.col.r} <= ${open.rail.l}`);
  check("dock mengikuti --insw (tidak menimpa rail)", open.dock.w <= open.vw && open.dock.l >= 0, JSON.stringify(open.dock));
  check("tanpa scroll horizontal dan tanpa crash", open.scrollW <= open.vw && !open.crashed, `${open.scrollW}/${open.vw}`);
  await shot(`${tag}-2-rail`);
  // side chat
  await openSide();
  await settle(900);
  const sc = await geo();
  check("side chat terbuka, rail di kiri side chat atau tertutup otomatis (5.8b)", Boolean(sc.side) && (!sc.rail || sc.rail.r <= sc.side.l), JSON.stringify([sc.rail, sc.side]));
  check("side chat lebar 380 (atau layout mengecil)", sc.side && sc.side.w >= 280, JSON.stringify(sc.side));
  check("tanpa crash saat rail + side chat", !sc.crashed && sc.scrollW <= sc.vw);
  await shot(`${tag}-3-rail-sidechat`);
  await closeSide();
  await sleep(800);
  // tutup rail
  await click(`document.querySelector("[data-rail-toggle]")`);
  await sleep(600);
  const shut = await geo();
  check("rail ditutup: --insw 0 dan rail dilepas", shut.insw === "0px" && !shut.rail, JSON.stringify([shut.insw, shut.rail]));
  await shot(`${tag}-4-ditutup-lagi`);
}

// 5.8b (mockup 5.8a): 1280 · Expand (tutup otomatis + pemulihan) dan 1024 · overlay (Esc, klik luar, fokus).
async function sempit(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`
== sempit ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations[0]?.id; })()`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), localStorage.setItem("works.sideChat.layout", JSON.stringify({ position: "right", width: 640 })), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/chat?c=${id}")`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
  await settle(600);
  const railPref = () => ev(`localStorage.getItem("works.sessionRail")`);
  const toggleSide = async () => { if (await ev(`!!document.querySelector("[data-side-chat-wrapper]")`)) await closeSide(); else await openSide(); await settle(900); };
  const toggleRail = async () => { await click(`document.querySelector("[data-rail-toggle]")`); await settle(700); };
  const base = await geo();
  if (width >= 1280) {
    check("rail terbuka (pilihan tersimpan), --insw 282", Boolean(base.rail) && base.insw === "282px", JSON.stringify([base.insw, base.rail]));
    await toggleSide();
    let g = await geo();
    check("Expand 640: rail menutup otomatis, --insw 0", !g.rail && g.insw === "0px" && Boolean(g.side), JSON.stringify([g.insw, g.rail, g.side]));
    check("pilihan tersimpan tidak ditimpa (tetap 1)", (await railPref()) === "1");
    await shot(`${tag}-5-expand-rail-tutup-otomatis`);
    await toggleRail();
    g = await geo();
    check("toggle rail membukanya lagi (kolom menyempit)", Boolean(g.rail) && g.insw === "282px", JSON.stringify([g.insw, g.rail]));
    await shot(`${tag}-6-expand-rail-dibuka-manual`);
    await toggleRail(); // tutup manual: pilihan 0
    await toggleSide(); // tutup side chat
    g = await geo();
    check("pengguna menutup rail: tidak dipulihkan saat Expand ditutup", !g.rail && (await railPref()) === "0", JSON.stringify([g.rail, await railPref()]));
    await ev(`localStorage.setItem("works.sessionRail", "1")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
    await sleep(1500);
    await toggleSide();
    check("ulang: tutup otomatis lagi", !(await geo()).rail);
    await toggleSide(); // tutup Expand → pulih
    g = await geo();
    check("Expand ditutup: rail dipulihkan (tadi tutup otomatis)", Boolean(g.rail) && g.insw === "282px", JSON.stringify([g.insw, g.rail]));
    check("tanpa crash #185 dan tanpa scroll horizontal", !g.crashed && g.scrollW <= g.vw);
  } else {
    const ovl = await ev(`(() => { const r = document.querySelector("[data-session-rail]"); const cs = r && getComputedStyle(r); const b = r?.getBoundingClientRect(); return r ? { overlay: r.hasAttribute("data-overlay"), bg: cs.backgroundColor, radius: cs.borderTopLeftRadius, shadow: cs.boxShadow !== "none", w: Math.round(b.width), right: Math.round(innerWidth - b.right) } : null; })()`);
    check("overlay: panel surface-2, radius 12, bayangan, lebar 274, kanan 10", Boolean(ovl?.overlay) && ovl.bg !== "rgba(0, 0, 0, 0)" && ovl.radius === "12px" && ovl.shadow && ovl.w === 274 && ovl.right === 10, JSON.stringify(ovl));
    check("overlay tidak menggeser kolom (--insw 0, padding 24px)", base.insw === "0px" && base.scrollPadR === "24px", `${base.insw}/${base.scrollPadR}`);
    await shot(`${tag}-7-tanpa-side-overlay`);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await settle(700);
    check("Esc menutup overlay, fokus kembali ke toggle", !(await geo()).rail && (await ev(`document.activeElement?.hasAttribute("data-rail-toggle")`)), JSON.stringify(await ev(`document.activeElement?.tagName`)));
    await toggleRail();
    check("toggle membuka lagi, fokus masuk ke rail", Boolean((await geo()).rail) && (await ev(`!!document.activeElement?.closest("[data-session-rail]")`)));
    await click(`document.querySelector("[data-chat-column]") ?? document.querySelector("[data-page-scroll]")`);
    await settle(700);
    check("klik di luar rail menutup overlay", !(await geo()).rail);
    await toggleRail();
    await toggleSide();
    const g = await geo();
    check("1024 + side chat: rail overlay di atas, kolom tidak bergeser", Boolean(g.rail) && g.insw === "0px" && !g.crashed && g.scrollW <= g.vw, JSON.stringify([g.insw, g.rail, g.side]));
    await shot(`${tag}-8-side-chat-overlay`);
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  console.log("  visibilityState:", await ev("document.visibilityState"));
  for (const theme of ["light", "dark"]) for (const width of [1280, 1488, 1712, 1920]) await suite(theme, width);
  for (const theme of ["light", "dark"]) for (const width of [1024, 1280]) await sempit(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
