/**
 * Uji interaksi 10.4 (banner "Browser is being controlled by Works" + Stop, kartu rail "Browser activity") di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712.
 * Jejak aksi = baris audit asli di DB sementara (WORKS_DATA_DIR); keadaan sesi aktif ditiru di klien (fetch /api/browser/activity), POST Stop menembus ke backend sungguhan.
 *
 *   node test/p10-4-banner-interaksi.mjs   (butuh `npm run build` di apps/ui; P104_OUT = folder screenshot)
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
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");

const dataDir = mkdtempSync(join(tmpdir(), "works-p104-"));
execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });
const dbEnv = { ...process.env, WORKS_DATA_DIR: dataDir };
execFileSync(python, ["-I", seedScript, "--data-dir", dataDir, "--demo"], { stdio: "pipe", env: dbEnv });
const agentPy = (code) => execFileSync(python, ["-I", "-c", `import sys; sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})\n${code}`], { encoding: "utf8", env: dbEnv }).trim().split("\n").pop();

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
const outDir = process.env.P104_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => {
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      await page.send("Page.bringToFront").catch(() => {});
      writeFileSync(join(outDir, `p10-4-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
      return;
    } catch (error) {
      if (attempt === 2) throw error;
      await sleep(1000);
    }
  }
};
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + Math.min(12, r.width / 2), y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}

const SECRET = "rahasia-super-123";
const CARD = `[...document.querySelectorAll("[data-session-rail] section")].find((s) => s.getAttribute("aria-label") === "Browser activity")`;
const convId = (like) => agentPy(`from store import db\nprint(db.rows("SELECT id FROM conversations WHERE title LIKE '%${like}%'")[0]["id"])`);
const kontrolId = convId("Subagen selesai");
const kosongId = agentPy(`from store import db\nprint(db.rows("SELECT id FROM conversations WHERE id != '${kontrolId}' ORDER BY created_at LIMIT 1")[0]["id"])`);

function seed() {
  agentPy(`import browser_control as bc, run_context, tools_local
bc.update_settings(enabled=True, sites=["supplier.example.com"], mode="works")
run_context._current.set(run_context.RunContext(channel="desktop", conversation_id=${JSON.stringify(kontrolId)}))
rows = [("browser_navigate", {"url": "https://supplier.example.com/path?token=${SECRET}"}), ("browser_click", {"element": "Orders"}), ("browser_type", {"element": "Search", "text": "${SECRET}"}), ("browser_press_key", {"key": "Enter"})]
for tool, args in rows:
    tools_local.audit_event("mcp_call", "allowed", "playwright-browser:" + tool, {"site": "supplier.example.com", **bc.action_detail(tool, args)})
tools_local.audit_event("mcp_call", "asked", "playwright-browser:browser_click", {"label": "Download asked", "origin": "cdn.supplier.example.com"})
tools_local.audit_event("mcp_call", "allowed", "playwright-browser:browser_navigate", {"label": "Opened page", "origin": "tracking.example.net"})`);
}

const openConv = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await sleep(1200);
};
// Sesi aktif ditiru di klien; setelah POST /api/browser/stop sesi dilaporkan tidak aktif (backend asli ikut dipanggil).
const FAKE = `(() => {
  if (window.__fakeInstalled) return;
  window.__fakeInstalled = true;
  window.__stopCalls = []; window.__stopped = false;
  const f = window.fetch.bind(window);
  window.fetch = async (u, i) => {
    const url = String(typeof u === "string" ? u : u.url);
    if (url.includes("/api/browser/stop")) { window.__stopCalls.push(url); const r = await f(u, i); window.__stopped = true; return r; }
    const r = await f(u, i);
    if (!url.includes("/api/browser/activity")) return r;
    const data = await r.json();
    const on = url.includes("conversation_id=${kontrolId}") && !window.__stopped;
    data.session = on ? { active: true, origin: "supplier.example.com", tabs: 2, actions: data.actions.length } : { active: false, origin: "", tabs: null, actions: data.actions.length };
    return new Response(JSON.stringify(data), { status: 200, headers: { "Content-Type": "application/json" } });
  };
})()`;
let fakeRegistered = false;
const installFake = async () => {
  if (fakeRegistered) return;
  fakeRegistered = true;
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: FAKE });
};

async function suite(theme, width, first) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  if (first) seed();
  await installFake();
  await openConv(kontrolId);
  await ev(`window.__stopped = false`);
  const banner = await waitFor(() => ev(`document.querySelector("[data-browser-banner]") ? document.querySelector("[data-browser-banner]").innerText : null`), 8000);
  check("banner tampil: judul, origin + jumlah tab, tombol Stop", !!banner && banner.includes("Browser is being controlled by Works") && banner.includes("supplier.example.com · 2 tabs open") && banner.includes("Stop"), JSON.stringify(banner));
  const box = await ev(`(() => { const b = document.querySelector("[data-browser-banner]"), c = document.querySelector("[data-composer-input]").getBoundingClientRect(), r = b.getBoundingClientRect(); const s = b.querySelector("button").getBoundingClientRect(); return { above: r.bottom <= c.top + 1, h: r.height, stop: s.height }; })()`);
  check("banner di atas composer, tinggi >= 44px, tombol Stop >= 28px", box.above && box.h >= 43 && box.stop >= 27, JSON.stringify(box));
  const trail = await waitFor(() => ev(`(() => { const c = ${CARD}; return c ? c.innerText : null; })()`), 8000);
  check("kartu Browser activity: 6 baris, origin, aksi, catatan tanpa isi form", !!trail && trail.includes("6 actions") && trail.includes("Clicked “Orders”") && trail.includes("Typed in “Search” field") && trail.includes("Pressed Enter") && trail.includes("Download asked") && trail.includes("tracking.example.net") && trail.includes("Form values are never recorded."), JSON.stringify(trail));
  check("isi form dan query URL tidak muncul di halaman", !(await ev(`document.body.innerText.includes(${JSON.stringify(SECRET)}) || document.body.innerText.includes("token=")`)));
  await shot(`kontrol-${tag}`);
  await click(`document.querySelector("[data-browser-banner] button")`);
  check("Stop memanggil POST /api/browser/stop", !!(await waitFor(() => ev(`window.__stopCalls.length === 1`), 4000)));
  check("banner hilang setelah Stop; jejak tetap", !!(await waitFor(() => ev(`!document.querySelector("[data-browser-banner]") && ${CARD}?.innerText.includes("6 actions")`), 8000)));

  await openConv(kosongId);
  await ev(`window.__stopped = false`);
  const empty = await waitFor(() => ev(`(() => { const c = ${CARD}; return c ? c.innerText : null; })()`), 8000);
  check("keadaan kosong: '0 actions', judul + penjelasan, tanpa banner", !!empty && empty.includes("0 actions") && empty.includes("No browser actions yet") && empty.includes("Pages Works opens") && !(await ev(`!!document.querySelector("[data-browser-banner]")`)), JSON.stringify(empty));
  await shot(`kosong-${tag}`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  let first = true;
  for (const theme of (process.env.P104_THEMES ?? "light,dark").split(",")) for (const width of [1280, 1712]) {
    await suite(theme, width, first);
    first = false;
  }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
