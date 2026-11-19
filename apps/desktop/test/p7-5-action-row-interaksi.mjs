/**
 * Uji interaksi 14b 7.5 (Action row, mockup side-chat `.acts`) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Memeriksa urutan tombol, geometri (28px, ikon 15px, gap 2, margin -8), visibilitas
 * (hover/pesan terakhir), Pin as chapter aktif (7.7), isi More (Fork), waktu 11px.
 *
 *   node test/p7-5-action-row-interaksi.mjs   (butuh `npm run build` di apps/ui; P75_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p75-"));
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
const outDir = process.env.P75_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `p7-5-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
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

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations[0]?.id; })()`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/chat?c=${id}")`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1500);
  await settle(400);
  const rows = `[...document.querySelectorAll("[data-message-actions]")]`;
  const info = await ev(`(() => {
    const rows = ${rows};
    const last = rows.at(-1);
    if (!last) return null;
    const cs = getComputedStyle(last);
    const btns = [...last.querySelectorAll("button")];
    const b0 = btns[0].getBoundingClientRect();
    const svg = btns[0].querySelector("svg").getBoundingClientRect();
    const time = last.querySelector("time");
    const pin = btns.find((b) => b.getAttribute("aria-label") === "Pin as chapter");
    const t = last.querySelector("[data-message-time]").getBoundingClientRect();
    const r = last.getBoundingClientRect();
    return {
      count: rows.length, labels: btns.map((b) => b.getAttribute("aria-label")), opacity: cs.opacity, gap: cs.columnGap,
      margin: [cs.marginTop, cs.marginRight, cs.marginBottom, cs.marginLeft],
      btn: [Math.round(b0.width), Math.round(b0.height)], icon: Math.round(svg.width), pinDisabled: pin?.disabled,
      timeSize: time && getComputedStyle(time).fontSize, timeRight: Math.round(r.right - t.right),
      firstOpacity: rows.length > 1 ? getComputedStyle(rows[0]).opacity : null,
    };
  })()`);
  check("ada baris aksi", Boolean(info), JSON.stringify(info));
  if (!info) return;
  check("urutan: Copy, Retry, Pin, Read aloud, More", JSON.stringify(info.labels.slice(-5)) === JSON.stringify(["Copy answer", "Regenerate answer", "Pin as chapter", "Read answer aloud", "Answer actions"]), JSON.stringify(info.labels));
  check("tombol 28px, ikon 15px", info.btn[0] === 28 && info.btn[1] === 28 && info.icon === 15, JSON.stringify([info.btn, info.icon]));
  check("gap 2, margin 4px 0 6px -8px", info.gap === "2px" && info.margin.join(" ") === "4px 0px 6px -8px", `${info.gap} ${info.margin}`);
  check("pesan terakhir: baris terlihat tanpa hover", info.opacity === "1", info.opacity);
  check("Pin as chapter aktif (7.7: tombol Chapters aktif)", info.pinDisabled === false, String(info.pinDisabled));
  check("waktu 11px, rata kanan", info.timeSize === "11px" && info.timeRight <= 4, `${info.timeSize}/${info.timeRight}`);
  if (info.count > 1) {
    check("pesan lama: baris tersembunyi tanpa hover", info.firstOpacity === "0", info.firstOpacity);
    await ev(`${rows}[0].scrollIntoView({ block: "center" })`);
    await settle(300);
    const p = await ev(`(() => { const r = ${rows}[0].closest(".group\\\\/message").getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + 20 }; })()`);
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y, button: "none", buttons: 0 });
    await settle(400);
    check("hover pesan lama memunculkan baris", (await ev(`getComputedStyle(${rows}[0]).opacity`)) === "1");
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 5, y: 5, button: "none", buttons: 0 });
  } else {
    console.log("  (hanya satu pesan bot: uji hover pesan lama dilewati)");
  }
  await ev(`${rows}.at(-1).scrollIntoView({ block: "center" })`);
  await settle(300);
  await shot(`${tag}-1-baris`);
  await click(`${rows}.at(-1).querySelector('button[aria-label="Answer actions"]')`);
  await settle(500);
  const menu = await ev(`[...document.querySelectorAll('[role="menuitem"]')].map((i) => i.textContent.trim())`);
  check("More terbuka dan memuat Fork (Continue in a new conversation)", menu.some((t) => /new conversation/i.test(t)), JSON.stringify(menu));
  await shot(`${tag}-2-more`);
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await settle(300);
  await click(`${rows}.at(-1).querySelector('button[aria-label="Copy answer"]')`);
  await settle(300);
  check("Copy: umpan balik 'Copied'", /copied/i.test(await ev(`${rows}.at(-1).innerText`)), await ev(`${rows}.at(-1).innerText`));
  const crashed = await ev(`/could not be shown|Something went wrong/i.test(document.body.innerText)`);
  check("tanpa crash dan tanpa scroll horizontal", !crashed && (await ev(`document.documentElement.scrollWidth <= innerWidth`)));
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
