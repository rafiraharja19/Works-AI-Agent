/**
 * Uji interaksi Switch (14b.17e) di Electron nyata lewat CDP, terang dan gelap, skala 100%/125% dan zoom 150% (viewport 853×533 pada DPR ×1,5). Data seed SEMENTARA (bukan DB nyata).
 * Untuk tiap pane Settings (dan tab Catalog) yang punya `role=switch`: daftar sakelar (nama, aria-checked, ukuran target), klik tengah, Spasi,
 * klik label; sakelar mengikuti nilai server (tidak optimistis) dan label ikut mengubahnya. Tangkapan layar ke `test/out/shots/`.
 *
 *   node test/switch-interaksi.mjs [awalan-foto]   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const prefix = process.argv[2] ?? "17e-switch";
const outDir = process.env.WORKS_SHOT_DIR ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });

const dataDir = mkdtempSync(join(tmpdir(), "works-switch-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (process.env.WORKS_UI_DIR) env.WORKS_UI_DIR = process.env.WORKS_UI_DIR;
delete env.ELECTRON_RUN_AS_NODE;
const electronPath = createRequire(import.meta.url).resolve ? (() => { try { return createRequire(import.meta.url)("electron"); } catch { return createRequire("D:/VSCode/Works-AI-Agent/package.json")("electron"); } })() : null;
const electron = spawn(electronPath, [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
async function waitFor(fn, timeout = 15_000) {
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
const shot = async (name) => writeFileSync(join(outDir, `${prefix}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function clickAt(x, y) {
  await mouse("mouseMoved", x, y, 0);
  await mouse("mousePressed", x, y);
  await mouse("mouseReleased", x, y, 0);
}
async function key(keyName, code, vk, text) {
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: keyName, code, windowsVirtualKeyCode: vk });
}

/** Sakelar yang terlihat di halaman: indeks DOM, nama (dari label), aria-checked, kotak. */
const LIST = `(() => [...document.querySelectorAll('[role="switch"]')].map((el, index) => {
  const r = el.getBoundingClientRect();
  const labelEl = document.getElementById((el.getAttribute("aria-labelledby") || "").split(" ")[0]);
  const lr = labelEl?.getBoundingClientRect();
  return { index, name: (labelEl?.textContent || el.getAttribute("aria-label") || "").trim().slice(0, 60), checked: el.getAttribute("aria-checked"), disabled: el.disabled, w: r.width, h: r.height, x: r.left + r.width / 2, y: r.top + r.height / 2, lx: lr ? lr.left + Math.min(lr.width / 2, 40) : 0, ly: lr ? lr.top + lr.height / 2 : 0, visible: r.width > 0 && r.height > 0 };
}))()`;

const CONFIRM = `[...document.querySelectorAll('[role="dialog"] button, [role="alertdialog"] button')].find((b) => /turn on|confirm|ok|yes/i.test(b.textContent))?.click()`;
/** Tunggu `aria-checked` berubah dari `prev`; terima dialog konfirmasi bila muncul. */
async function flipFrom(state, prev, timeout = 12000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    if (await ev(`!!document.querySelector('[role="dialog"], [role="alertdialog"]')`)) {
      await sleep(400);
      await ev(CONFIRM);
    }
    if ((await state()) !== prev) return true;
    await sleep(150);
  }
  return false;
}
const PAGES = [
  ["settings-approvals", "#/settings?section=approvals"],
  ["settings-browser", "#/settings?section=browser"],
  ["settings-external", "#/settings?section=external-agents"],
  ["settings-desktop", "#/settings?section=desktop"],
  ["settings-remote", "#/settings?section=remote"],
  ["settings-access", "#/settings?section=access"],
  ["settings-data", "#/settings?section=data"],
  ["settings-personal", "#/settings?section=personal"],
  ["settings-usage", "#/settings?section=usage"],
  ["knowledge-catalog", "#/knowledge?tab=catalog"],
];

