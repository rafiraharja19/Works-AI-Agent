/**
 * Uji L5.6 (WebAppFrame UI): Electron nyata lewat CDP, percakapan seed "W5 Web-app"; terang+gelap.
 * Memeriksa: placeholder -> iframe, widget interaktif (klik tombol di dalam iframe lewat input CDP), baris izin, batas waktu muat
 * (peristiwa load iframe dicegat) -> galat + Retry / Open in panel, dan `fetch` keluar dari widget gagal.
 * Data SEMENTARA (WORKS_DATA_DIR), tanpa DB nyata. Env: L56_OUT (folder PNG), L56_UI_DIR (dist yang dimuat).
 *   node test/l5-6-webapp-interaksi.mjs   (butuh vite build di apps/ui)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-l56-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.L56_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const outDir = process.env.L56_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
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
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const click = async (x, y) => {
  for (const type of ["mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
};

const CARD = (title) => `(() => {
  const block = [...document.querySelectorAll("[data-chat-column] *")].find((e) => e.children.length === 0 && e.textContent.trim() === ${JSON.stringify(title)});
  return block;
})()`;
/** Posisi iframe berjudul `title` (setelah digulir ke tengah layar). */
const frameRect = (title) => ev(`(async () => {
  const f = document.querySelector('iframe[title=${JSON.stringify(title)}]');
  if (!f) return null;
  f.scrollIntoView({ block: "center" });
  await new Promise((r) => setTimeout(r, 400));
  const r = f.getBoundingClientRect();
  return { x: r.x, y: r.y, w: r.width, h: r.height };
})()`);

