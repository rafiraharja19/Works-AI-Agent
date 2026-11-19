/**
 * Uji interaksi manual 22U U-settings di Electron nyata lewat CDP (klik mouse sungguhan), terang dan gelap, 1280x800.
 * Data seed SEMENTARA (WORKS_DATA_DIR); tidak menyentuh %APPDATA%\Works.
 *
 *   node test/u-settings-manual-interaksi.mjs   (butuh `npm run build` di apps/ui; USET_OUT = folder tangkapan layar)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-u-settings-"));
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
const outDir = process.env.USET_OUT ?? join(here, "out", "shots");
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

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);
  await ev(`localStorage.setItem("works.developerMode", "1")`);

  for (theme of ["light", "dark"]) {
    await ev(THEME_SET(theme));
    for (const width of [720, 1280, 1920]) {
      console.log(`
== ${theme} ${width} ==`);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await go("#/chat");
      const snap = () => ev(`(() => ({ header: !!document.querySelector("header, [role=banner]"), sidebar: !!document.querySelector("aside, nav"), ph: [...document.querySelectorAll("textarea")].map((e) => e.placeholder).join("|"), badge: !![...document.querySelectorAll("aside span")].find((s) => /waiting/.test(s.getAttribute("aria-label") || "")) }))()`);
      const b = await snap();
      await page.send("Page.reload"); await sleep(1500);
      const a = await snap();
      check(`header/sidebar/placeholder sama sebelum dan sesudah muat ulang (${theme} ${width})`, JSON.stringify(a) === JSON.stringify(b), JSON.stringify(a));

      await go("#/settings?section=chat");
      await waitFor(() => ev(`!!document.querySelector('[aria-label="Settings panes"]')`));
      // klik tiap pane (mouse sungguhan) lalu periksa: aktif, terlihat penuh di daftar, kalimat penjelas ada
      const ids = await ev(`[...document.querySelectorAll('[aria-label="Settings panes"] a')].map((a) => a.textContent.trim())`);
      check(`17 pane ada (${theme} ${width})`, ids.length === 17, String(ids.length));
      let bad = [];
      for (const label of ids) {
        const r = await rectOf(`[...document.querySelectorAll('[aria-label="Settings panes"] a')].find((a) => a.textContent.trim() === ${JSON.stringify(label)})`);
        await clickAt(r.x, r.y);
        await sleep(350);
        const st = await ev(`(() => { const nav = document.querySelector('[aria-label="Settings panes"]'); const a = nav.querySelector('[aria-current=page]'); const n = nav.getBoundingClientRect(), r = a.getBoundingClientRect(); const bl = document.querySelector("[data-pane-blurb]"); return { label: a.textContent.trim(), visible: r.left >= n.left - 1 && r.right <= n.right + 1 && r.top >= n.top - 1 && r.bottom <= n.bottom + 1, blurb: bl ? bl.textContent : "", blurbBox: bl ? bl.getBoundingClientRect().height : 0 }; })()`);
        if (st.label !== label || !st.visible || !st.blurb) bad.push(JSON.stringify({ label, ...st }));
      }
      check(`tiap pane: aktif, terlihat penuh di daftar, ada kalimat penjelas (${theme} ${width})`, bad.length === 0, bad.join(" ; "));
      await shot(`settings-pane-terakhir-${width}`);
      // muat ulang pada pane jauh di kanan: aktif tetap terlihat
      await go("#/settings?section=diagnostics");
      await waitFor(() => ev(`!!document.querySelector('[aria-current=page]')`));
      await sleep(400);
      const vis = await ev(`(() => { const nav = document.querySelector('[aria-label="Settings panes"]'); const r = nav.querySelector('[aria-current=page]').getBoundingClientRect(), n = nav.getBoundingClientRect(); return r.left >= n.left - 1 && r.right <= n.right + 1 && r.top >= n.top - 1 && r.bottom <= n.bottom + 1; })()`);
      check(`muat ulang di Diagnostics: pane aktif terlihat (${theme} ${width})`, vis);
      await shot(`settings-diagnostics-${width}`);
      const newBadge = await ev(`[...document.querySelectorAll('[aria-label="Settings panes"] a')].some((a) => /\bNew\b/.test(a.textContent))`);
      check(`tanpa lencana New di ${await ev("window.works.desktop.version")} (${theme} ${width})`, !newBadge);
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