async function suite(theme, scale, zoom) {
  const tag = `${theme}-${scale}`.replace(".", "");
  console.log(`\n== ${theme} · skala ${scale} · zoom ${zoom} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.reload()`);
  await sleep(1500);
  await waitFor(() => ev(`!!window.works && document.readyState === "complete"`), 30_000);
  const isDark = await ev(`document.documentElement.classList.contains("dark") || document.documentElement.dataset.theme === "dark"`);
  check(`tema ${theme} benar-benar aktif`, (theme === "dark") === Boolean(isDark), `dark=${isDark}`);
  // Zoom 150% = viewport CSS lebih kecil dengan DPR lebih besar (seperti zoom Chromium), bukan CSS `zoom`.
  await page.send("Emulation.setDeviceMetricsOverride", { width: Math.round(1280 / zoom), height: Math.round(800 / zoom), deviceScaleFactor: scale * zoom, mobile: false });
  const interact = zoom === 1 && scale === 1;
  for (const [id, hash] of PAGES.filter(([pid]) => !process.env.WORKS_ONLY || pid === process.env.WORKS_ONLY)) {
    await ev(`location.hash = ${JSON.stringify(hash)}`);
    await sleep(900);
    await waitFor(() => ev(`document.querySelector('[role="switch"]') !== null`), process.env.WORKS_BEFORE ? 1500 : 6000);
    await sleep(500);
    const list = await ev(LIST);
    if (!list.length) {
      console.log(`  (tidak ada sakelar di ${id})`);
      if (process.env.WORKS_BEFORE && zoom === 1 && scale === 1) await shot(`${id}-${tag}`);
      continue;
    }
    check(`${id}: ${list.length} sakelar bernama dan ber-aria-checked`, list.every((s) => s.name && (s.checked === "true" || s.checked === "false")), list.map((s) => `${s.name}=${s.checked}${s.disabled ? "(nonaktif)" : ""}`).join(" | "));
    // 4.3 (709f3e4b, keputusan pemilik: ikut mockup .tg): bawaan 32×18, size="sm" 28×16 (docs/status/perbaikan-pasca-audit-14b.md:47).
    check(`${id}: trek 32×18 px (sm 28×16) (pada zoom ${zoom})`, list.filter((s) => s.visible).every((s) => (Math.abs(s.w - 32) < 1 && Math.abs(s.h - 18) < 1) || (Math.abs(s.w - 28) < 1 && Math.abs(s.h - 16) < 1)));
    await shot(`${id}-${tag}${zoom === 1 ? "" : `-zoom${zoom * 100}`}`);
    if (!interact) continue;
    if (id === "settings-browser") continue; // menyalakan peramban membuka jendela sungguhan; dicakup vitest
    const target = list.find((s) => !s.disabled && s.visible);
    if (!target) continue;
    const pick = `[...document.querySelectorAll('[role="switch"]')][${target.index}]`;
    const state = () => ev(`${pick}?.getAttribute("aria-checked")`);
    const before = target.checked;
    await ev(`${pick}.scrollIntoView({ block: "center" })`);
    await sleep(200);
    const fresh = (await ev(LIST))[target.index];
    await clickAt(fresh.x, fresh.y);
    const flipped = await flipFrom(state, before);
    check(`${id}: klik "${target.name}" mengubah aria-checked (mengikuti server)`, Boolean(flipped), `${before} → ${await state()}`);
    const afterClick = await state();
    // Spasi pada sakelar berfokus.
    await ev(`${pick}.focus()`);
    await key(" ", "Space", 32, " ");
    const spaced = await flipFrom(state, afterClick);
    check(`${id}: Spasi mengubah aria-checked`, Boolean(spaced), `${afterClick} → ${await state()}`);
    // Klik label ikut mengubah.
    await waitFor(async () => !(await ev(`!!document.querySelector('[role="dialog"], [role="alertdialog"]')`)), 5000);
    await sleep(800); // tombol disabled sebentar selama `busy` setelah simpan
    const afterSpace = await state();
    const after = (await ev(LIST))[target.index];
    if (after.lx) {
      await clickAt(after.lx, after.ly);
      let viaLabel = await flipFrom(state, afterSpace, 6000);
      if (!viaLabel) {
        // Koordinat bisa basi bila tata letak bergeser (toast, gulir): ukur ulang dan klik sekali lagi.
        await ev(`${pick}.scrollIntoView({ block: "center" })`);
        await sleep(400);
        const again = (await ev(LIST))[target.index];
        await clickAt(again.lx, again.ly);
        viaLabel = await flipFrom(state, afterSpace, 10000);
      }
      check(`${id}: klik label ikut mengubah sakelar`, Boolean(viaLabel), `${afterSpace} → ${await state()}`);
    }
    // Kontras (WCAG 1.4.11): warna dinormalkan lewat kanvas (menangani alpha/oklch), trek terhadap latar terdekat, bulatan terhadap trek.
    const contrast = await ev(`(() => {
      const ctx = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
      const px = (layers) => { ctx.clearRect(0, 0, 1, 1); for (const c of layers) { ctx.fillStyle = c; ctx.fillRect(0, 0, 1, 1); } return [...ctx.getImageData(0, 0, 1, 1).data.slice(0, 3)]; };
      const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
      const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };
      const el = ${pick};
      const layers = []; for (let n = el.parentElement; n; n = n.parentElement) layers.unshift(getComputedStyle(n).backgroundColor);
      const page = px(["#000", ...layers]);
      const trackColor = getComputedStyle(el).backgroundColor;
      const track = px(["#000", ...layers, trackColor]);
      const thumb = px(["#000", ...layers, trackColor, getComputedStyle(el.firstElementChild).backgroundColor]);
      return { state: el.getAttribute("aria-checked"), trackBg: ratio(track, page).toFixed(2), thumbTrack: ratio(thumb, track).toFixed(2), track: track.join(","), page: page.join(",") };
    })()`);
    // Trek mati memakai --border-strong atas keputusan pemilik 4.3 (kontras ±1,85:1 diterima, perbaikan-pasca-audit-14b.md:47): batas mati 1,5:1; trek nyala tetap ≥ 3:1.
    const minTrack = contrast.state === "true" ? 3 : 1.5;
    check(`${id}: kontras trek ≥ ${minTrack}:1 terhadap latar`, Number(contrast.trackBg) >= minTrack, `${contrast.state}: trek rgb(${contrast.track}) vs rgb(${contrast.page}) = ${contrast.trackBg}:1`);
    check(`${id}: kontras bulatan ≥ ${minTrack}:1 terhadap trek`, Number(contrast.thumbTrack) >= minTrack, `${contrast.state}: ${contrast.thumbTrack}:1`);
  }
}

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  if (!page) throw new Error("Jendela Electron tidak tersambung");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {}); // jendela lain boleh mencuri fokus OS (N14b-50)
  await waitFor(() => ev(`!!window.works && document.readyState === "complete"`), 30_000);
  await sleep(1500);
  for (const theme of ["light", "dark"]) {
    if (process.env.WORKS_ZOOM_ONLY) {
      await suite(theme, 1, 1.5);
      continue;
    }
    await suite(theme, 1, 1);
    await suite(theme, 1.25, 1);
    await suite(theme, 1, 1.5);
  }
} catch (error) {
  check("skrip berjalan", false, String(error?.stack ?? error));
} finally {
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} lulus`);
  electron.kill();
  process.exit(failed.length ? 1 : 0);
}
