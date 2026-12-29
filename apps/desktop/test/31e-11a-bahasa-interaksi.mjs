/**
 * Uji interaksi 31e.11a (Answer language, Settings Personal) di Electron nyata, terang dan gelap, 720 dan 1280.
 * Data SEMENTARA (WORKS_DATA_DIR); tidak menyentuh %APPDATA%\Works.
 *
 *   node test/31e-11a-bahasa-interaksi.mjs   (butuh `npm run build` di apps/ui; A223_OUT = folder tangkapan layar)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";
import { stateOf, trigger } from "./select.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-31e-11a-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
env.WORKS_UI_DIR ??= join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const outDir = process.env.A223_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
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
    await sleep(200);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const NAME = "Answer language";
const option = (label) => `[...document.querySelectorAll("[role=listbox] [role=option]")].find((o) => o.textContent.startsWith(${JSON.stringify(label)}))`;
const state = () => ev(stateOf(NAME));
const click = async (pick) => {
  const r = await ev(`(() => { const el = (${pick}); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]])
    await page.send("Input.dispatchMouseEvent", { type, x: r.x, y: r.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  await sleep(300);
};
const stored = () => ev(`fetch(window.works.apiBase + "/api/memory/preferences", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json()).then((d) => d.preferences.find((p) => p.key === "response_language")?.value ?? "none")`);
const open = async () => {
  await ev(`location.hash = "#/settings?section=personal"`);
  await sleep(500);
  await page.send("Page.reload");
  await sleep(1500);
  if (!(await waitFor(() => state()))) {
    console.log(await ev("location.href + ' | ' + document.body.innerText.slice(0, 300)"));
  }
  await sleep(500);
};
const choose = async (label, value) => {
  await click(trigger(NAME));
  await click(option(label));
  check(`${label}: tersimpan "${value}"`, !!(await waitFor(async () => (await stored()) === value, 5000)), String(await stored()));
  await open();
  check(`${label}: bertahan sesudah muat ulang`, (await state())?.checked[0]?.startsWith(label), JSON.stringify(await state()));
};
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90_000);
  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", "${theme}"), window.works.desktop.setTheme("${theme}"))`);
    for (const width of [720, 1280]) {
      console.log(`\n== ${theme} ${width} ==`);
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await open();
      check("bawaan: Same as my message, tanpa preferensi", (await state())?.checked[0]?.startsWith("Same as my message") && (await stored()) === "none");
      check("tanpa luap horizontal", await ev("document.documentElement.scrollWidth <= innerWidth"));
      await shot(`${theme}-${width}`);
      await click(trigger(NAME));
      await shot(`${theme}-${width}-menu`);
      await click(trigger(NAME));
      await choose("Indonesian", "id");
      await choose("English", "en");
      await choose("Same as my message", "none");
    }
  }
} catch (error) {
  check("skrip selesai tanpa galat", false, error.stack ?? String(error));
} finally {
  electron.kill();
  console.log(`\ngagal: ${failed}`);
  process.exit(failed ? 1 : 0);
}
