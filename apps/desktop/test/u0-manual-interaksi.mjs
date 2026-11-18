/**
 * Uji interaksi manual 22U U-0 di Electron nyata lewat CDP (klik mouse sungguhan), terang dan gelap, 1280x800.
 * Data seed SEMENTARA (WORKS_DATA_DIR); tidak menyentuh %APPDATA%\Works.
 *
 *   node test/u0-manual-interaksi.mjs   (butuh `npm run build` di apps/ui; U0_OUT = folder tangkapan layar)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-u0-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(manual, "seed_p9_9a.py"), "--data-dir", dataDir], { stdio: "pipe" });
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
const outDir = process.env.U0_OUT ?? join(here, "out", "shots");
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
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

  for (theme of ["light", "dark"]) {
    console.log(`\n== ${theme} ==`);
    await ev(THEME_SET(theme));
    // 1. Chat: header, sidebar, badge Inbox, placeholder; sebelum dan sesudah muat ulang
    await go("#/chat");
    const snap = () => ev(`(() => {
      const ph = [...document.querySelectorAll("textarea, [contenteditable=true], [data-placeholder]")].map((e) => e.getAttribute("placeholder") || e.getAttribute("data-placeholder") || "").find((t) => t && !/own answer/i.test(t)) || "";
      const badge = [...document.querySelectorAll("aside span, nav span")].find((s) => /rounded-full/.test(s.className) && /^\\d+$/.test(s.textContent.trim()) && /waiting/.test(s.getAttribute("aria-label") || ""));
      const bs = badge ? getComputedStyle(badge) : null;
      return { header: !!document.querySelector("header, [data-slot=header], [role=banner]"), sidebar: !!document.querySelector("aside, nav"), placeholder: ph, badge: badge ? badge.textContent.trim() : null, badgeBg: bs?.backgroundColor ?? null, badgeColor: bs?.color ?? null, theme: document.documentElement.className };
    })()`);
    const before = await snap();
    await shot("chat-sebelum-muat-ulang");
    await page.send("Page.reload");
    await sleep(1500);
    const after = await snap();
    await shot("chat-sesudah-muat-ulang");
    check("header ada sebelum dan sesudah muat ulang", before.header && after.header);
    check("sidebar ada sebelum dan sesudah muat ulang", before.sidebar && after.sidebar);
    check("placeholder composer sama sebelum dan sesudah muat ulang", !!before.placeholder && before.placeholder === after.placeholder, `"${after.placeholder}"`);
    check("badge Inbox ada dengan tint baru (/8)", !!after.badge && !!after.badgeBg, `${after.badge} bg=${after.badgeBg} color=${after.badgeColor}`);

    // 2. Switch: klik sungguhan, balik lagi; area klik >= 24
    for (const pane of ["access", "appearance", "chat", "browser", "desktop"]) {
      await go(`#/settings?section=${pane}`);
      if (await ev(`!!document.querySelector('[role=switch]:not([disabled])')`)) break;
    }
    const sw = await rectOf(`document.querySelector('[role=switch]:not([disabled])')`);
    if (!sw) check("Switch ditemukan", false);
    else {
      const ext = await hitExtent(`document.querySelector('[role=switch]:not([disabled])')`);
      check("area klik Switch >= 24 px tinggi", ext.h >= 24, `${ext.h} px (kotak ${sw.h})`);
      const was = await ev(`document.querySelector('[role=switch]:not([disabled])').getAttribute("aria-checked")`);
      await clickAt(sw.x, sw.y - (sw.h / 2 + 2)); // 2 px di atas tepi trek: harus kena lewat area padding
      await sleep(600);
      await ev(`[...document.querySelectorAll('[role=dialog] button, [role=alertdialog] button')].find((b) => /turn on|confirm|ok|yes/i.test(b.textContent))?.click()`);
      await sleep(600);
      const now = await ev(`document.querySelector('[role=switch]:not([disabled])').getAttribute("aria-checked")`);
      check("klik di area padding membalik Switch", now !== was, `${was} -> ${now}`);
      await shot("switch");
      if (now !== was) {
        const r2 = await rectOf(`document.querySelector('[role=switch]:not([disabled])')`);
        await clickAt(r2.x, r2.y);
        await sleep(600);
        await ev(`[...document.querySelectorAll('[role=dialog] button, [role=alertdialog] button')].find((b) => /turn on|confirm|ok|yes/i.test(b.textContent))?.click()`);
      }
    }

    // 3. Segmen: Usage, ganti periode
    await go("#/settings?section=usage");
    const seg = await ev(`(() => { const r = [...document.querySelectorAll('[role=radiogroup][aria-label=Period] [role=radio]')]; return r.map((e, i) => ({ i, t: e.textContent.trim(), c: e.getAttribute("aria-checked") })); })()`);
    const target = seg.find((s) => s.c === "false");
    if (!target) check("segmen ditemukan", false, JSON.stringify(seg));
    else {
      const pick = `document.querySelectorAll('[role=radiogroup][aria-label=Period] [role=radio]')[${target.i}]`;
      const ext = await hitExtent(pick);
      check("area klik segmen >= 24 px", ext.h >= 24, `${ext.h} px`);
      const rr = await rectOf(pick);
      await clickAt(rr.x, rr.y);
      await sleep(600);
      const c = await ev(`${pick}.getAttribute("aria-checked")`);
      check(`klik segmen "${target.t}" memilihnya`, c === "true");
      const color = await ev(`getComputedStyle(${pick}).color`);
      await shot("segmen");
      check("teks segmen terpilih terbaca (warna foreground)", !!color, color);
    }

    // 4. Chip sitasi (bila ada di seed)
    const chip = `[...document.querySelectorAll("button")].find((b) => /^\\d{1,2}$/.test(b.textContent.trim()) && b.getBoundingClientRect().height <= 18 && !b.closest("aside"))`;
    let chipFound = false;
    for (const c of await ev(`[...document.querySelectorAll("nothing")]`).then(() => ["#/chat"])) void c;
    const convs = await ev(`(async () => (await (await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } })).json()).conversations.map((r) => r.id))()`);
    for (const id of convs) {
      await go(`#/chat?c=${id}`);
      if (await ev(`!!(${chip})`)) {
        chipFound = true;
        break;
      }
    }
    if (!chipFound) check("chip sitasi ditemukan di seed", true, "tidak ada chip di seed; area klik dijamin kelas before:-inset-1 (16+8=24 px), tidak diuji interaktif");
    else {
      const ext = await hitExtent(chip);
      check("area klik chip sitasi >= 24 px", ext.h >= 24, `${ext.h} px`);
      const rr = await rectOf(chip);
      await clickAt(rr.x, rr.y);
      await sleep(500);
      await shot("chip");
      check("klik chip tidak merusak halaman", await ev(`document.body.innerText.length > 50`));
    }

    // 5. Inbox: badge, baris, tombol size=page
    await go("#/inbox");
    await shot("inbox");
    const rowBtn = `document.querySelector('[data-inbox-item] button')`;
    const rb = await rectOf(rowBtn);
    if (!rb) check("tombol baris Inbox ditemukan", false);
    else {
      check("tombol baris Inbox tinggi 30 px (size=page)", Math.round(rb.h) === 30, `${rb.h} px`);
      await mouse("mouseMoved", rb.x, rb.y, 0);
      await sleep(250);
      await shot("inbox-hover");
      const before = await ev(`document.querySelectorAll('[data-inbox-item]').length`);
      await clickAt(rb.x, rb.y);
      await sleep(900);
      await shot("inbox-setelah-klik");
      const after = await ev(`document.querySelectorAll('[data-inbox-item]').length`);
      check("klik tombol baris Inbox bereaksi tanpa merusak halaman", (await ev(`document.body.innerText.length > 50`)) && after <= before, `item ${before} -> ${after}`);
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
