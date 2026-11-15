/**
 * Uji interaksi 14b-L L7.4 (judul memudar saat menunggu input) di Electron nyata lewat CDP, terang + gelap, 1280.
 * Satu percakapan dengan pertanyaan tertunda + ai_status awaiting_input di DB SEMENTARA (WORKS_DATA_DIR). Jawaban tidak dikirim.
 *
 *   node test/l7-4-pudar-judul-interaksi.mjs   (butuh `npm run build` di apps/ui; L74_OUT = folder screenshot)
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
const agentDir = join(repoRoot, "services", "agent");
const dataDir = mkdtempSync(join(tmpdir(), "works-l74-"));
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const TITLE = "L74 menunggu jawaban";
const seed = `
import sys
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
from pending_tool_calls import save_pending_tool_call
text = "Rapikan modul laporan"
questions = [{"question": "How should I restructure the reports module?", "header": "Approach", "multiSelect": False, "options": [{"label": "Split by report type", "description": "One file per report"}, {"label": "Shared base class", "description": "Less duplication"}]}]
conv = db.insert("conversations", {"title": ${JSON.stringify(TITLE)}})
user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": text})
db.execute("UPDATE conversations SET active_leaf_id = ?, ai_status = 'awaiting_input', ai_status_at = ? WHERE id = ?", (user["id"], db.now_iso(), conv["id"]))
state = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": [{"text": text}]}, {"role": "model", "parts": [{"function_call": {"name": "ask_user_question", "args": {"questions": questions}}}]}], "model": "gemini-3.1-flash-lite", "system_instruction": "uji", "ask_round": 0, "tree_parent_id": user["id"], "tree_expected_leaf_id": user["id"]}
save_pending_tool_call(conv["id"], "ask_user_question", state, questions=questions)
print(conv["id"])
`;
let convId = "";
const seedPy = () => execFileSync(python, ["-I", "-c", seed], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, encoding: "utf8" }).trim().split("\n").pop();

const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.L74_OUT ?? join(here, "out", "shots");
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
const shot = async (name) => {
  await page.send("Page.bringToFront").catch(() => {});
  writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
};
const sidebarTitle = `[...document.querySelectorAll("aside button, nav button")].find((b) => b.textContent.trim() === ${JSON.stringify(TITLE)})`;
const toolbarTitle = `[...document.querySelectorAll("h1")].find((h) => h.textContent.trim() === ${JSON.stringify(TITLE)})`;
const info = (expr) => ev(`(() => { const e = ${expr}; if (!e) return null; const s = getComputedStyle(e); return { cls: e.className, anim: s.animationName, dur: s.animationDuration, op: s.opacity }; })()`);

async function suite(theme) {
  console.log(`\n== ${theme} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  for (const motion of ["full", "reduced"]) {
    await ev(`localStorage.setItem("works.motion", ${JSON.stringify(motion)})`);
    await ev(`location.hash = "#/chat?c=${convId}"`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
    await waitFor(() => ev(`!!document.querySelector("[data-question-card]")`), 30_000);
    await ev(`document.documentElement.setAttribute("data-motion", ${JSON.stringify(motion)})`);
    await waitFor(() => ev(`!!(${sidebarTitle})`), 15_000);
    await sleep(500);
    const side = await info(sidebarTitle);
    const bar = await info(toolbarTitle);
    console.log("  hint:", await ev(`document.body.innerText.includes("waiting for your answer")`), "h1:", await ev(`[...document.querySelectorAll("h1")].map((h) => h.className + "|" + h.textContent).join(" ;; ")`));
    const dot = await ev(`!!document.querySelector("[data-conv-dot=awaiting_input]")`);
    console.log("  sidebar:", JSON.stringify(side), " toolbar:", JSON.stringify(bar));
    if (motion === "full") {
      check("full: judul sidebar + toolbar beranimasi title-fade 1.2s", side?.anim === "title-fade" && bar?.anim === "title-fade" && side.dur === "1.2s" && bar.dur === "1.2s");
      const ops = new Set();
      for (let i = 0; i < 12; i++) {
        ops.add(Math.round((await info(toolbarTitle)).op * 10));
        await sleep(150);
      }
      check("full: opacity benar-benar berubah (pudar terjadi)", ops.size > 1 && Math.min(...ops) <= 5, [...ops].join(","));
    } else {
      check("reduced: judul statis (tanpa animasi), titik waiting tetap ada", side?.anim === "none" && bar?.anim === "none" && side.op === "1" && dot);
    }
    await shot(`${theme}-${motion}-waiting`);
  }
  await ev(`document.documentElement.setAttribute("data-motion", "full")`);
  await ev(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "New chat")?.click()`);
  await sleep(1000);
  check("chat baru (tidak waiting): toolbar tanpa title-fade", await ev(`!document.querySelector("h1.title-fade") && !!document.querySelector("h1")`));
}

try {
  const end = Date.now() + 90_000;
  while (!(await listTargets(port).then((t) => t.some((x) => x.url.startsWith("app://works/"))).catch(() => false))) {
    if (Date.now() > end) throw new Error("jendela Works tidak muncul");
    await sleep(300);
  }
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await waitFor(() => ev(`!!window.works?.apiBase`), 60_000);
  convId = seedPy(); // setelah backend siap: sapuan startup tidak menghapus pertanyaan tertunda
  await sleep(500);
  for (const theme of ["light", "dark"]) await suite(theme);
} catch (error) {
  console.error("GAGAL:", error?.stack ?? error);
  results.push({ name: "skrip", ok: false });
} finally {
  try {
    await ev(`window.works.desktop.quit()`);
  } catch {
    /* sudah mati */
  }
  await sleep(2000);
  try {
    execFileSync("taskkill", ["/pid", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    /* sudah mati */
  }
}
const bad = results.filter((r) => !r.ok);
console.log(`\n${results.length - bad.length}/${results.length} OK`);
process.exit(bad.length ? 1 : 0);
