/**
 * Uji Tasks segmen + Activity (L4.7a) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1280x800.
 *   node test/l4-7a-tasks-activity-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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
const dataDir = mkdtempSync(join(tmpdir(), "works-l47a-"));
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
async function suite(theme) {
  console.log("== " + theme + " ==");
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.removeItem("works.developerMode"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/tasks?tab=activity"`);
  await page.send("Page.reload");
  const ok = await waitFor(() => ev(`/Subagent: /.test(document.body.innerText) && /Agent: claude/.test(document.body.innerText)`));
  check("Activity memuat run subagen + agent coding", !!ok);
  const seg = await waitFor(() => ev(`[...document.querySelectorAll('[aria-label="Task sections"] [role=radio]')].map((x) => x.textContent).join("|")`));
  check("5 segmen tanpa Audit log (Developer mode mati)", seg === "Scheduled|Reminders|Workflows|Activity|Notifications", seg);
  await shot("activity-" + theme);
  await ev(`[...document.querySelectorAll("button")].find((x) => /Review changes/.test(x.textContent)).click()`);
  const dlg = await waitFor(() => ev(`!!document.querySelector('[role=dialog]') && /1 file changed/.test(document.querySelector('[role=dialog]').innerText) && /dict/.test(document.querySelector('[role=dialog]').innerText)`));
  check("dialog detail kode menampilkan diff", !!dlg, String(await ev(`document.querySelector("[role=dialog]")?.innerText?.slice(0, 200)`)).replace(/\s+/g, " "));
  await sleep(400);
  await shot("dialog-" + theme);
  await key("Escape", { code: "Escape", vk: 27 });
  check("Esc menutup dialog", !!(await waitFor(() => ev(`!document.querySelector('[role=dialog]')`), 5000)));
  await ev(`localStorage.setItem("works.developerMode", "1")`);
  await page.send("Page.reload");
  const seg2 = await waitFor(() => ev(`(() => { const t = [...document.querySelectorAll('[aria-label="Task sections"] [role=radio]')].map((x) => x.textContent).join("|"); return /Audit log/.test(t) ? t : ""; })()`));
  check("Developer mode menambah Audit log", seg2 === "Scheduled|Reminders|Workflows|Activity|Notifications|Audit log", seg2);
  await ev(`localStorage.removeItem("works.developerMode")`);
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
