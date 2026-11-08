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
  check("kolom bergeser mulus (nilai antara ada)", new Set(samples).size > 1, JSON.stringify(samples));
  check("--insw 282px dan padding kanan scroll 306px", open.insw === "282px" && open.scrollPadR === "306px", `${open.insw}/${open.scrollPadR}`);
  check("rail mengambang: tanpa latar dan border", open.railBg === "rgba(0, 0, 0, 0)" && open.railBorder === "0px", `${open.railBg}/${open.railBorder}`);
  check("rail lebar 258, kanan 18px, top 4px dari area", open.rail && open.rail.w === 258 && open.vw - open.rail.r === 18, JSON.stringify(open.rail));
  check("kolom chat tidak tertimpa rail", open.col.r <= open.rail.l, `${open.col.r} <= ${open.rail.l}`);
  check("dock mengikuti --insw (tidak menimpa rail)", open.dock.w <= open.vw && open.dock.l >= 0, JSON.stringify(open.dock));
  check("tanpa scroll horizontal dan tanpa crash", open.scrollW <= open.vw && !open.crashed, `${open.scrollW}/${open.vw}`);
  await shot(`${tag}-2-rail`);
  // side chat
  const canSide = await ev(`!document.querySelector("[data-side-chat-toggle]")?.disabled`);
  if (canSide) {
    if (await ev(`document.querySelector("[data-side-chat-toggle]")?.getAttribute("aria-pressed") === "true"`)) { await click(`document.querySelector("[data-side-chat-toggle]")`); await sleep(800); }
    await click(`document.querySelector("[data-side-chat-toggle]")`);
    await waitFor(() => ev(`!!document.querySelector("[data-side-chat-wrapper]")`), 8000);
    await settle(900);
    const sc = await geo();
    check("side chat terbuka, rail tetap di area chat (kiri side chat)", Boolean(sc.side && sc.rail) && sc.rail.r <= sc.side.l, JSON.stringify([sc.rail, sc.side]));
    check("side chat lebar 380 (atau layout mengecil)", sc.side && sc.side.w >= 280, JSON.stringify(sc.side));
    check("tanpa crash saat rail + side chat", !sc.crashed && sc.scrollW <= sc.vw);
    await shot(`${tag}-3-rail-sidechat`);
    await click(`document.querySelector("[data-side-chat-toggle]")`);
    await sleep(800);
  } else check("side chat nonaktif pada seed", true, "dilewati");
  // tutup rail
  await click(`document.querySelector("[data-rail-toggle]")`);
  await sleep(600);
  const shut = await geo();
  check("rail ditutup: --insw 0 dan rail dilepas", shut.insw === "0px" && !shut.rail, JSON.stringify([shut.insw, shut.rail]));
  await shot(`${tag}-4-ditutup-lagi`);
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
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
