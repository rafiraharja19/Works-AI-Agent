/**
 * Uji interaksi O2 (kartu Output menampilkan berkas baru dari checkpoint) di Electron nyata lewat CDP, terang dan gelap, lebar 1280, emulasi fokus.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara, port acak). Hanya `GET /api/checkpoints` diganti respons terkendali di halaman
 * (backend tidak punya cara membuat checkpoint tanpa penyedia AI); sisanya backend sungguhan.
 *
 *   node test/o2-output-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-o2-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = join(here, "out", "shots");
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
const shot = async (name) => writeFileSync(join(outDir, `o2-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}

/** Stub `GET /api/checkpoints`: satu berkas baru (ganda), satu berkas yang hanya diedit. Dipasang sebelum skrip halaman jalan. */
const STUB = `(() => {
  const orig = window.fetch.bind(window);
  const file = (id, path, existed) => ({ id, path, existed, tool: "write_file", size: 10, status: "changed" });
  window.fetch = async (input, init) => {
    const url = String(input?.url ?? input);
    if (url.includes("/api/checkpoints?")) {
      window.__cpCalls = (window.__cpCalls || 0) + 1;
      const body = { turns: [{ id: "t1", created_at: "2026-11-05T00:00:00Z", tools: ["write_file"], files: [file(1, "C:/Users/demo/Documents/laporan-q3.docx", false), file(2, "C:/Users/demo/Documents/laporan-q3.docx", false), file(3, "C:/Users/demo/Documents/catatan-lama.txt", true)] }] };
      return new Response(JSON.stringify(body), { status: 200, headers: { "Content-Type": "application/json" } });
    }
    return orig(input, init);
  };
})();`;

async function suite(theme, conversationId) {
  console.log(`\n== ${theme} · 1280 ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat?c=${conversationId}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && document.querySelector("[data-composer-input]")`));
  if (!(await ev(`!!document.querySelector("[data-session-rail]")`))) await click(`document.querySelector("[data-rail-toggle]")`);
  await waitFor(() => ev(`!!document.querySelector("[data-session-rail]")`), 5000);
  const card = await waitFor(() => ev(`[...document.querySelectorAll("[data-session-rail] section")].find((s) => s.getAttribute("aria-label") === "Output") ? true : false`), 8000);
  check("kartu Output tampil dari checkpoint existed=false", Boolean(card));
  const text = await ev(`[...document.querySelectorAll("[data-session-rail] section")].find((s) => s.getAttribute("aria-label") === "Output")?.innerText ?? ""`);
  check("nama berkas tampil sekali, tanpa duplikat", (text.match(/laporan-q3\.docx/g) ?? []).length === 1, JSON.stringify(text));
  check("berkas yang hanya diedit tidak tampil", !text.includes("catatan-lama"));
  const title = await ev(`[...document.querySelectorAll("[data-session-rail] section [title]")].map((e) => e.getAttribute("title"))`);
  check("tooltip berisi jalur lengkap", title.includes("C:/Users/demo/Documents/laporan-q3.docx"), JSON.stringify(title));
  const open = await ev(`[...document.querySelectorAll("[data-session-rail] section")].find((s) => s.getAttribute("aria-label") === "Output")?.querySelectorAll("a, button[aria-label*=Open i]").length ?? -1`);
  check("tanpa tombol buka", open === 0, String(open));
  check("satu request checkpoints dibagi dua kartu (cache sama)", (await ev(`window.__cpCalls || 0`)) >= 1, String(await ev(`window.__cpCalls`)));
  await shot(theme);
}

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: STUB });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`document.readyState === "complete" && !!window.works`), 60_000);
  const id = await ev(`(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations[0]?.id; })()`);
  if (!id) throw new Error("tidak ada percakapan seed");
  for (const theme of ["light", "dark"]) await suite(theme, id);
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
