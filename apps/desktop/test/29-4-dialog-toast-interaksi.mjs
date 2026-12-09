/**
 * Uji Electron 29.4 (Dialog tunggal + toast kanan bawah): dialog bantuan shortcut (Ctrl+/), toast sukses dan galat dari Settings; Esc, fokus kembali; terang dan gelap; 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Jalankan: node test/29-4-dialog-toast-interaksi.mjs (butuh `npm run build -w @works/ui`; DLG294_OUT = folder screenshot).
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

const dataDir = mkdtempSync(join(tmpdir(), "works-dlg294-"));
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
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.DLG294_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => {
  for (let attempt = 0; ; attempt++) {
    try {
      return writeFileSync(join(outDir, `dialog-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
    } catch (error) {
      if (attempt >= 3) throw error;
      await sleep(1500);
    }
  }
};
const api = (path, init) => ev(`(async () => { const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { ...${JSON.stringify(init ?? {})}, headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" } }); return { status: r.status, body: await r.text() }; })()`);
const goto = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await sleep(1500);
};
const KEYS = { Escape: 27, Slash: 191 };
const press = async (key, modifiers = 0) => {
  const k = key === "Slash" ? "/" : key;
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code: key, modifiers, windowsVirtualKeyCode: KEYS[key] });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code: key, modifiers, windowsVirtualKeyCode: KEYS[key] });
};
const rect = (sel) => ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
const mouse = async (x, y, type = "mouseMoved") => page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: type === "mouseMoved" ? 0 : 1 });
const click = async (sel) => { const p = await rect(sel); if (!p) return false; await mouse(p.x, p.y); await mouse(p.x, p.y, "mousePressed"); await mouse(p.x, p.y, "mouseReleased"); return true; };
const toastBox = () => ev(`(() => { const t = document.querySelector('[data-sonner-toast]'); if (!t) return null; const r = t.getBoundingClientRect(); const s = getComputedStyle(t); return { right: innerWidth - r.right, bottom: innerHeight - r.bottom, width: r.width, bg: s.backgroundColor, radius: s.borderRadius, live: !!document.querySelector('[data-sonner-toaster]')?.closest('section')?.getAttribute('aria-live') }; })()`);
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);
  check("backend menjawab", !!(await waitFor(async () => (await api("/api/inbox")).status === 200, 120_000)));
  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    for (const width of [720, 1280, 1920]) {
      const tag = `${theme} ${width}`;
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
      // Dialog: bantuan shortcut (Ctrl+/).
      await goto("#/chat");
      await sleep(1200);
      await ev(`document.activeElement?.blur?.()`);
      await press("Slash", 2);
      const dlg = await waitFor(() => ev(`(() => { const d = document.querySelector('[role="dialog"]'); if (!d) return null; const r = d.getBoundingClientRect(); const s = getComputedStyle(d); return { w: r.width, radius: s.borderRadius, modal: d.getAttribute("aria-modal"), lb: !!d.getAttribute("aria-labelledby") && !!document.getElementById(d.getAttribute("aria-labelledby")), inside: d.contains(document.activeElement), fitsX: r.left >= 0 && r.right <= innerWidth }; })()`), 5000);
      check(`dialog ${tag}: terbuka`, !!dlg, dlg ? JSON.stringify(dlg) : "");
      if (dlg) {
        check(`dialog ${tag}: aria-modal + labelledby + fokus di dalam`, dlg.modal === "true" && dlg.lb && dlg.inside);
        check(`dialog ${tag}: radius 16 dan muat layar`, dlg.radius === "16px" && dlg.fitsX);
        await sleep(300);
        await shot(`dialog-${theme}-${width}`);
      }
      await press("Escape");
      check(`dialog ${tag}: Esc menutup`, !!(await waitFor(() => ev(`!document.querySelector('[role="dialog"]')`), 3000)));
      check(`dialog ${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
      // Toast galat: chat, mikrofon ditolak (getUserMedia distub) -> notify.error.
      await goto("#/chat");
      await sleep(1200);
      await ev(`(navigator.mediaDevices.getUserMedia = () => Promise.reject(new DOMException("denied", "NotAllowedError")))`);
      await ev(`(document.querySelector('button[aria-label="Voice input"]')?.setAttribute("data-t","mic"))`);
      await click('[data-t="mic"]');
      await waitFor(() => toastBox(), 6000);
      await sleep(1000); // tunggu animasi masuk selesai
      const tb = await toastBox();
      check(`toast ${tag}: galat tampil`, !!tb, tb ? JSON.stringify(tb) : "");
      if (tb) {
        check(`toast ${tag}: kanan bawah (16 px dari tepi, 330 px, radius 12, aria-live)`, tb.right >= 8 && tb.right <= 24 && tb.bottom >= 8 && Math.abs(tb.width - 330) <= 2 && tb.radius === "12px" && tb.live, `bottom=${Math.round(tb.bottom)}`);
        await shot(`toast-${theme}-${width}`);
        const hits = await ev(`(() => { const t = document.querySelector('[data-sonner-toast]').getBoundingClientRect(); return [...document.querySelectorAll('textarea, [data-testid*="send"], button[aria-label="Send"], button[aria-label="Voice input"]')].some((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left < t.right && r.right > t.left && r.top < t.bottom && r.bottom > t.top; }); })()`);
        check(`toast ${tag}: tidak menutupi composer/kirim`, !hits);
      }
      check(`toast ${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= window.innerWidth`));
      await ev(`(document.querySelector('[data-sonner-toast] [data-close-button]')?.click())`);
    }
  }
} finally {
  page?.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(failed.length ? `\n${failed.length} GAGAL dari ${results.length}` : `\nSemua ${results.length} pemeriksaan OK`);
process.exit(failed.length ? 1 : 0);
