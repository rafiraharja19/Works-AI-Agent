/**
 * Uji Tasks segmen + Activity (L4.7c) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1280x800.
 *   node test/l4-7c-activity-chip-cari-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const dataDir = mkdtempSync(join(tmpdir(), "works-l47c-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir, "--demo"], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
execFileSync(python, ["-I", join(here, "l4-7a-tasks-activity-seed.py"), dataDir], { stdio: "pipe", encoding: "utf8" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = process.env.WORKS_SHOT_DIR || join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (e) => page.evaluate(e);
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function key(k, { ctrl = false, shift = false, code = k, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: k, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: k, code, windowsVirtualKeyCode: vk });
}
const rows = () => ev(`[...document.querySelectorAll("main button, main a")].filter((x) => /Review changes|Open conversation/.test(x.textContent)).length`);
const titles = () => ev(`document.body.innerText`);
const chip = (label) => ev(`(() => { const b = [...document.querySelectorAll('[aria-label="Activity category"] button')].find((x) => x.textContent.trim().startsWith(${JSON.stringify(label)})); if (b) b.click(); return b ? b.textContent.trim() : ""; })()`);
const count = () => ev(`document.querySelector('[role=search] [role=status]')?.textContent ?? ""`);
async function typeSearch(text) {
  await ev(`(() => { const i = document.querySelector('input[aria-label="Search activity"]'); i.focus(); const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set; set.call(i, ${JSON.stringify(text)}); i.dispatchEvent(new Event("input", { bubbles: true })); })()`);
  await sleep(200);
}
async function suite(theme) {
  console.log("== " + theme + " ==");
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.removeItem("works.developerMode"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/tasks?tab=activity"`);
  await page.send("Page.reload");
  const ok = await waitFor(() => ev(`/Subagent: /.test(document.body.innerText) && /Agent: claude/.test(document.body.innerText)`));
  check("Activity memuat run subagen + agent coding", !!ok);
  await waitFor(() => ev(`!!document.querySelector('[aria-label="Activity category"]') && /of 5/.test(document.body.innerText)`));
  const chips = await ev(`[...document.querySelectorAll('[aria-label="Activity category"] button')].map((x) => x.textContent.replace(/ +/g, " ").trim()).join("|")`);
  check("5 chip kategori berhitungan", /^All \d+\|Chats \d+\|Jobs \d+\|Subagents \d+\|Coding agents \d+$/.test(chips), chips);
  const total = await count();
  check("hitungan N of M", /^\d+ of \d+$/.test(total), total);
  await shot("activity-" + theme);
  await chip("Coding agents");
  await sleep(200);
  const t1 = await titles();
  check("chip Coding agents hanya menampilkan run agent coding", /Agent: claude/.test(t1) && !/Subagent: /.test(t1) && (await ev(`document.querySelector('[aria-label="Activity category"] [aria-pressed=true]').textContent`)).startsWith("Coding agents"), await count());
  await shot("chip-coding-" + theme);
  await chip("Subagents");
  await sleep(200);
  const t2 = await titles();
  check("chip Subagents hanya menampilkan run subagen", /Subagent: /.test(t2) && !/Agent: claude/.test(t2));
  await chip("All");
  await typeSearch("Subagent");
  const t3 = await titles();
  check("cari memfilter daftar", /Subagent: /.test(t3) && !/Agent: claude/.test(t3), await count());
  await chip("Coding agents");
  await sleep(200);
  check("chip + cari tanpa irisan = No results", /No results/.test(await titles()), await count());
  await shot("noresults-" + theme);
  await typeSearch("");
  await chip("All");
}
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