async function openConversation() {
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title.includes("W5"))?.id; })()`);
  if (!id) throw new Error("percakapan W5 tidak ditemukan");
  await ev(`location.hash = "#/chat?c=${id}"`);
  await sleep(1500);
  return id;
}

async function pass(theme) {
  const t = theme === "terang" ? "light" : "dark";
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(t)}), window.works.desktop.setTheme(${JSON.stringify(t)}), location.hash = "#/inbox")`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
  await sleep(1200);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 900, deviceScaleFactor: 1, mobile: false });
  const id = await openConversation();

  // 1. Widget interaktif jalan: klik tombol "Hitung" di dalam iframe (koordinat dari CDP, bukan DOM iframe).
  const toFirstCard = () => ev(`[...document.querySelectorAll("[data-chat-column] *")].find((e) => e.children.length === 0 && e.textContent.trim() === "Kalkulator mini")?.scrollIntoView({ block: "center" })`);
  for (let i = 0; i < 3 && !(await (toFirstCard(), waitFor(() => ev(`!!document.querySelector('iframe[title="Kalkulator mini"]')`), 12_000))); i++) {
    console.log("  (iframe belum ada, buka ulang percakapan)", await ev(`location.hash + " | " + document.body.innerText.slice(0, 120)`));
    await ev(`location.hash = "#/inbox"`);
    await sleep(500);
    await ev(`location.hash = "#/chat?c=${id}"`);
  }
  await sleep(1500);
  const rect = await frameRect("Kalkulator mini");
  check(`${theme}: iframe widget ter-mount dengan sandbox allow-scripts saja`, !!rect && (await ev(`document.querySelector('iframe[title="Kalkulator mini"]').getAttribute("sandbox")`)) === "allow-scripts", JSON.stringify(rect));
  await shot(`l5-6-${theme}-1-widget-sebelum-klik`);
  // tombol "Hitung" ada di baris input; pindai baris lewat beberapa titik y sampai hasil "5" tampak lewat tangkapan akurat tidak mungkin, jadi klik titik yang diketahui dari markup seed.
  await click(rect.x + 414, rect.y + 89);
  await sleep(600);
  await shot(`l5-6-${theme}-2-widget-sesudah-klik`);

  // 2. Baris izin saran pesan + Allow.
  const perm = await ev(`(() => { const txt = [...document.querySelectorAll("[data-chat-column] *")].filter((e) => /can suggest messages/.test(e.textContent) && e.children.length === 1); return txt.length; })()`);
  check(`${theme}: baris izin "This app can suggest messages · Allow" tampil`, perm > 0, String(perm));
  const allow = await ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Allow"); if (!b) return false; b.scrollIntoView({ block: "center" }); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await sleep(300);
  const a2 = await ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Allow"); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await click(a2.x, a2.y);
  await sleep(400);
  check(`${theme}: Allow -> Allowed (dan nonaktif)`, await ev(`!![...document.querySelectorAll("button")].find((x) => x.textContent.trim() === "Allowed" && x.disabled)`), JSON.stringify(allow));
  await shot(`l5-6-${theme}-3-izin`);

  // 3. fetch keluar dari widget gagal (dokumen frame nyata + CSP-nya; widget probe mengabari induk).
  const probe = `<script>
    const out = {};
    Promise.allSettled([
      fetch("https://example.com/").then(() => "terkirim", (e) => "gagal:" + e.name),
      fetch("app://works/api/health").then(() => "terkirim", (e) => "gagal:" + e.name),
    ]).then((r) => { out.fetch = r.map((x) => x.value ?? x.reason); try { void parent.document.title; out.parent = "terbaca"; } catch (e) { out.parent = "ditolak"; } parent.postMessage({ source: "__l56_probe__", out }, "*"); });
  <\/script>`;
  const probeOut = await ev(`new Promise((resolve) => {
    const f = document.createElement("iframe");
    f.setAttribute("sandbox", "allow-scripts");
    f.src = new URL("webapp-frame.html", document.baseURI).href;
    f.style.cssText = "position:fixed;left:0;bottom:0;width:10px;height:10px;opacity:0";
    const timer = setTimeout(() => resolve({ timeout: true }), 8000);
    window.addEventListener("message", (e) => {
      if (e.source !== f.contentWindow) return;
      if (e.data?.source === "__works_webapp_ready__") f.contentWindow.postMessage({ source: "__works_webapp_html__", html: ${JSON.stringify(probe)} }, "*");
      if (e.data?.source === "__l56_probe__") { clearTimeout(timer); f.remove(); resolve(e.data.out); }
    });
    document.body.appendChild(f);
  })`);
  check(`${theme}: fetch keluar dan fetch ke backend dari widget gagal, parent.document ditolak`, Array.isArray(probeOut?.fetch) && probeOut.fetch.every((x) => String(x).startsWith("gagal")) && probeOut.parent === "ditolak", JSON.stringify(probeOut));

  // 4. Batas waktu muat (kartu pertama saja): cegat load iframe di fase tangkap (skema app:// tak terjangkau Fetch.enable); React tak pernah melihat load.
  await ev(`window.__swallowLoad = (e) => { if (e.target instanceof HTMLIFrameElement) e.stopPropagation(); }; document.addEventListener("load", window.__swallowLoad, true)`);
  await ev(`location.hash = "#/inbox"`);
  await sleep(500);
  await ev(`location.hash = "#/chat?c=${id}"`);
  await sleep(800);
  const boxReady = await waitFor(async () => { await toFirstCard(); return ev(`(() => { const f = document.querySelector('iframe[title="Kalkulator mini"]'); if (!f) return false; f.parentElement.setAttribute("data-l56", "1"); return true; })()`); }, 20_000);
  const alert = boxReady && (await waitFor(() => ev(`!!document.querySelector("[data-l56] [role=alert]")`), 25_000));
  if (!alert) console.log("  debug:", await ev(`JSON.stringify({ alerts: document.querySelectorAll("[role=alert]").length, box: document.querySelector("[data-l56]")?.innerHTML.slice(0, 300), frames: [...document.querySelectorAll("iframe")].map((f) => f.title) })`));
  check(`${theme}: setelah batas waktu muncul galat dengan Retry dan Open in panel`, !!alert && (await ev(`(() => { const a = document.querySelector("[data-l56] [role=alert]"); const names = [...a.querySelectorAll("button")].map((b) => b.textContent.trim()); return a.textContent.includes("took too long") && names.includes("Retry") && names.includes("Open in panel"); })()`)));
  await ev(`document.querySelector("[data-l56]")?.scrollIntoView({ block: "center" })`);
  await sleep(300);
  await shot(`l5-6-${theme}-4-batas-waktu`);
  await ev(`document.removeEventListener("load", window.__swallowLoad, true)`);
  const retry = await ev(`(() => { const b = [...document.querySelectorAll('[data-l56] [role=alert] button')].find((x) => x.textContent.trim() === "Retry"); const r = b.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; })()`);
  await click(retry.x, retry.y);
  await sleep(2500);
  await shot(`l5-6-${theme}-5-retry`);
  check(`${theme}: Retry menghapus galat dan memuat ulang iframe kartu itu`, await ev(`(() => { const box = document.querySelector("[data-l56]"); return !!box && !box.querySelector("[role=alert]") && !!box.querySelector("iframe"); })()`));
  await page.send("Emulation.clearDeviceMetricsOverride");
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await pass("terang");
  await pass("gelap");
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  try { page?.close?.(); } catch {}
  electron.kill();
  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} lulus`);
  for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
  process.exit(failed.length ? 1 : 0);
}
