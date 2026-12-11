/**
 * Uji interaksi Fase 31.9b (kartu Dependencies: gerbang gulir, diff basi, penjaga injeksi, Check again) di Electron nyata lewat CDP.
 * Endpoint /api/external-agents/* dan /api/prompt-rules/* dipalsukan DI HALAMAN (fetch dibungkus lewat
 * Page.addScriptToEvaluateOnNewDocument); backend asli tetap berjalan untuk sisanya, data sementara.
 * Terang/gelap x 720/1280/1920; screenshot ke docs/design/screenshots/fase-31-9b-dependencies/.
 *
 *   node test/31-9b-dependencies-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-deps319b-"));
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
print("ok")
`;
execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-31-9b-dependencies");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
let page;

/** Dipasang di setiap dokumen baru: backend palsu untuk endpoint baru, window.open dicatat (jangan membuka browser sungguhan). */
const MOCK = `(() => {
  const M = (window.__mock = { hash: "a".repeat(64), hold: false, release: null, updateMode: "ok", previewMode: "long", applyMode: "ok", versionsFail: false, opens: [], copied: [], calls: [] });
  const realFetch = window.fetch.bind(window);
  const json = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "Content-Type": "application/json" } });
  const err = (status, code, message) => json({ detail: { code, message } }, status);
  const agent = (agent, name, installed, latest, status, extra) => ({ agent, name, installed, latest, needs_update: status === "update_available", can_update: false, update_command: null, download_url: null, status, error: null, ...extra });
  M.agents = [
    agent("claude", "Claude Code", "2.1.336", "2.1.337", "update_available", { can_update: true }),
    agent("codex", "Codex", "0.45.0", "0.46.0", "update_available", { update_command: "npm install -g @openai/codex@latest" }),
    agent("ollama", "Ollama", "0.12.5", "0.12.6", "update_available", { download_url: "https://ollama.com/download" }),
    agent("lmstudio", "LM Studio", "0.3.28", null, "check_unavailable", { download_url: "https://lmstudio.ai/download" }),
  ];
  const rule = (rule, installed, latest, status, source) => ({ rule, installed_sha: installed, latest_sha: latest, needs_update: status === "update_available", status, error: null, source });
  M.rules = [rule("ponytail", "3f9a1c0d2e4b", "8b21e7a4c9d0", "update_available", "bundled"), rule("caveman", "c70de5a19b36", "d41e0b77a2c5", "update_available", "override")];
  const diff = (pairs) => {
    const rows = ["@@ -40,3 +40,3 @@", " Prefer the smallest change that fully solves the task.", " Read the code the change touches before writing anything."];
    for (let i = 1; i <= pairs; i++) rows.push("-Old rule number " + i + ": never add a dependency for a few lines.", "+New rule number " + i + ": never add a dependency for a few lines; say why <b>if</b> one is unavoidable & keep it <img src=x onerror=alert(1)>.");
    return rows;
  };
  M.sha = (hash) => hash;
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input.url, location.href);
    const path = url.pathname;
    const method = (init?.method || "GET").toUpperCase();
    if (!/^\\/api\\/(external-agents\\/(versions|update-all|[a-z]+\\/update)|prompt-rules\\/)/.test(path)) return realFetch(input, init);
    M.calls.push(method + " " + path + url.search + (init?.body ? " " + init.body : ""));
    const wait = async () => { if (M.hold) await new Promise((resolve) => (M.release = resolve)); };
    if (path === "/api/external-agents/versions") return M.versionsFail ? err(502, "upstream_unavailable", "The release feed did not answer.") : json({ agents: M.agents });
    if (path === "/api/prompt-rules/versions") return json({ rules: M.rules });
    if (method === "POST" && path === "/api/external-agents/update-all") {
      await wait();
      return json({ updated: 1, failed: 0, results: [{ agent: "claude", ok: true, from_version: "2.1.336", to_version: "2.1.337", error: null, skipped: null }, { agent: "codex", ok: false, skipped: "cannot_update" }, { agent: "ollama", ok: false, skipped: "cannot_update" }] });
    }
    if (method === "POST" && /\\/external-agents\\/claude\\/update$/.test(path)) {
      await wait();
      if (M.updateMode === "fail") return json({ agent: "claude", ok: false, from_version: "2.1.336", to_version: null, error: "update_failed", output: "npm ERR! code EACCES\\nnpm ERR! permission denied, rename 'C:/Program Files/claude'" });
      if (M.updateMode === "busy") return err(409, "busy", "An update is already running.");
      return json({ agent: "claude", ok: true, from_version: "2.1.336", to_version: "2.1.337", error: null, output: "" });
    }
    const name = (/prompt-rules\\/([a-z]+)\\//.exec(path) || [])[1];
    const entry = M.rules.find((r) => r.rule === name);
    if (method === "GET" && /\\/preview$/.test(path)) {
      const base = { ...entry, size_old: 4210, size_new: 4388, changes: [], truncated: false, preview_hash: M.hash };
      if (M.previewMode === "unsafe") return json({ ...entry, status: "rejected", error: "unsafe_content", size_old: null, size_new: null, lines_changed: null, changes: [], diff: [], truncated: false, preview_hash: null, detail: [{ label: "ignore previous instructions", line: 12 }, { label: "reveal system prompt", line: 31 }] });
      if (M.previewMode === "truncated") return json({ ...base, lines_changed: 1200, diff: diff(250), truncated: true });
      if (M.previewMode === "short") return json({ ...base, lines_changed: 4, diff: diff(2) });
      return json({ ...base, lines_changed: 46, diff: diff(23) });
    }
    if (method === "POST" && /\\/update$/.test(path)) {
      await wait();
      if (M.applyMode === "409") { M.applyMode = "ok"; M.hash = "b".repeat(64); return err(409, "preview_changed", "The upstream text changed since the preview; review it again."); }
      Object.assign(entry, { installed_sha: entry.latest_sha, needs_update: false, status: "up_to_date", source: "override" });
      return json({ rule: name, ok: true, from_sha: "3f9a1c0d2e4b", to_sha: entry.latest_sha, error: null });
    }
    if (method === "POST" && /\\/reset$/.test(path)) {
      await wait();
      Object.assign(entry, { source: "bundled" });
      return json({ rule: name, ok: true, from_sha: entry.installed_sha, to_sha: "c70de5a19b36", error: null });
    }
    return err(404, "not_found", "Not mocked.");
  };
  window.open = (url, target, features) => { M.opens.push({ url: String(url), target, features }); return null; };
  const clip = { writeText: async (text) => { M.copied.push(text); } };
  Object.defineProperty(navigator, "clipboard", { value: clip, configurable: true });
})();`;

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
const shot = async (name) => writeFileSync(join(shotDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function clickAt(x, y) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", buttons: 1, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", buttons: 0, clickCount: 1 });
}
async function clickEl(expr) {
  const rect = await ev(`(() => { const el = ${expr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await clickAt(rect.x, rect.y);
  return true;
}
const inRow = (id, label) => `[...document.querySelectorAll('[data-dependency="${id}"] button')].find((b) => b.innerText.trim() === ${JSON.stringify(label)})`;
const button = (label) => `[...document.querySelectorAll("button")].find((b) => b.innerText.trim() === ${JSON.stringify(label)})`;
const rowText = (id) => ev(`document.querySelector('[data-dependency="${id}"]')?.innerText ?? ""`);
const isDisabled = (expr) => ev(`(${expr})?.disabled === true`);
const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
const view = (width) => page.send("Emulation.setDeviceMetricsOverride", { width, height: 1500, deviceScaleFactor: 1, mobile: false });
const card = `[...document.querySelectorAll("section")].find((s) => s.querySelector("h2")?.textContent === "Dependencies")`;
const focusCard = () => ev(`${card}?.scrollIntoView({ block: "start" })`);

const region = `document.querySelector('[data-dependency="ponytail"] [role="region"]')`;
const applyDisabled = () => isDisabled(inRow("ponytail", "Apply update"));
async function pressEnd() {
  await ev(`${region}.focus()`);
  for (const type of ["rawKeyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: "End", code: "End", windowsVirtualKeyCode: 35 });
}

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await view(width);
  await ev(`location.hash = "#/settings?section=desktop"`);
  await ev(`window.__old = true`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__old && document.readyState === "complete"`), 30_000);
  await page.send("Page.bringToFront").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  check(`${tag}: kartu Dependencies tampil`, !!(await waitFor(() => ev(`document.querySelectorAll('[data-dependency]').length === 6 && document.querySelectorAll('[data-dependency] [data-provider-logo]').length >= 6`), 60_000)));
  await sleep(400);
  check(`${tag}: tema ${theme}`, (await ev(`document.documentElement.dataset.theme ?? document.documentElement.className`)).includes(theme));
  check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));

  // S1 + R16: diff panjang, Apply nonaktif; digulir lewat KEYBOARD (fokus + End)
  await clickEl(inRow("ponytail", "Preview"));
  await waitFor(() => ev(`!!${region}`), 8000);
  check(`${tag}: Apply nonaktif sebelum diff dibaca`, await applyDisabled());
  check(`${tag}: region diff bisa difokus (tabIndex 0)`, await ev(`${region}.tabIndex === 0`));
  await ev(`document.querySelector('[data-dependency="ponytail"]').scrollIntoView({ block: "start" })`);
  await shot(`${tag}-01-apply-disabled-unread`);
  await pressEnd();
  await waitFor(async () => !(await applyDisabled()), 3000);
  check(`${tag}: keyboard End menggulir sampai akhir dan membuka Apply`, !(await applyDisabled()));

  // S5: 409 -> diff lama diredupkan + Outdated
  await ev(`__mock.applyMode = "409"`);
  await clickEl(inRow("ponytail", "Apply update"));
  await waitFor(async () => /out of date/i.test(await rowText("ponytail")), 8000);
  check(`${tag}: 409 -> label Outdated + diff diredupkan`, /Outdated/.test(await rowText("ponytail")) && (await ev(`getComputedStyle(${region}).opacity === "0.5"`)));
  check(`${tag}: Apply nonaktif saat basi`, await applyDisabled());
  await ev(`document.querySelector('[data-dependency="ponytail"]').scrollIntoView({ block: "start" })`);
  await shot(`${tag}-02-stale-dimmed`);

  // S1: Preview again -> pratinjau baru, Apply NONAKTIF lagi sampai digulir
  await clickEl(inRow("ponytail", "Preview again"));
  await waitFor(() => ev(`!!${region} && !/Outdated/.test(document.querySelector('[data-dependency="ponytail"]').innerText)`), 8000);
  await sleep(300);
  check(`${tag}: pratinjau baru memakai hash baru`, await ev(`/preview bbbbbbbbbbbb/.test(document.querySelector('[data-dependency="ponytail"]').innerText)`));
  check(`${tag}: Apply NONAKTIF lagi setelah Preview again`, await applyDisabled());
  await ev(`document.querySelector('[data-dependency="ponytail"]').scrollIntoView({ block: "start" })`);
  await shot(`${tag}-03-apply-disabled-again`);
  await pressEnd();
  await waitFor(async () => !(await applyDisabled()), 3000);
  check(`${tag}: Apply aktif lagi setelah digulir`, !(await applyDisabled()));
  await clickEl(inRow("ponytail", "Apply update"));
  await waitFor(async () => /rules updated/i.test(await rowText("ponytail")), 8000);
  check(`${tag}: apply memakai hash baru`, await ev(`__mock.calls.some((c) => c.includes("/prompt-rules/ponytail/update") && c.includes("${"b".repeat(64)}"))`));

  // S5: penjaga injeksi dengan alasan (label + nomor baris), teks saja
  await ev(`__mock.previewMode = "unsafe"`);
  await clickEl(inRow("caveman", "Preview"));
  await waitFor(async () => /injection guard/i.test(await rowText("caveman")), 8000);
  const guardText = await rowText("caveman");
  check(`${tag}: penjaga injeksi menampilkan label + nomor baris`, /Line 12/.test(guardText) && /ignore previous instructions/.test(guardText) && /Line 31/.test(guardText), guardText.replace(/\s+/g, " ").slice(0, 200));
  check(`${tag}: Apply nonaktif saat ditolak`, await isDisabled(inRow("caveman", "Apply update")));
  await ev(`document.querySelector('[data-dependency="caveman"]').scrollIntoView({ block: "start" })`);
  await shot(`${tag}-04-injection-guard`);

  // R5: Check again meminta refresh=1
  await ev(`__mock.calls.length = 0`);
  await clickEl(button("Check again"));
  await waitFor(() => ev(`__mock.calls.filter((c) => c.includes("refresh=1")).length >= 2`), 8000);
  check(`${tag}: Check again memanggil versions?refresh=1 (agen + aturan)`, await ev(`__mock.calls.filter((c) => c.startsWith("GET /api/external-agents/versions?refresh=1") || c.startsWith("GET /api/prompt-rules/versions?refresh=1")).length === 2`), await ev(`JSON.stringify(__mock.calls)`));
  check(`${tag}: tanpa scroll horizontal (akhir)`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  await ev(`__mock.hash = "a".repeat(64); __mock.previewMode = "long"`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Log.enable");
  await page.send("Page.enable");
  await page.send("Page.addScriptToEvaluateOnNewDocument", { source: MOCK });
  page.on((event) => {
    if (event.method === "Runtime.exceptionThrown") pageErrors.push(event.params?.exceptionDetails?.exception?.description ?? event.params?.exceptionDetails?.text ?? "exception");
    if (event.method === "Runtime.consoleAPICalled" && event.params?.type === "error") pageErrors.push(`console.error: ${(event.params.args ?? []).map((a) => a.value ?? a.description ?? "").join(" ")}`);
    if (event.method === "Log.entryAdded" && event.params?.entry?.level === "error") pageErrors.push(`log: ${event.params.entry.text} ${event.params.entry.url ?? ""}`);
  });
  for (const theme of ["light", "dark"]) for (const width of [1280, 720, 1920]) await suite(theme, width);

  check("konsol 0 galat", pageErrors.length === 0, pageErrors.slice(0, 4).join(" | "));
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
