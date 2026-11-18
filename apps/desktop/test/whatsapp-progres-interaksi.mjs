/**
 * Uji interaksi 14c-7b (AS-38) di Electron nyata lewat CDP, terang dan gelap, lebar 1280: kartu WhatsApp di pane Remote (Settings),
 * kontrol "Progress updates" (bawaan Detailed), ganti ke Summary dan Off, nilai tetap setelah muat ulang; header, badge Inbox, dan sidebar normal.
 * Data SEMENTARA, tanpa nomor/token dan tanpa panggilan ke WhatsApp.
 *
 *   node test/whatsapp-progres-interaksi.mjs     (butuh `npm run build` di apps/ui; BUKTI_DIR = folder tangkapan layar)
 */
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const outDir = process.env.BUKTI_DIR ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });

const dataDir = mkdtempSync(join(tmpdir(), "works-waprog-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log("  " + (ok ? "OK   " : "GAGAL") + " " + name + (detail ? " — " + detail : ""));
};
let page;
async function waitFor(fn, timeout = 20_000, step = 150) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(step);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const reveal = () => ev("(() => { const g = ([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === 'WhatsApp'))?.querySelector('[role=radiogroup][aria-label*=Progress]'); const p = ([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === 'WhatsApp'))?.querySelector('[data-testid=whatsapp-progress-preview]') || g?.closest('[class*=row],div'); (p || g)?.scrollIntoView({ block: 'center' }); return !!g; })()");
const shot = async (name) => { await reveal(); await sleep(400); await shotRaw(name); };
const shotRaw = async (name) => writeFileSync(join(outDir, (process.env.BUKTI_PREFIX ?? "14c-7b") + "-1280-" + name + ".png"), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(keyName, { ctrl = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function click(selectorExpr) {
  const rect = await ev("(() => { const el = " + selectorExpr + "; if (!el) return null; el.scrollIntoView?.({ block: 'nearest' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()");
  if (!rect) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: rect.x, y: rect.y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: rect.x, y: rect.y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: rect.x, y: rect.y, button: "left", buttons: 0, clickCount: 1 });
  return true;
}
const buttonByText = (re) => "[...document.querySelectorAll('button')].find((b) => " + re + ".test((b.innerText || '') + ' ' + (b.getAttribute('aria-label') || '')))";
const radio = (name) => "[...(([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === 'WhatsApp'))?.querySelectorAll('[role=radiogroup][aria-label*=Progress] [role=radio]') ?? [])].find((r) => r.getAttribute('aria-label') === " + JSON.stringify(name) + " || r.textContent.trim() === " + JSON.stringify(name) + ")";
const level = () => ev("(() => { const r = [...(([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === 'WhatsApp'))?.querySelectorAll('[role=radiogroup][aria-label*=Progress] [role=radio]') ?? [])].find((x) => x.getAttribute('aria-checked') === 'true'); return r ? r.textContent.trim() : null; })()");
const shellState = () => ev(`(() => {
  const badge = document.querySelector('[aria-label$=" waiting"]');
  return {
    waiting: !!document.querySelector('[data-run-status="waiting"]') || /Waiting for you/.test(document.body.innerText),
    dot: !!document.querySelector('[class*="group/history-row"] [class*="bg-warning"]'),
    inbox: ((badge?.getAttribute('aria-label') || '').match(/[0-9]+/) || ['0'])[0],
    sidebar: !!document.querySelector('nav, aside, [data-sidebar]'),
  };
})()`);
const shellOk = (x) => !x.waiting && !x.dot && x.inbox === "0" && x.sidebar;
const open = async () => {
  await ev("location.hash = '#/settings?section=remote'");
  await page.send("Page.reload");
  await waitFor(() => ev("!!([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === 'WhatsApp'))?.querySelector('[role=radiogroup][aria-label*=Progress]')"), 30_000);
  await sleep(500);
};
async function suite(theme) {
  console.log("\n== tema " + theme + " ==");
  await ev("(localStorage.setItem('works.theme', " + JSON.stringify(theme) + "), window.works.desktop.setTheme(" + JSON.stringify(theme) + "))");
  await open();
  check("kartu WhatsApp dan kontrol Progress updates tampil", await ev("!!([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === 'WhatsApp')) && /One message that updates while Works works. Removed when the answer arrives./.test(document.body.innerText)"));
  check("kartu WhatsApp berada di bawah kartu Remote access (urutan mockup)", await ev("(() => { const w = [...document.querySelectorAll('section')]; const a = w.findIndex((e) => e.querySelector('h2')?.textContent.trim() === 'WhatsApp'); const r = w.findIndex((e) => /^Remote access/.test(e.querySelector('h2')?.textContent.trim() || '')); return a > r && r >= 0; })()"));
  check("bawaan Detailed (atau nilai dari proses sebelumnya) tampil terpilih", ["Detailed", "Summary", "Off"].includes(await level()), String(await level()));
  await click(radio("Detailed"));
  await sleep(700);
  check("Detailed: pratinjau gelembung tampil", await ev("!!([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === 'WhatsApp'))?.querySelector('[data-testid=whatsapp-progress-preview]') && /Search src/.test(([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === 'WhatsApp'))?.querySelector('[data-testid=whatsapp-progress-preview]').innerText)"));
  await shot(theme + "-1-detailed");
  const before = await shellState();
  check("sebelum muat ulang: header tanpa Waiting, titik hilang, badge Inbox 0, sidebar ada", shellOk(before), JSON.stringify(before));
  await click(radio("Summary"));
  await waitFor(() => ev("/Progress updates saved|saved/i.test(document.body.innerText)"), 5_000);
  await sleep(1200);
  check("Summary terpilih dan pratinjau berganti", (await level()) === "Summary" && (await ev("/2 steps done/.test(([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === 'WhatsApp'))?.querySelector('[data-testid=whatsapp-progress-preview]')?.innerText || '')")));
  await shot(theme + "-2-summary");
  await click(radio("Off"));
  await sleep(1500);
  check("Off terpilih, pratinjau hilang, catatan 'No progress message' tampil", (await level()) === "Off" && (await ev("!([...document.querySelectorAll('section')].find((s) => s.querySelector('h2')?.textContent.trim() === 'WhatsApp'))?.querySelector('[data-testid=whatsapp-progress-preview]') && /No progress message/.test(document.body.innerText)")));
  await shot(theme + "-3-off");
  await open();
  check("setelah muat ulang: Off tetap tersimpan", (await level()) === "Off", String(await level()));
  const after = await shellState();
  check("sesudah muat ulang: header tanpa Waiting, titik hilang, badge Inbox 0, sidebar ada", shellOk(after), JSON.stringify(after));
  await click(radio("Detailed"));
  await sleep(1500);
  await open();
  check("Detailed dipulihkan dan tetap setelah muat ulang", (await level()) === "Detailed", String(await level()));
  await shot(theme + "-4-detailed-reload");
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await suite("dark");
  await suite("light");
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log("\n" + (results.length - failed.length) + "/" + results.length + " lulus");
for (const item of failed) console.log("  GAGAL: " + item.name + " " + item.detail);
process.exit(failed.length ? 1 : 0);
