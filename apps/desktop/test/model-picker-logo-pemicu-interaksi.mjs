/**
 * Uji interaksi logo penyedia di tombol pemicu ModelPicker (composer) di Electron nyata lewat CDP.
 * Data seed sementara; terang/gelap x 720/1280/1920; screenshot ke docs/design/screenshots/model-picker-logo-pemicu/.
 *
 *   node test/model-picker-logo-pemicu-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-pemicu-"));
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
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "model-picker-logo-pemicu");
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


const TRIGGER = `document.querySelector("[data-model-picker]")`;
const MODELS = [["claude-x", "anthropic"], ["or-model-with-an-extremely-long-name-for-truncate-check-1234567890", "openrouter"], ["acme-model", "acme-proxy"]];
const key = (code, vk) => ["keyDown", "keyUp"].map((type) => page.send("Input.dispatchKeyEvent", { type, key: code, code, windowsVirtualKeyCode: vk }));

async function pick(name) {
  await clickEl(TRIGGER);
  const item = `[...document.querySelectorAll('[role="menuitem"]')].find((el) => el.innerText.includes(${JSON.stringify(name)}))`;
  await waitFor(() => ev(`!!${item}`), 10_000);
  await clickEl(item);
  await sleep(500);
}

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await view(width);
  await go("#/");
  await page.send("Page.reload");
  await sleep(2500);
  check(`${tag}: tema ${theme}`, (await ev(`document.documentElement.dataset.theme ?? document.documentElement.className`)).includes(theme));
  await waitFor(() => ev(`!!${TRIGGER}`), 60_000);
  const info = () => ev(`(() => { const t = ${TRIGGER}; const l = t.querySelector("[data-provider-logo]"); const r = t.getBoundingClientRect(); const lr = l?.getBoundingClientRect(); const tx = t.querySelector("span.truncate").getBoundingClientRect(); return { id: l?.dataset.providerLogo ?? null, kind: l?.dataset.providerLogoKind ?? null, w: lr ? Math.round(lr.width) : 0, hidden: l?.getAttribute("aria-hidden") === "true", h: Math.round(r.height), btnW: Math.round(r.width), logoLeftOfText: lr ? lr.right <= tx.left : null, logoInside: lr ? lr.left >= r.left && lr.right <= r.right : null }; })()`);

  await pick("Works picks the model");
  const auto = await info();
  check(`${tag}: Auto tanpa logo, tinggi 28`, auto.id === null && auto.h === 28, JSON.stringify(auto));
  await shot(`${tag}-0-auto`);
  for (const [i, [model, provider]] of MODELS.entries()) {
    await pick(model);
    const d = await info();
    const ok = d.id === provider && d.w === 16 && d.hidden && d.h === 28 && d.logoLeftOfText && d.logoInside;
    check(`${tag}: pemicu ${provider} berlogo 16px di kiri nama, tinggi 28`, ok, JSON.stringify(d));
    if (provider === "acme-proxy") check(`${tag}: cadangan huruf awal`, d.kind === "fallback");
    if (provider === "openrouter") check(`${tag}: nama panjang dipotong, lebar tombol <= 160`, d.btnW <= 160, String(d.btnW));
    check(`${tag}: tanpa scroll horizontal (${provider})`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
    await shot(`${tag}-${i + 1}-${provider}`);
  }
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
  for (const [id, kind, name, base] of [["openrouter", "openai_compat", "OpenRouter", "https://openrouter.ai/api/v1"], ["anthropic", "anthropic", "Anthropic", null], ["acme-proxy", "openai_compat", "Acme", "https://acme.example/v1"]]) {
    check(`seed provider ${id}`, (await put(`/api/providers/${id}`, { kind, name, base_url: base, api_key_ref: null, enabled: true, daily_request_limit: null })) === 200);
  }
  for (const [model, provider] of MODELS) {
    check(`seed model ${model}`, (await put(`/api/models/${model}`, { provider_id: provider, remote_name: model, capabilities: {}, input_usd_per_mtok: null, output_usd_per_mtok: null })) === 200);
  }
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
