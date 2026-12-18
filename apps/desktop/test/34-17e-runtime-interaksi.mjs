/**
 * Uji 34.17e tahap 2: spike SSE serentak (1/2/4/6/8 aliran ke satu host dari renderer Electron) + regresi chat biasa
 * (buka dan pindah percakapan, composer ada) terang dan gelap. Data seed SEMENTARA. Satu jendela, berurutan.
 *
 *   node test/34-17e-runtime-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { createServer } from "node:http";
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

const dataDir = mkdtempSync(join(tmpdir(), "works-3417e-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.C3417E_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `34-17e-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  return true;
}

// Server SSE palsu di 127.0.0.1 (origin lain dari app://works, seperti backend): tiap aliran mengirim tik 150 ms selama 2,5 dtk.
const sse = createServer((req, res) => {
  res.writeHead(200, { "content-type": "text/event-stream", "access-control-allow-origin": "*", "cache-control": "no-cache" });
  let ticks = 0;
  const timer = setInterval(() => {
    res.write(`data: ${JSON.stringify({ tick: ++ticks })}\n\n`);
    if (ticks >= 16) {
      clearInterval(timer);
      res.end();
    }
  }, 150);
  req.on("close", () => clearInterval(timer));
});
await new Promise((resolve) => sse.listen(0, "127.0.0.1", resolve));
const ssePort = sse.address().port;

/** Buka `count` aliran fetch serentak; ukur berapa yang menerima byte pertama < 1 dtk dan berapa yang selesai penuh. */
function spike(count) {
  return ev(`(async () => {
    const t0 = performance.now();
    const results = await Promise.all(Array.from({ length: ${count} }, async (_, i) => {
      const response = await fetch("http://127.0.0.1:${ssePort}/s" + i);
      const reader = response.body.getReader();
      let firstAt = null;
      let bytes = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        if (firstAt === null) firstAt = performance.now() - t0;
        bytes += value.length;
      }
      return { firstAt, bytes, doneAt: performance.now() - t0 };
    }));
    return results;
  })()`);
}

async function suite(theme) {
  console.log(`\n== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 40_000);
  await sleep(800);
  check(`tema ${theme} dipakai`, (await ev(`document.documentElement.dataset.theme`)) === theme);
  for (const title of ["ASCII diagram", "Perf · 300"]) {
    const row = `[...document.querySelectorAll("[data-sidebar-recents] button")].find((b) => b.innerText.includes(${JSON.stringify(title)}))`;
    check(`buka percakapan ${title}`, await waitFor(() => click(row), 20_000));
    check(`pesan tampil: ${title}`, !!(await waitFor(() => ev(`document.querySelectorAll("[data-chat-viewport]").length >= 2`), 30_000)));
    check(`composer ada: ${title}`, !!(await ev(`!!document.querySelector("[data-composer-input]")`)));
    await shot(`${theme}-${title.startsWith("ASCII") ? "ascii" : "perf"}`);
  }
  check(`tanpa error halaman (${theme})`, (await ev(`window.__errs?.length ?? 0`)) === 0, JSON.stringify(await ev(`window.__errs ?? []`)));
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Page.setBypassCSP", { enabled: true }); // hanya uji: CSP aplikasi membatasi connect-src ke backend; server SSE palsu ada di port lain
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Page.reload"); // bypass CSP berlaku setelah navigasi
  await sleep(1500);
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(window.__errs = [], addEventListener("error", (e) => window.__errs.push(String(e.message))), addEventListener("unhandledrejection", (e) => window.__errs.push(String(e.reason))))`);

  console.log("\n== spike SSE serentak ==");
  for (const count of [1, 2, 4, 6, 8]) {
    const r = await spike(count);
    const firstMax = Math.max(...r.map((x) => x.firstAt));
    const doneMax = Math.max(...r.map((x) => x.doneAt));
    const full = r.every((x) => x.bytes > 0);
    console.log(`  ${count} aliran: byte pertama paling lambat ${firstMax.toFixed(0)} ms, semua selesai ${doneMax.toFixed(0)} ms`);
    // Batas 4 harus muat di bawah batas 6 koneksi per host Chromium: semua aliran 1-6 mulai < 1 dtk.
    if (count <= 6) check(`${count} aliran serentak mulai < 1 dtk`, full && firstMax < 1000, `${firstMax.toFixed(0)} ms`);
    else check(`${count} aliran: aliran ke-7+ mengantre sampai ada slot (informasi)`, true, `byte pertama paling lambat ${firstMax.toFixed(0)} ms`);
  }

  for (const theme of (process.env.C3417E_THEMES ?? "light,dark").split(",")) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  sse.close();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
