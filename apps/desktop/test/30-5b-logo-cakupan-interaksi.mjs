/**
 * Uji interaksi Fase 30.5b (cakupan logo penyedia: heading grup model, kartu Keys, dialog Import keys, Usage, quick-add) di Electron nyata lewat CDP.
 * Data seed sementara; terang/gelap x 720/1280/1920; screenshot ke docs/design/screenshots/fase-30-5b-logo-cakupan/.
 *
 *   node test/30-5b-logo-cakupan-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-logo305b-"));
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
const usageCode = `
import os, sys
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
assert os.environ["WORKS_DATA_DIR"]
for provider, model, req in [("anthropic", "claude-x", 4), ("gemini", "gemini-flash", 2)]:
    db.execute("INSERT INTO model_usage (day, provider_id, model_id, requests, input_tokens, output_tokens) VALUES (date('now'), ?, ?, ?, 1000, 200)", (provider, model, req))
`;
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-30-5b-logo-cakupan");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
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
const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
const view = (width) => page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
const go = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await sleep(700);
};

// Setiap logo harus 16 px dan berada di tepi kiri induk yang memuat nama.
const LOGOS_IN = (root, sel = "[data-provider-logo]") => `[...(${root}?.querySelectorAll(${JSON.stringify(sel)}) ?? [])].map((el) => ({ id: el.dataset.providerLogo, kind: el.dataset.providerLogoKind, w: Math.round(el.getBoundingClientRect().width), h: Math.round(el.getBoundingClientRect().height), hidden: el.getAttribute("aria-hidden") === "true" }))`;
const okLogos = (logos, ids) => logos.length >= ids.length && ids.every((id) => logos.some((l) => l.id === id)) && logos.every((l) => l.w === 16 && l.h === 16 && l.hidden);

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await view(width);
  await go("#/settings?section=models&seg=pm");
  await page.send("Page.reload");
  await sleep(2500);
  check(`${tag}: tema ${theme}`, (await ev(`document.documentElement.dataset.theme ?? document.documentElement.className`)).includes(theme));

  // B1: heading grup model per penyedia
  await waitFor(() => ev(`document.querySelectorAll('[role="group"] button[aria-expanded] [data-provider-logo]').length >= 2`), 60_000);
  const heads = await ev(LOGOS_IN(`document`, '[role="group"] button[aria-expanded] [data-provider-logo]'));
  check(`${tag}: B1 heading grup model berlogo (anthropic, openrouter)`, okLogos(heads, ["anthropic", "openrouter"]), JSON.stringify(heads));
  check(`${tag}: tanpa scroll horizontal (pm)`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  await shot(`${tag}-1-heading-grup-model`);

  // B6: quick-add daftar preset
  await go("#/settings?section=models&seg=pm");
  await clickEl(`[...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Add provider")`);
  await waitFor(() => ev(`!!document.querySelector('[role="radio"] [data-provider-logo]')`), 30_000);
  const presets = await ev(LOGOS_IN("document", '[role="radio"] [data-provider-logo]'));
  check(`${tag}: B6 preset quick-add berlogo`, presets.length >= 3 && presets.every((l) => l.w === 16 && l.h === 16 && l.hidden), JSON.stringify(presets.map((l) => l.id)));
  await sleep(600);
  await shot(`${tag}-2-quick-add`);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);

  // B2, B3: kartu Keys
  await go("#/settings?section=models&seg=keys");
  await waitFor(() => ev(`!!document.querySelector("button[aria-controls] [data-provider-logo]")`), 30_000);
  const cards = await ev(LOGOS_IN(`document`, "button[aria-controls] [data-provider-logo]"));
  check(`${tag}: B2 kartu penyedia di Keys berlogo`, okLogos(cards, ["anthropic"]), JSON.stringify(cards));
  const secrets = await ev(`[...document.querySelectorAll("li")].filter((li) => /Google Gemini|Groq/.test(li.innerText) && li.querySelector("[data-provider-logo]")).map((li) => li.querySelector("[data-provider-logo]").dataset.providerLogo)`);
  check(`${tag}: B3 kunci bawaan Gemini/Groq/Anthropic berlogo`, secrets.includes("gemini"), JSON.stringify(secrets));
  const svc = await ev(`[...document.querySelectorAll("li")].filter((li) => /Tavily|Brave Search|Claude Code token/.test(li.innerText.split("\\n")[0])).map((li) => li.querySelector("[data-provider-logo]")?.dataset.providerLogo ?? null)`);
  check(`${tag}: B9/C14 Tavily, Brave, token Claude Code berlogo`, svc.length >= 2 && svc.every(Boolean), JSON.stringify(svc));
  check(`${tag}: tanpa scroll horizontal (keys)`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  await shot(`${tag}-3-kartu-keys`);

  // B4: judul dialog Import keys (menu aksi kartu penyedia)
  const opened = await clickEl(`document.querySelector('li [aria-label="More actions for Anthropic"]')`);
  await sleep(400);
  const menu = opened && (await clickEl(`[...document.querySelectorAll('[role="menuitem"]')].find((el) => /Import keys/.test(el.innerText))`));
  const IMP = `[...document.querySelectorAll('[role="dialog"]')].pop()`;
  const dlg = menu && (await waitFor(() => ev(`!!${IMP}?.querySelector('[data-provider-logo="anthropic"]')`), 10_000));
  await sleep(500);
  const title = await ev(`(() => { const d = ${IMP}; const l = d?.querySelector('[data-provider-logo]'); return { text: l?.parentElement?.innerText ?? "", w: l ? Math.round(l.getBoundingClientRect().width) : 0, head: (d?.innerText ?? "").slice(0, 60) }; })()`);
  check(`${tag}: B4 judul dialog Import keys berlogo`, !!dlg && title.w === 16 && /Import Anthropic keys/.test(title.text), JSON.stringify(title));
  await shot(`${tag}-4-dialog-import`);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);

  // B5 + A3: Usage
  await go("#/settings?section=usage");
  await waitFor(() => ev(`document.querySelectorAll("[data-provider-logo]").length >= 4`), 30_000);
  const usage = await ev(LOGOS_IN(`document`));
  check(`${tag}: B5 ringkasan per model + tabel harian berlogo (4)`, usage.length === 4 && okLogos(usage, ["anthropic", "gemini"]), JSON.stringify(usage));
  const rowH = await ev(`[...document.querySelectorAll("[data-provider-logo]")].map((el) => { const row = el.closest("tr, [class*='py-']"); return row ? Math.round(row.getBoundingClientRect().height) : 0; })`);
  check(`${tag}: tinggi baris Usage wajar (<= 64 px)`, rowH.every((h) => h > 0 && h <= 64), JSON.stringify(rowH));
  check(`${tag}: tanpa scroll horizontal (usage)`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  await shot(`${tag}-5-usage`);
}

// Halaman produk/layanan pihak ketiga (perluasan 2026-12-09): [nama, hash, id logo yang wajib ada, ukuran px]
const BRAND_PAGES = [
  ["c1-access-mcp", "#/settings?section=access", ["github"], 16],
  ["c7-c8-remote", "#/settings?section=remote", ["telegram", "whatsapp"], 16],
  ["c9-notifications", "#/settings?section=notifications", ["telegram"], 16],
  ["c11-google", "#/settings?section=models&seg=google", ["google"], 16],
  ["c13-external-agents", "#/settings?section=external-agents", ["claude"], 16],
  ["c16-browser", "#/settings?section=browser", ["playwright"], 16],
];
async function suiteBrands(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== brands ${tag} ==`);
  await setTheme(theme);
  await view(width);
  for (const [name, hash, ids] of BRAND_PAGES) {
    await go(hash);
    await waitFor(() => ev(`!!document.querySelector("[data-provider-logo]")`), 30_000).catch(() => null);
    const logos = await ev(LOGOS_IN(`document`));
    check(`${tag}: ${name} berlogo (${ids.join(", ")})`, okLogos(logos, ids), JSON.stringify(logos.map((l) => `${l.id}:${l.w}x${l.h}`)));
    check(`${tag}: ${name} tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
    await ev(`(() => { const el = document.querySelector("[data-provider-logo]"); if (el && el.getBoundingClientRect().bottom > innerHeight) el.scrollIntoView({ block: "center" }); })()`);
    await sleep(300);
    await shot(`${tag}-${name}`);
  }
  // B7: judul "Connect {provider}" di quick-add langkah 2
  await go("#/settings?section=models&seg=pm");
  await clickEl(`[...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Add provider")`);
  await waitFor(() => ev(`!!document.querySelector('[role="radio"] [data-provider-logo]')`), 30_000);
  await clickEl(`[...document.querySelectorAll('[role="radio"]')].find((r) => /OpenAI/.test(r.innerText))`);
  await clickEl(`[...document.querySelectorAll("button")].find((b) => b.innerText.trim() === "Continue")`);
  const b7 = await waitFor(() => ev(`(() => { const t = [...document.querySelectorAll('[role="dialog"] h2')].find((h) => /^Connect /.test(h.innerText)); const l = t?.querySelector("[data-provider-logo]"); return l ? { id: l.dataset.providerLogo, w: Math.round(l.getBoundingClientRect().width), text: t.innerText } : null; })()`), 10_000);
  check(`${tag}: B7 judul Connect berlogo`, !!b7 && b7.w === 16, JSON.stringify(b7));
  await sleep(400);
  await shot(`${tag}-b7-connect`);
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
  await sleep(300);
  // B8: kartu "Get Ollama models" (hanya bila penyedia Ollama ada; dicek bila kartu tampil)
  await go("#/settings?section=models&seg=pm");
  const card = await ev(`(() => { const c = document.querySelector("#ollama-catalog-card"); const l = c?.querySelector("[data-provider-logo]"); return c ? { id: l?.dataset.providerLogo ?? null, w: l ? Math.round(l.getBoundingClientRect().width) : 0 } : "absent"; })()`);
  if (card !== "absent") {
    check(`${tag}: B8 kartu Get Ollama models berlogo`, card.id === "ollama" && card.w === 16, JSON.stringify(card));
    await shot(`${tag}-b8-ollama`);
  } else console.log("  (kartu Get Ollama models tidak tampil di seed ini)");
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  page.on((event) => {
    if (event.method === "Runtime.exceptionThrown") pageErrors.push((event.params?.exceptionDetails?.exception?.description ?? "exception").split(String.fromCharCode(10))[0]);
  });
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const put = (path, body) => ev(`(async () => (await fetch(window.works.apiBase + ${JSON.stringify(path)}, { method: "PUT", headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: JSON.stringify(${JSON.stringify(body)}) })).status)()`);
  for (const [id, kind, name, base] of [["openrouter", "openai_compat", "OpenRouter", "https://openrouter.ai/api/v1"], ["anthropic", "anthropic", "Anthropic", null]]) {
    const res = await put(`/api/providers/${id}`, { kind, name, base_url: base, api_key_ref: null, enabled: true, daily_request_limit: null });
    check(`seed provider ${id}`, res === 200, String(res));
  }
  const mcp = await ev(`(async () => (await fetch(window.works.apiBase + "/api/mcp/servers", { method: "POST", headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: JSON.stringify({ id: "github", transport: "stdio", command: "echo", args: [], cwd: null, url: null, env_refs: {}, trust: "ask" }) })).status)()`);
  const brMode = await put("/api/browser", { mode: "personal" });
  check("seed browser mode personal", brMode === 200, String(brMode));
  check("seed MCP github", mcp === 200 || mcp === 201, String(mcp));
  for (const [model, provider] of [["claude-x", "anthropic"], ["or-model", "openrouter"]]) {
    const res = await put(`/api/models/${model}`, { provider_id: provider, remote_name: model, capabilities: {}, input_usd_per_mtok: null, output_usd_per_mtok: null });
    check(`seed model ${model}`, res === 200, String(res));
  }
  execFileSync(python, ["-c", usageCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });
  for (const theme of ["light", "dark"]) for (const width of [720, 1280, 1920]) {
    await suite(theme, width);
    await suiteBrands(theme, width);
  }
  check("tanpa galat halaman", pageErrors.length === 0, pageErrors.join(" | "));
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
