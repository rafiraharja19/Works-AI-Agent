/**
 * Uji interaksi L5.2b (pulihkan subagen/tugas latar/goal setelah muat ulang) di Electron nyata lewat CDP, terang dan gelap, 1280x800. Data seed SEMENTARA.
 * Seed: subagen + tugas latar bertaut ke giliran 1, goal ke giliran 2, plus satu run lama tanpa message_id.
 *
 *   node test/l5-2b-pulihkan-lanjut-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-l52b-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const titles = JSON.parse(execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_l5_2b.py"), "--data-dir", dataDir], { stdio: "pipe" }).toString().trim().split(String.fromCharCode(10)).pop());
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.L52B_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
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
const shot = async (name) => writeFileSync(join(outDir, `l5-2b-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

async function key(keyName, { ctrl = false, code = keyName, vk = 0, text } = {}) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: keyName, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: keyName, code, windowsVirtualKeyCode: vk });
}
async function mouse(type, x, y, buttons = 1) {
  await page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
}
async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  await mouse("mouseMoved", rect.x, rect.y, 0);
  await mouse("mousePressed", rect.x, rect.y);
  await mouse("mouseReleased", rect.x, rect.y, 0);
  return true;
}
const editorBox = `document.querySelector("[data-composer-input]")`;

async function suite(theme) {
  console.log(`
== tema ${theme} ==`);
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!!document.querySelector("[data-composer-input]")`), 40_000);
  await sleep(800);
  const row = `[...document.querySelectorAll("[data-sidebar-recents] button")].find((b) => b.innerText.includes("L52b"))`;
  check("buka percakapan seed L52b", await waitFor(() => click(row), 20_000));
  const rows = await waitFor(() => ev(`document.querySelectorAll("[data-activity-delegation]").length >= 1`), 20_000);
  check("baris delegasi (subagen + tugas latar) tampil setelah dibuka", Boolean(rows));
  await sleep(600);
  const where = await ev(`(() => { const d = document.querySelector("[data-activity-delegation]"); const msg = d?.closest("[id^=msg-]"); const text = msg?.innerText ?? ""; const all = [...document.querySelectorAll("[id^=msg-]")]; return { count: document.querySelectorAll("[data-activity-delegation]").length, inFirstBot: all.indexOf(msg) === 1, hasPeneliti: !!d?.querySelector("[data-activity-subagents]"), hasTugas: /Catat hasil ke berkas/.test(d?.innerText ?? ""), hasLama: /Run lama/.test(document.body.innerText.replace(/Recents[\s\S]*/, "")) }; })()`);
  check("subagen Peneliti dan tugas latar menempel di jawaban giliran 1 (bukan di giliran 2)", where.count === 1 && where.inFirstBot && where.hasPeneliti && where.hasTugas, JSON.stringify(where));
  check("run lama tanpa message_id tidak ditempel ke pesan mana pun", !(await ev(`[...document.querySelectorAll("[data-chat-column] [id^=msg-]")].some((m) => /Run lama/.test(m.innerText))`)));
  const goal = await ev(`(() => { const g = document.querySelector("[data-goal-divider]"); const msg = g?.closest("[id^=msg-]"); const all = [...document.querySelectorAll("[id^=msg-]")]; return g ? { text: g.innerText, idx: all.indexOf(msg), n: document.querySelectorAll("[data-goal-divider]").length } : null; })()`);
  check("pembatas goal tampil di jawaban giliran 2 (Goal · step 3/...)", Boolean(goal) && goal.n === 1 && goal.idx === 3 && /3\//.test(goal.text), JSON.stringify(goal));
  await shot(`${theme}-1-pulih`);
}

try {
  page = await waitFor(() => connectPage(port), 90_000);
  if (!page) throw new Error("halaman app://works tidak muncul dalam 90 dtk");
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split(String.fromCharCode(10)).slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`
${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
