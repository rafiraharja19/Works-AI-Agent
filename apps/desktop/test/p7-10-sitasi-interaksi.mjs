/**
 * Uji interaksi 14b 7.10 (sitasi `.cite` + kartu Sources) di Electron nyata lewat CDP, terang dan gelap, lebar 1280 dan 1712. Data seed SEMENTARA.
 * Hanya `POST /api/chat/stream` yang diganti stream terkendali di halaman (frame dikirim dari skrip); sisanya backend sungguhan.
 *
 *   node test/p7-10-sitasi-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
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

const dataDir = mkdtempSync(join(tmpdir(), "works-710-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(repoRoot, "docs", "status", "uji-14b", "p7-10");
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
const shot = async (name) => writeFileSync(join(outDir, `p7-10-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(keyName, { code = keyName, vk = 0, text, ctrl = false, shift = false } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}

async function installMock() {
  await ev(`(() => {
    if (window.__mocked) return;
    window.__mocked = true;
    window.__sent = 0; window.__todoFetches = 0; window.__ctl = null;
    const realFetch = window.fetch.bind(window);
    window.fetch = (input, init) => {
      const url = typeof input === "string" ? input : input.url;
      if (/\\/todo(\\?|$)/.test(url)) window.__todoFetches++;
      if (!url.endsWith("/api/chat/stream")) return realFetch(input, init);
      window.__sent++;
      const enc = new TextEncoder();
      const body = new ReadableStream({ start(c) { window.__ctl = c; c.enqueue(enc.encode("data: " + JSON.stringify({ type: "status", stage: "thinking", conversation_id: null }) + "\\n\\n")); } });
      return Promise.resolve(new Response(body, { status: 200, headers: { "Content-Type": "text/event-stream" } }));
    };
    window.__push = (frame) => window.__ctl.enqueue(new TextEncoder().encode("data: " + JSON.stringify(frame) + "\\n\\n"));
  })()`);
}
/** Menunggu stream tiruan terpasang (controller ada) sebelum mengirim frame; tanpa jeda tetap. */
const push = async (frame) => {
  if (!(await waitFor(() => ev(`!!window.__ctl`), 20_000))) throw new Error(`stream tiruan tidak terpasang (window.__ctl null) untuk frame ${frame.type}`);
  return ev(`window.__push(${JSON.stringify(frame)})`);
};

/** #/chat memulihkan percakapan terakhir (seed punya kartu tanya terbuka yang mengunci composer): mulai percakapan baru (Ctrl+Shift+O). */
async function newChat() {
  for (let i = 0; i < 3; i++) {
    await key("O", { ctrl: true, shift: true, code: "KeyO", vk: 79 });
    await sleep(700);
    if (await ev(`!document.querySelector("[data-chat-column] [id^=msg-]")`)) return;
  }
}


const SRC = (n, domain, title, tier) => ({ title, url: `https://${domain}/a${n}`, domain, snippet: "", favicon: "", n, source_tier: tier });
const SOURCES = [SRC(1, "bps.go.id", "Penjualan eceran September 2026", "official"), SRC(2, "kontan.co.id", "Konsumsi rumah tangga jelang akhir tahun", "credible"), SRC(3, "katadata.co.id", "Indeks keyakinan konsumen Q3", "credible"), SRC(4, "reuters.com", "Food prices pressure ASEAN shoppers", "credible"), SRC(5, "worldbank.org", "East Asia Pacific economic update", "credible")];
const ANSWER = "Retail sales rose in September [1], helped by household consumption [2]. Consumer confidence also improved [3].";

async function suite(theme, width) {
  console.log(`
== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`localStorage.setItem("works.sessionRail", "0")`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  if (!(await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`), 40_000))) throw new Error("composer tidak muncul");
  await sleep(900);
  await newChat();
  await installMock();
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 20_000);
  await click(`document.querySelector("[data-composer-input]")`);
  await page.send("Input.insertText", { text: "retail" });
  for (let tries = 0; tries < 5 && (await ev(`window.__sent`)) === 0; tries++) {
    await key("Enter", { code: "Enter", vk: 13, text: String.fromCharCode(13) });
    if (await waitFor(() => ev(`window.__sent >= 1`), 5000)) break;
    await shot(`${theme}-${width}-0-kirim`);
    await click(`document.querySelector("[data-composer-input]")`);
  }
  await push({ type: "token", text: ANSWER });
  await push({ type: "done", conversation_id: "conv-uji", message_id: "m-uji", model: null, route: null, sources: null, web_sources: SOURCES, images: null, message: ANSWER, duration_ms: 1200 });
  await ev(`window.__ctl.close()`);
  const cites = await waitFor(() => ev(`document.querySelectorAll("[data-cite]").length`), 10_000);
  check("tiga sitasi .cite tampil sebagai nomor", cites === 3, `jumlah=${cites}`);
  const css = await ev(`(() => { const c = document.querySelector("[data-cite]"); const s = getComputedStyle(c); const r = c.getBoundingClientRect(); return { h: Math.round(r.height), minW: Math.round(r.width) >= 16, text: c.textContent, radius: s.borderTopLeftRadius, align: s.verticalAlign }; })()`);
  check(".cite: tinggi 16, lebar >= 16, teks nomor, radius 4, vertical-align 2px", css.h === 16 && css.minW && css.text === "1" && css.radius === "4px" && css.align === "2px", JSON.stringify(css));
  check("rail tertutup sebelum klik", await ev(`!document.querySelector("[aria-label=Sources]")`));
  await shot(`${theme}-${width}-1-jawaban`);

  // klik sitasi 3 dengan rail tertutup
  await click(`document.querySelectorAll("[data-cite]")[2]`);
  const open = await waitFor(() => ev(`!!document.querySelector("[aria-label=Sources][data-state=open]")`), 5000);
  check("klik sitasi 3 (rail tertutup): rail dan kartu Sources terbuka", Boolean(open));
  const hl = await waitFor(() => ev(`document.querySelector("[data-source][data-active]")?.dataset.source`), 3000);
  check("baris sumber 3 disorot", hl === SOURCES[2].url, String(hl));
  await shot(`${theme}-${width}-2-klik-rail-tertutup`);
  await sleep(1900);
  check("sorotan hilang setelah 1,5 detik", await ev(`!document.querySelector("[data-source][data-active]")`));

  // tutup kartu, klik sitasi 1 dengan rail terbuka
  await click(`[...document.querySelectorAll("[aria-label=Sources] button")][0]`);
  await sleep(400);
  check("kartu Sources bisa ditutup (rail tetap terbuka)", await ev(`document.querySelector("[aria-label=Sources]")?.dataset.state === "closed"`));
  await click(`document.querySelectorAll("[data-cite]")[0]`);
  await waitFor(() => ev(`!!document.querySelector("[aria-label=Sources][data-state=open]")`), 5000);
  check("klik sitasi 1 (rail terbuka): kartu terbuka lagi dan baris 1 disorot", (await waitFor(() => ev(`document.querySelector("[data-source][data-active]")?.dataset.source`), 3000)) === SOURCES[0].url);
  await shot(`${theme}-${width}-3-klik-rail-terbuka`);
  await sleep(1900);
}

try {
  const page0 = await waitFor(async () => connectPage(port), 60_000);
  page = page0;
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await waitFor(() => ev(`document.readyState === "complete" && !!window.works`), 60_000);
  for (const theme of ["light", "dark"]) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
