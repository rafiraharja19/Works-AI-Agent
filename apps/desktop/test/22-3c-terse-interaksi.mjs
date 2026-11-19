/**
 * Uji interaksi 22.3-c (Answer length dengan Terse, pane Chat) di Electron nyata lewat CDP (klik mouse sungguhan), terang dan gelap, 1280x800.
 * Data seed SEMENTARA (WORKS_DATA_DIR); tidak menyentuh %APPDATA%\Works.
 *
 *   node test/22-3c-terse-interaksi.mjs   (butuh `npm run build` di apps/ui; A223_OUT = folder tangkapan layar)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-22-3c-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.A223_OUT ?? join(here, "out", "shots");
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
    await sleep(200);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
let theme = "light";
const shot = async (name) => writeFileSync(join(outDir, `${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
async function clickAt(x, y) {
  await mouse("mouseMoved", x, y, 0);
  await mouse("mousePressed", x, y);
  await mouse("mouseReleased", x, y, 0);
}
const go = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await sleep(1200);
  await waitFor(() => ev(`document.readyState === "complete" && document.body.innerText.length > 20`));
};
/** Kotak elemen pertama yang cocok dengan ekspresi (mengembalikan elemen). */
const rectOf = (pick) => ev(`(() => { const el = (${pick}); if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width, h: r.height, top: r.top, bottom: r.bottom, left: r.left, right: r.right }; })()`);
/** Area klik efektif: dari tengah, geser ke atas/bawah/kiri/kanan sampai elemenFromPoint bukan lagi elemen itu atau turunannya. */
const hitExtent = (pick) => ev(`(() => {
  const el = (${pick}); if (!el) return null;
  el.scrollIntoView({ block: "center" });
  const r = el.getBoundingClientRect(); const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  const hit = (x, y) => { const t = document.elementFromPoint(x, y); return !!t && (t === el || el.contains(t)); };
  const probe = (dx, dy) => { let n = 0; while (n < 40 && hit(cx + dx * (n + 1), cy + dy * (n + 1))) n++; return n; };
  const up = probe(0, -1), down = probe(0, 1);
  return { h: up + down + 1, up, down };
})()`);

const THEME_SET = (t) => `(localStorage.setItem("works.theme", ${JSON.stringify(t)}), window.works.desktop.setTheme(${JSON.stringify(t)}))`;

const pick = (label) => `[...document.querySelectorAll('[role=radio]')].find((e) => e.closest('[aria-label="Answer length"]') && e.textContent.trim() === ${JSON.stringify(label)})`;
const state = () => ev(`(() => { const g = document.querySelector('[aria-label="Answer length"]'); if (!g) return null; const rs = [...g.querySelectorAll('[role=radio]')]; return { labels: rs.map((r) => r.textContent.trim()), checked: rs.filter((r) => r.getAttribute("aria-checked") === "true").map((r) => r.textContent.trim()) }; })()`);
const fits = () => ev(`(() => { const g = document.querySelector('[aria-label="Answer length"]'); const r = g.getBoundingClientRect(); const rs = [...g.querySelectorAll("[role=radio]")].map((e) => e.getBoundingClientRect()); return { inView: r.left >= 0 && r.right <= innerWidth, noOverflowX: document.documentElement.scrollWidth <= innerWidth, noWrap: rs.every((q) => q.height < 40), w: Math.round(r.width) }; })()`);
const snap = () => ev(`(() => ({ header: !!document.querySelector("header, [role=banner]"), sidebar: !!document.querySelector("aside, nav"), ph: [...document.querySelectorAll("textarea")].map((e) => e.placeholder).join("|") }))()`);
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);
  for (theme of ["light", "dark"]) {
    await ev(THEME_SET(theme));
    for (const width of [720, 1280, 1920]) {
      console.log(`
== ${theme} ${width} ==`);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await go("#/chat");
      const b = await snap();
      await page.send("Page.reload"); await sleep(1500);
      check(`header/sidebar/placeholder sama sebelum dan sesudah muat ulang (${theme} ${width})`, JSON.stringify(await snap()) === JSON.stringify(b));
      await go("#/settings?section=chat");
      await waitFor(() => state());
      const s0 = await state();
      check(`4 pilihan Terse/Brief/Standard/Detailed (${theme} ${width})`, !!s0 && s0.labels.join() === "Terse,Brief,Standard,Detailed", JSON.stringify(s0));
      const f = await fits();
      check(`4 segmen muat tanpa luap dan tanpa patah baris (${theme} ${width})`, f.inView && f.noOverflowX && f.noWrap, JSON.stringify(f));
      await shot(`chat-awal-${width}`);
      for (const target of ["Terse", "Brief", "Detailed"]) {
        await sleep(800); // pertama kali setelah muat ulang: tunggu tata letak dan tema stabil
        for (let attempt = 0; attempt < 2 && (await state())?.checked[0] !== target; attempt++) {
          const r = await rectOf(pick(target));
          await clickAt(r.x, r.y);
          await waitFor(async () => (await state())?.checked[0] === target, 5000);
        }
        await sleep(600);
        check(`klik ${target}: terpilih (${theme} ${width})`, (await state())?.checked[0] === target);
        await go("#/settings?section=chat");
        await waitFor(() => state());
        await sleep(600);
        check(`${target} bertahan sesudah muat ulang (${theme} ${width})`, (await state())?.checked[0] === target, JSON.stringify(await state()));
        if (target === "Terse") {
          const saved = await ev(`fetch(window.works.apiBase + "/api/memory/preferences", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json()).then((d) => (d.preferences || []).find((p) => p.key === "response_length")?.value)`);
          check(`Terse tersimpan di backend sebagai terse (${theme} ${width})`, saved === "terse", String(saved));
        }
        await shot(`chat-${target.toLowerCase()}-${width}`);
      }
    }
  }
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  electron.kill();
  const bad = results.filter((r) => !r.ok);
  writeFileSync(join(outDir, "hasil.txt"), results.map((r) => `${r.ok ? "OK   " : "GAGAL"} ${r.name}${r.detail ? ` — ${r.detail}` : ""}`).join("\n") + `\n\n${results.length - bad.length}/${results.length} lulus\n`);
  console.log(`\n${results.length - bad.length}/${results.length} lulus`);
  process.exit(bad.length ? 1 : 0);
}
