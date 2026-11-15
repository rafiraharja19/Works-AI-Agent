/**
 * Uji pulihkan preferensi tersimpan (L5.2) di Electron nyata via CDP (data seed SEMENTARA), terang + gelap, 1280x800.
 *   node test/l5-2-pulihkan-sesi-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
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
const dataDir = mkdtempSync(join(tmpdir(), "works-l52-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
// Pasang preferensi tersimpan pada pesan bot milik percakapan seed (DB sementara) supaya session-state punya data.
const seedInfo = execFileSync(python, ["-I", "-c", `import sqlite3,sys
c=sqlite3.connect(sys.argv[1]);r=c.execute("select m.conversation_id,m.id from messages m where m.role in ('assistant','bot') order by m.created_at limit 1").fetchone()
c.execute("insert into account_preferences(id,preference_key,preference_value,source_conversation_id,source_message_id,version) values('p1','language',json_quote('Indonesian'),?,?,3)",r);c.commit();print(r[0]+' '+r[1])`, join(dataDir, "works.db")]).toString().trim();
const [convId, msgId] = seedInfo.split(" ");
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
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat?c=${convId}"`);
  await page.send("Page.reload");
  const ok = await waitFor(() => ev(`[...document.querySelectorAll("li")].some((x) => /language: Indonesian/.test(x.textContent))`));
  check("muat ulang dengan ?c=: preferensi tersimpan kembali di pesan bot", !!ok);
  await sleep(400);
  const undo = await waitFor(async () => { const n = await ev(`(() => { const row = [...document.querySelectorAll("li")].find((x) => /language: Indonesian/.test(x.textContent)); return row ? row.querySelectorAll("button").length : -1; })()`); return n === 0 ? "0" : null; }, 5000) ?? "ada Undo / baris hilang";
  check("baris pulihan tanpa tombol Undo", undo === "0", undo);
  await shot("l5-2-" + theme);
}
try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await sleep(4000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, String(error.stack).slice(0, 300));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
