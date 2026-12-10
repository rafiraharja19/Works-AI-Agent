/**
 * Fase 31.9i: ContextCard limit nyata per model di Electron nyata (terang/gelap, 720/1280/1920). Respons GET /context di-mock lewat pembungkus fetch
 * (Page.addScriptToEvaluateOnNewDocument) agar keadaan deterministik; DB sementara (WORKS_DATA_DIR), bukan DB live.
 * Pakai: node 31-9i-konteks-nyata-interaksi.mjs  (opsional CTX_OUT=<dir>, CTX_THEMES=light,dark)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-ctx-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.CTX_OUT ?? join(repoRoot, "docs", "design", "screenshots", "fase-31-9i-konteks-nyata");
mkdirSync(outDir, { recursive: true });
let page;
const consoleErrors = [];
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
const moveTo = async (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });

// Keadaan 31.9i: dua model dengan limit berbeda, tak diketahui, perkiraan, dekat limit, melewati limit.
const base = { messages: [79_600, 42], system_prompt: [10_100, 0], mcp_tools: [21_600, 40], skills: [10_000, 20], memory: [3_900, 4], system_tools: [2_800, 12], attachments: [0, 0] };
function payload(d, limit, model, source) {
  const breakdown = Object.entries(d).map(([source, [tokens, count]]) => ({ source, tokens, count }));
  const used = breakdown.reduce((a, r) => a + r.tokens, 0);
  const buffer = limit ? Math.floor(limit * 0.2) : null;
  return { used_tokens: used, limit_tokens: limit, limit_source: source, model, breakdown, breakdown_basis: "baseline", autocompact_buffer_tokens: buffer, free_tokens: limit ? Math.max(0, limit - used - buffer) : null, tokens_until_autocompact: limit ? Math.max(0, limit - used - buffer) : null };
}
const STATES = {
  "model-a": payload(base, 1_048_576, "gemini-3.5-flash-lite", "registry"),
  "model-b": payload(base, 200_000, "claude-sonnet-4", "capability"),
  local: payload(base, 131_072, "llama3:8b", "provider"),
  estimate: payload(base, 131_072, "qwen2.5:7b", "estimate"),
  unknown: payload(base, null, "mystery-model", "unknown"),
  near: payload({ ...base, messages: [149_600, 90] }, 200_000, "claude-sonnet-4", "capability"),
  over: payload({ ...base, messages: [179_600, 100] }, 128_000, "llama3:8b", "provider"),
};

const SECTION = `document.querySelector('section[aria-label="Context"]')`;
async function show(state, tag) {
  await ev(`localStorage.setItem("__ctx", ${JSON.stringify(JSON.stringify(STATES[state]))})`);
  await ev(`location.hash = "#/chat?c=${ids.chat}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await waitFor(() => ev(`!!${SECTION}`));
  if ((await ev(`${SECTION}.getAttribute("data-state")`)) !== "open") await ev(`${SECTION}.querySelector("button").click()`);
  await waitFor(() => ev(`!!${SECTION}.querySelector('[role="img"]')`));
  await sleep(500);
}
async function shotCard(name, scroll = true) {
  const r = await ev(`(() => { ${scroll ? `${SECTION}.scrollIntoView({ block: "center" });` : ""} const r = ${SECTION}.getBoundingClientRect(); return { x: r.left, y: r.top, width: r.width, height: r.height }; })()`);
  await sleep(150);
  const pad = 40;
  const clip = { x: Math.max(0, r.x - pad), y: Math.max(0, r.y - pad), width: r.width + pad * 2, height: r.height + pad * 2 + 60, scale: 1 };
  writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png", clip })).data, "base64"));
}

let ids;
async function suite(theme, width, states) {
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sessionRail", "1"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  for (const state of states) {
    await show(state);
    const tag = `${state}-${theme}-${width}`;
    check(`${tag}: tema terpasang`, (await ev(`document.documentElement.dataset.theme || document.documentElement.className`)).includes(theme));
    check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= innerWidth`));
    const info = await ev(`(() => { const s = ${SECTION}; const bar = s.querySelector('[role="img"]'); return { segs: bar.querySelectorAll("i").length, rows: s.querySelectorAll("ul li").length, label: bar.getAttribute("aria-label"), text: s.innerText, btn: [...s.querySelectorAll("button")].find((b) => b.textContent === "Compact session")?.disabled }; })()`);
    const text = info.text;
    check(`${tag}: tanpa klaim auto-compact`, !/auto-?compact/i.test(text));
    if (state === "unknown") check(`${tag}: tanpa segmen, Limit unknown, tombol ada`, info.segs === 0 && text.includes("Limit unknown") && text.includes("mystery-model") && info.btn === false, `${info.segs}`);
    else check(`${tag}: segmen + tombol Compact session`, info.segs >= 4 && info.btn === false, `${info.segs} segmen`);
    if (state === "model-a") check(`${tag}: limit 1M, tanpa label sumber`, /1\.0M/.test(text) && !/Estimated limit|Set by Ollama/.test(text), text.slice(0, 80));
    if (state === "model-b") check(`${tag}: limit 200K`, /\/ 200K/.test(text));
    if (state === "local") check(`${tag}: label Set by Ollama`, text.includes("Set by Ollama") && text.includes("131.1K") );
    if (state === "estimate") check(`${tag}: label Estimated limit`, text.includes("Estimated limit"));
    if (state === "near") check(`${tag}: peringatan hampir penuh`, /nearly full/.test(text) && /left before the model limit/.test(text));
    if (state === "over") check(`${tag}: melewati limit model`, text.includes("Over the model limit") && /passed the model limit/.test(text));
    await shotCard(tag);
    if (state === "model-a" && width === 1280) {
      const seg = await ev(`(() => { const e = ${SECTION}.querySelectorAll('[role="img"] i')[2]; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
      await moveTo(seg.x - 3, seg.y); await sleep(200); await moveTo(seg.x, seg.y);
      const tip = await waitFor(() => ev(`document.querySelector('[role="tooltip"]')?.textContent`), 5000);
      check(`${tag}: tooltip segmen`, !!tip && /tokens/.test(tip), String(tip));
      await shotCard(`tooltip-${theme}-${width}`, false);
      await moveTo(5, 5);
    }
  }
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  page.on((msg) => {
    if (msg.method === "Runtime.exceptionThrown") consoleErrors.push(msg.params.exceptionDetails?.text + " " + (msg.params.exceptionDetails?.exception?.description ?? ""));
    if (msg.method === "Runtime.consoleAPICalled" && msg.params.type === "error") consoleErrors.push(msg.params.args.map((a) => a.value ?? a.description).join(" "));
  });
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `(() => { const f = window.fetch.bind(window); window.fetch = (input, init) => { const url = typeof input === "string" ? input : input.url; const mock = localStorage.getItem("__ctx"); if (mock && /\\/api\\/conversations\\/[^/]+\\/context$/.test(url)) return Promise.resolve(new Response(mock, { status: 200, headers: { "Content-Type": "application/json" } })); return f(input, init); }; })();`,
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const list = await ev(`fetch(window.works.apiBase + "/api/conversations", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json())`);
  const rows = Array.isArray(list) ? list : (list.items ?? list.conversations ?? []);
  ids = { chat: rows[0]?.id };
  if (!ids.chat) throw new Error("tidak ada percakapan seed");
  for (const theme of (process.env.CTX_THEMES ?? "light,dark").split(",")) {
    await suite(theme, 1280, Object.keys(STATES));
    await suite(theme, 720, ["model-a", "near"]);
    await suite(theme, 1920, ["model-a", "over"]);
  }
  check("konsol: 0 galat", consoleErrors.length === 0, consoleErrors.slice(0, 3).join(" | "));
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
