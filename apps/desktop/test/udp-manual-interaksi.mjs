/**
 * Uji interaksi manual 22U U-desktop-panes di Electron nyata lewat CDP (klik mouse sungguhan), terang dan gelap, 1280x800.
 * Data seed SEMENTARA (WORKS_DATA_DIR); tidak menyentuh %APPDATA%\Works.
 *
 *   node test/udp-manual-interaksi.mjs   (butuh `npm run build` di apps/ui; UDP_OUT = folder tangkapan layar)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-udp-"));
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
const outDir = process.env.UDP_OUT ?? join(here, "out", "shots");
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

  const snap = () => ev(`(() => ({ header: !!document.querySelector("header, [data-slot=header], [role=banner]"), sidebar: !!document.querySelector("aside, nav"), overflowX: document.documentElement.scrollWidth > document.documentElement.clientWidth }))()`);
  const sw = (name) => `document.querySelector('[role=switch][aria-label=${JSON.stringify(name)}]')`;
  const btn = (text) => `[...document.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`;
  const clickEl = async (pick) => {
    const r = await rectOf(pick);
    if (!r) return false;
    await clickAt(r.x, r.y);
    await sleep(500);
    return true;
  };

  for (theme of ["light", "dark"]) {
    console.log(`
== ${theme} ==`);
    await ev(THEME_SET(theme));
    for (const width of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await go("#/settings?section=desktop");
      const b1 = await snap();
      await shot(`desktop-${width}`);
      await page.send("Page.reload");
      await sleep(1500);
      const a1 = await snap();
      check(`[${width}] Desktop: header+sidebar sebelum dan sesudah muat ulang, tanpa scroll horizontal`, b1.header && a1.header && b1.sidebar && a1.sidebar && !b1.overflowX && !a1.overflowX);
      await go("#/settings?section=notifications");
      await shot(`notifications-${width}`);
      check(`[${width}] Notifications tampil tanpa scroll horizontal`, !(await snap()).overflowX);
    }
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    // Desktop
    await go("#/settings?section=desktop");
    const text = await ev(`document.body.innerText`);
    check("Desktop: 'Works x for Windows'", /Works [\d.]+ for Windows/.test(text));
    check("Desktop: tanpa catatan 'moved'", !/moved to/i.test(text));
    check("Desktop: tanpa tombol tes notifikasi", !(await ev(`!!(${btn("Send a test notification")})`)));
    check("Desktop: catatan privasi terlipat bawaan", !/only talks to Works/.test(text));
    await clickEl(btn("Advanced"));
    check("Desktop: Advanced membuka catatan privasi", /only talks to Works/.test(await ev(`document.body.innerText`)));
    await shot("desktop-advanced");
    check("Desktop: Quit terpisah dari tombol perawatan", await ev(`(() => { const q = ${btn("Quit Works")}, m = ${btn("Open data folder")}; return !!q && !!m && q.closest("section") !== m.closest("section"); })()`));
    check("Desktop: satu sakelar autostart", (await ev(`document.querySelectorAll('[role=switch][aria-label="Start Works when I sign in to Windows"]').length`)) === 1);

    // Notifications
    await go("#/settings?section=notifications");
    check("Notifications: sakelar rinci terlipat bawaan", (await ev(`!${sw("Play sound")}`)));
    await clickEl(btn("Customize"));
    await shot("notifications-customize");
    const count = await ev(`document.querySelectorAll('[role=switch]').length`);
    check("Notifications: Customize menampilkan sakelar rinci", count >= 13, `${count} sakelar`);
    const timeLabel = await ev(`(() => { if (!${sw("Quiet hours")}.hasAttribute("aria-checked")) return ""; return ""; })()`);
    void timeLabel;
    // matikan sakelar utama lewat klik sungguhan
    const master = () => ev(`${sw("Desktop notifications")}.getAttribute("aria-checked")`);
    if ((await master()) === "false") await clickEl(sw("Desktop notifications"));
    await clickEl(sw("Desktop notifications"));
    await sleep(600);
    check("Notifications: sakelar utama mati", (await master()) === "false");
    const disabled = await ev(`["Play sound", "Quiet hours", "Finished responses", "Update ready", "Only when Works is in the background"].map((n) => document.querySelector('[role=switch][aria-label="' + n + '"]').disabled)`);
    check("Notifications: sakelar grup mati disabled", disabled.every(Boolean), JSON.stringify(disabled));
    const before = await ev(`${sw("Play sound")}.getAttribute("aria-checked")`);
    await ev(`${sw("Play sound")}.focus()`);
    await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: " ", code: "Space", windowsVirtualKeyCode: 32 });
    await sleep(400);
    const focused = await ev(`document.activeElement === ${sw("Play sound")}`);
    check("Notifications: sakelar disabled tidak bisa difokus dan tidak berubah lewat keyboard", !focused && (await ev(`${sw("Play sound")}.getAttribute("aria-checked")`)) === before);
    await shot("notifications-off");
    check("Notifications: Telegram tetap bisa dipakai", !(await ev(`${sw("Telegram notifications")}.disabled`)));
    await clickEl(sw("Desktop notifications"));
    await sleep(600);
    check("Notifications: sakelar utama menyala lagi, grup aktif", (await master()) === "true" && !(await ev(`${sw("Play sound")}.disabled`)));
    // jam
    await clickEl(sw("Quiet hours"));
    await sleep(600);
    const sel = await ev(`[...document.querySelectorAll('[role=combobox][aria-label^="Quiet hours"]')].map((c) => c.textContent.trim())`);
    check("Notifications: label jam 'h:mm AM/PM'", sel.length === 2 && sel.every((t) => /^\d{1,2}:\d{2} [AP]M$/.test(t)), JSON.stringify(sel));
    await shot("notifications-jam");
    await clickEl(sw("Quiet hours")); // kembalikan
    // tes notifikasi
    check("Notifications: tombol tes notifikasi ada", await clickEl(btn("Send a test notification")));
    await shot("notifications-tes");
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
