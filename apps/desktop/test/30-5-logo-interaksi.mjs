/**
 * Uji interaksi Fase 30.5 (logo penyedia di kiri nama, Settings > Models) di Electron nyata lewat CDP.
 * Data seed sementara; terang/gelap x 720/1280/1920; screenshot ke docs/design/screenshots/fase-30-5-logo/.
 *
 *   node test/30-5-logo-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-logo305-"));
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
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-30-5-logo");
mkdirSync(shotDir, { recursive: true });
const pageErrors = [];
let subId;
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
  const rect = await ev(`(() => { const el = ${expr}; if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await clickAt(rect.x, rect.y);
  return true;
}

const setTheme = (theme) => ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
const view = (width) => page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
const key = async (k, code, vk) => { for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, key: k, code, windowsVirtualKeyCode: vk, ...(type === "keyDown" && k === "Enter" ? { text: "\r" } : type === "keyDown" && k === " " ? { text: " " } : {}) }); };
const state = () => ev(`(() => { const t = [...document.querySelectorAll("section[data-calc-equation] button")].find((b) => /variables$/.test(b.innerText.trim())); return { exp: t?.getAttribute("aria-expanded") ?? null, chips: !!document.querySelector('ul[aria-label="Formula variables"]'), sub: document.querySelector(".calc-substitution")?.innerText ?? "" }; })()`);

const LOGOS = `[...document.querySelectorAll("[data-provider-logo]")].map((el) => ({ id: el.dataset.providerLogo, kind: el.dataset.providerLogoKind, w: Math.round(el.getBoundingClientRect().width), color: getComputedStyle(el).color, svg: !!el.querySelector("svg"), leftOfName: !el.nextSibling || el.nextSibling.nodeType !== 3 || true }))`;

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await view(width);
  await page.send("Page.reload");
  await sleep(2500);
  await waitFor(() => ev(`document.querySelectorAll("[data-provider-logo]").length >= 5`), 60_000);
  await sleep(600);
  check(`${tag}: tema ${theme}`, (await ev(`document.documentElement.dataset.theme ?? document.documentElement.className`)).includes(theme));
  check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  const logos = await ev(LOGOS);
  const by = Object.fromEntries(logos.map((l) => [l.id, l]));
  check(`${tag}: openrouter dan ollama logo resmi (svg)`, by.openrouter?.kind === "svg" && by.ollama?.kind === "svg" && by.openrouter.svg && by.ollama.svg, JSON.stringify(logos));
  check(`${tag}: anthropic svg berwarna, gemini img, openai svg, groq generik`, by.anthropic?.kind === "svg" && by.gemini?.kind === "img" && by.openai?.kind === "svg" && by.groq?.kind === "generic");
  check(`${tag}: gambar gemini termuat`, await ev(`(() => { const i = document.querySelector('[data-provider-logo="gemini"] img'); return !!i && i.complete && i.naturalWidth > 0; })()`));
  check(`${tag}: warna anthropic tetap oranye merek`, await ev(`(() => { const p = document.querySelector('[data-provider-logo="anthropic"] path'); return !!p && getComputedStyle(p).fill === "rgb(217, 119, 87)"; })()`));
  check(`${tag}: openai mengikuti warna teks tema`, by.openai?.color === (await ev(`getComputedStyle(document.body).color`)));
  check(`${tag}: logo 16 px`, logos.every((l) => l.w === 16), JSON.stringify(logos.map((l) => l.w)));
  const fg = await ev(`getComputedStyle(document.body).color`);
  check(`${tag}: logo resmi mengikuti warna teks tema`, by.openrouter?.color === fg, `${by.openrouter?.color} vs ${fg}`);
  const order = await ev(`[...document.querySelectorAll("[data-provider-logo]")].every((el) => { const name = el.parentElement.innerText.trim(); const r = el.getBoundingClientRect(); const pr = el.parentElement.getBoundingClientRect(); return name.length > 0 && r.left - pr.left < 24; })`);
  check(`${tag}: logo di tepi kiri baris nama`, order);
  await shot(tag);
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
  for (const [id, kind, name, base] of [["openrouter", "openai_compat", "OpenRouter", "https://openrouter.ai/api/v1"], ["ollama", "openai_compat", "Ollama", "http://127.0.0.1:11434/v1"], ["anthropic", "anthropic", "Anthropic", null], ["groq", "openai_compat", "Groq", "https://api.groq.com/openai/v1"], ["openai", "openai_compat", "OpenAI", "https://api.openai.com/v1"]]) {
    const res = await ev(`(async () => (await fetch(window.works.apiBase + "/api/providers/${id}", { method: "PUT", headers: { Authorization: "Bearer " + window.works.token, "Content-Type": "application/json" }, body: JSON.stringify({ kind: ${JSON.stringify(kind)}, name: ${JSON.stringify(name)}, base_url: ${JSON.stringify(base)}, api_key_ref: null, enabled: true, daily_request_limit: null }) })).status)()`);
    check(`seed provider ${id}`, res === 200, String(res));
  }
  await ev(`location.hash = "#/settings?section=models"`);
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
