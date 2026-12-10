/**
 * Uji interaksi Fase 30.7 (ChatCalc C6: chip variabel tersembunyi sampai tombol/simbol rumus diklik) di Electron nyata lewat CDP.
 * Data seed sementara; terang/gelap x 720/1280/1920; screenshot ke docs/design/screenshots/fase-30-7-chatcalc/.
 *
 *   node test/30-7-chatcalc-interaksi.mjs   (butuh `npm run build` di apps/ui)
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

// Satu percakapan: pesan asisten dengan fence calc + [[calc:e1]]. Data palsu.
const MODEL = {
  variables: [
    { id: "p", symbol: "P", label: "P", value: 10000000, unit: null, units: [] },
    { id: "r", symbol: "r", label: "r", value: 0.06, unit: "pct", units: [{ symbol: "pct", factor: 0.01, offset: 0 }, { symbol: "frac", factor: 1, offset: 0 }] },
    { id: "n", symbol: "n", label: "n", value: 12, unit: null, units: [] },
    { id: "t", symbol: "t", label: "t", value: 5, unit: null, units: [] },
    { id: "a", symbol: "A", label: "A", value: null, unit: null, units: [] },
  ],
  equations: [{ id: "e1", target: "a", expr: "p * pow(1 + r / n, n * t)", latex: "@{a} = @{p}\\left(1 + \\frac{@{r}}{@{n}}\\right)^{@{n}@{t}}" }],
};
const CONTENT = "Compound interest:\n\n```calc\n" + JSON.stringify(MODEL) + "\n```\n\n[[calc:e1]]";
const dataDir = mkdtempSync(join(tmpdir(), "works-cc307-"));
const seedCode = `
import json, os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Compound interest"})
cid = conv["id"]
u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Compound interest on 10 million"})
asst = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": os.environ["SEED_CONTENT"], "parent_id": u["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], cid))
print(cid)
`;
const convId = execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, SEED_CONTENT: CONTENT, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" }).trim().split(/\r?\n/).pop();
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"), NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shotDir = join(repoRoot, "docs", "design", "screenshots", "fase-30-7-chatcalc");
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
const state = () => ev(`(() => { const t = [...document.querySelectorAll("section[data-calc-equation] button")].find((b) => /^Variables$/.test(b.innerText.trim())); return { exp: t?.getAttribute("aria-expanded") ?? null, chips: !!document.querySelector('ul[aria-label="Formula variables"]'), sub: document.querySelector(".calc-substitution")?.innerText ?? "" }; })()`);

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${tag} ==`);
  await setTheme(theme);
  await view(width);
  await ev(`window.__sebelumMuatUlang = true`);
  await page.send("Page.reload");
  // Penanda hilang = dokumen baru sudah menggantikan DOM lama (sebelumnya sleep buta 2500 ms); batas waktu di waitFor.
  await waitFor(() => ev(`window.__sebelumMuatUlang !== true`), 30_000);
  await waitFor(() => ev(`!!document.querySelector("section[data-calc-equation]")`), 60_000);
  await sleep(600);
  check(`${tag}: tema ${theme}`, (await ev(`document.documentElement.dataset.theme ?? document.documentElement.className`)).includes(theme));
  check(`${tag}: tanpa scroll horizontal`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
  await ev(`document.querySelector("section[data-calc-equation]").scrollIntoView({ block: "center" })`);
  const s0 = await state();
  check(`${tag}: chip tersembunyi bawaan`, s0.exp === "false" && !s0.chips, JSON.stringify(s0));
  await shot(`${tag}-1-tersembunyi`);
  await ev(`document.querySelector("section[data-calc-equation] button[aria-expanded]").focus()`);
  await key("Enter", "Enter", 13);
  await sleep(300);
  const s1 = await state();
  check(`${tag}: Enter pada tombol membuka chip, hasil sama`, s1.exp === "true" && s1.chips && s1.sub === s0.sub, JSON.stringify(s1));
  await shot(`${tag}-2-terbuka`);
  await key(" ", "Space", 32);
  await sleep(300);
  check(`${tag}: Spasi menutup chip`, (await state()).exp === "false");
  await clickEl(`document.querySelector('section[data-calc-equation] [data-var="r"]')`);
  await sleep(400);
  const s2 = await state();
  check(`${tag}: klik simbol rumus membuka chip dan penyunting`, s2.exp === "true" && s2.chips && (await ev(`!!document.querySelector("section[data-calc-equation] input")`)), JSON.stringify(s2));
  await shot(`${tag}-3-klik-simbol`);
  const col = await ev(`(() => { const fg = getComputedStyle(document.body).color; const c = (el) => el && getComputedStyle(el).color; const root = document.querySelector("section[data-calc-equation]"); const chipVals = [...root.querySelectorAll('ul[aria-label="Formula variables"] li > * > span:last-child')]; return { fg, sub: c(root.querySelector(".calc-substitution")), chips: chipVals.map(c) }; })()`);
  const clk = await ev(`(() => { const c = (el) => el && getComputedStyle(el).color; const root = document.querySelector("section[data-calc-equation]"); return { sym: c(root.querySelector('[data-var="r"]')), label: c(root.querySelector("[data-calc-chip-label]")), derived: c(root.querySelector('ul[aria-label="Formula variables"] li:last-child > span > span')), line: getComputedStyle(root.querySelector('[data-var="r"]')).borderBottomStyle }; })()`);
  const green = "rgb(48, 209, 88)";
  check(`${tag}: simbol rumus dan label chip yang bisa diklik ${theme === "dark" ? "hijau" : "bukan hijau"} (${clk.sym}), garis bawah tetap ${clk.line}`, theme === "dark" ? clk.sym === green && clk.label === green && clk.line !== "none" : clk.sym !== green && clk.label !== green, JSON.stringify(clk));
  check(`${tag}: angka dinamis (substitusi + nilai chip) berwarna foreground utama ${col.fg}`, col.sub === col.fg && col.chips.length > 0 && col.chips.every((x) => x === col.fg), JSON.stringify(col));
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
  await ev(`location.hash = ${JSON.stringify(`#/chat?c=${convId}`)}`);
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
