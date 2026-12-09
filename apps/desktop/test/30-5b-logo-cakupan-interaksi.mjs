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
  const none = await ev(`[...document.querySelectorAll("li")].filter((li) => /Tavily|Brave Search|Claude Code token/.test(li.innerText.split("\\n")[0]) && li.querySelector("[data-provider-logo]")).length`);
  check(`${tag}: layanan pencarian/token agen tanpa logo`, none === 0, String(none));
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
  for (const [model, provider] of [["claude-x", "anthropic"], ["or-model", "openrouter"]]) {
    const res = await put(`/api/models/${model}`, { provider_id: provider, remote_name: model, capabilities: {}, input_usd_per_mtok: null, output_usd_per_mtok: null });
    check(`seed model ${model}`, res === 200, String(res));
  }
  execFileSync(python, ["-c", usageCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" });
  for (const theme of ["light", "dark"]) for (const width of [720, 1280, 1920]) await suite(theme, width);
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
