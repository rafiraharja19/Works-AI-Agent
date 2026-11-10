/**
 * Uji kartu pertanyaan 7.2 (Choice 2 langkah dan Confirm) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712.
 * Dua percakapan dengan pertanyaan tertunda ditambahkan ke DB SEMENTARA (WORKS_DATA_DIR). Jawaban tidak dikirim ke model:
 * kartu hanya dibuka, dipilih, dan dinavigasi; "Submit" terakhir tidak diklik.
 *
 *   node test/p7-2-kartu-interaksi.mjs   (butuh `npm run build` di apps/ui; P72_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p72-"));
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const seedCards = `
import sys, json
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
from pending_tool_calls import save_pending_tool_call
def pending(title, text, questions):
    conv = db.insert("conversations", {"title": title})
    user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": text})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
    state = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": [{"text": text}]}, {"role": "model", "parts": [{"function_call": {"name": "ask_user_question", "args": {"questions": questions}}}]}], "model": "gemini-3.1-flash-lite", "system_instruction": "uji", "ask_round": 0, "tree_parent_id": user["id"], "tree_expected_leaf_id": user["id"]}
    save_pending_tool_call(conv["id"], "ask_user_question", state, questions=questions)
    return conv["id"]
choice = pending("P72 choice", "Rapikan modul laporan", [
    {"question": "How should I restructure the reports module?", "header": "Approach", "multiSelect": False, "options": [{"label": "Split by report type", "description": "One file per report; smallest diff per file"}, {"label": "Shared base class", "description": "Less duplication, touches every report"}]},
    {"question": "Include the CSV exporter?", "header": "Scope", "multiSelect": False, "options": [{"label": "Yes", "description": "Same PR"}, {"label": "No, later", "description": "Separate PR"}]}])
confirm = pending("P72 confirm", "Siapkan PR", [
    {"question": "Open the PR now?\\nPushes branch refactor-reports and opens a draft PR.", "header": "Confirm", "multiSelect": False, "options": [{"label": "Open PR"}, {"label": "Not now"}]}])
print(choice + "," + confirm)
`;
const seedPy = () => execFileSync(python, ["-I", "-c", seedCards], { env: { ...process.env, WORKS_DATA_DIR: dataDir }, encoding: "utf8" }).trim().split("\n").pop().split(",");
let ids = [];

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
const outDir = process.env.P72_OUT ?? join(repoRoot, "docs", "status", "uji-14b", "p7-2");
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
const shot = async (name) => writeFileSync(join(outDir, `p7-2-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const openChat = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await waitFor(() => ev(`!!document.querySelector("[data-question-card]")`), 30_000);
  await sleep(800);
};
const card = `document.querySelector("[data-question-card]")`;
const btn = (re) => `[...(${card}?.querySelectorAll("button") ?? [])].find((b) => ${re}.test(b.innerText))`;
const click = async (expr) => {
  const found = await ev(`(() => { const e = ${expr}; if (!e) return false; e.scrollIntoView({ block: "center" }); return true; })()`);
  if (!found) throw new Error(`elemen tidak ada: ${expr}`);
  await sleep(200);
  const [x, y] = await ev(`(() => { const r = (${expr}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  await sleep(250);
};
const opt = (n) => `${card}.querySelectorAll("[data-option]")[${n}]`;
const sel = (n) => ev(`${opt(n)}?.getAttribute("aria-checked") === "true"`);
const text = () => ev(`${card}?.innerText.replace(/\\s+/g, " ") ?? ""`);

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);

  // Choice, langkah 1
  await openChat(ids[0]);
  const g = await ev(`(() => { const c = ${card}; const cs = getComputedStyle(c); const o = c.querySelector("[data-option]"); const os = getComputedStyle(o); const n = o.querySelector("span"); return { minH: cs.minHeight, radius: cs.borderTopLeftRadius, pad: cs.padding, bw: cs.borderTopWidth, optBw: os.borderTopWidth, optRad: os.borderTopLeftRadius, optPad: os.padding, gap: getComputedStyle(o.parentElement).rowGap, numW: n.getBoundingClientRect().width, numRad: getComputedStyle(n).borderTopLeftRadius, closeBtn: !!c.querySelector("button[aria-label*='Skip']"), hdr: c.children[1].innerText.replace(/\\s+/g, " ") }; })()`);
  check("kartu: tanpa min-height; radius 12; padding 14px 16px; hairline", g.minH === "0px" && g.radius === "12px" && g.pad === "14px 16px" && parseFloat(g.bw) < 1, JSON.stringify(g));
  check("opsi: tombol terpisah hairline radius 8, padding, jarak 6px; nomor 20px radius 8 (token kontrol; mockup 6 tanpa token)", parseFloat(g.optBw) < 1 && g.optRad === "8px" && g.optPad === "8px 10px" && g.gap === "6px" && g.numW === 20 && g.numRad === "8px", JSON.stringify(g));
  check("judul pertanyaan berat 500 (mockup)", (await ev(`getComputedStyle(${card}.querySelector("[id]:not(.sr-only):is(p)")).fontWeight`)) === "500");
  check("header berisi label + '1 of 2'; tanpa × skip", /Approach/.test(g.hdr) && !g.closeBtn, g.hdr);
  const tx = await text();
  check("langkah 1: 'Other…' ada; tanpa Back", /Other…/.test(tx) && !(await ev(`!!${btn("/^Back$/")}`)), tx);
  await shot(`choice-1-${tag}`);

  // Galat tanpa pilihan
  await click(btn("/Next/"));
  check("Next tanpa pilihan: galat inline 'Choose an option first', tetap di langkah 1", /Choose an option first/.test(await text()) && /How should I restructure/.test(await text()));
  await shot(`choice-galat-${tag}`);
  await click(opt(0));
  check("memilih opsi: terpilih (aria-checked), galat hilang, label tidak tebal", (await sel(0)) && !/Choose an option first/.test(await text()) && (await ev(`getComputedStyle(${opt(0)}.querySelectorAll("span")[1].firstElementChild).fontWeight`)) === "400");
  const selStyle = await ev(`(() => { const s = getComputedStyle(${opt(0)}); return { border: s.borderTopColor, bg: s.backgroundColor }; })()`);
  check("terpilih: latar tint accent (bukan putih/hitam polos)", selStyle.bg.startsWith("rgba(") && !selStyle.bg.endsWith(", 0)"), JSON.stringify(selStyle));
  await shot(`choice-terpilih-${tag}`);

  // Langkah 2, Back, Submit
  await click(btn("/Next/"));
  check("Next: langkah 2 ('2 of 2', Back, Submit)", /2 of 2/.test(await text()) && !!(await ev(`!!${btn("/^Back$/")}`)) && !!(await ev(`!!${btn("/Submit/")}`)));
  await shot(`choice-2-${tag}`);
  await click(btn("/^Back$/"));
  check("Back: langkah 1 dengan pilihan tersimpan", /1 of 2/.test(await text()) && (await sel(0)));
  await click(btn("/Next/"));
  await click(btn("/Submit/")); // tanpa pilihan di langkah 2: galat, tidak terkirim
  check("Submit tanpa pilihan langkah 2: galat inline, kartu tetap", /Choose an option first/.test(await text()) && !!(await ev(`!!${card}`)));
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "2", code: "Digit2", text: "2", windowsVirtualKeyCode: 50 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "2", code: "Digit2", windowsVirtualKeyCode: 50 });
  await sleep(250);
  check("angka 2 memilih opsi ke-2 (kartu terfokus)", await sel(1));

  // Confirm
  await openChat(ids[1]);
  const c = await ev(`(() => { const c = ${card}; const ps = [...c.querySelectorAll("button")].map((b) => b.innerText.replace(/\\s+/g, " ").trim()); const title = c.querySelector("p:not(.sr-only)"); return { btns: ps, titleSize: getComputedStyle(title).fontSize, radios: c.querySelectorAll("[role=radio]").length, minH: getComputedStyle(c).minHeight }; })()`);
  check("Confirm: judul 15px, tombol utama 'Open PR' + 'Ctrl ⏎' dan 'Not now', tanpa baris opsi", c.titleSize === "15px" && c.btns.some((b) => /^Open PR.*Ctrl/.test(b)) && c.btns.includes("Not now") && c.radios === 0 && c.minH === "0px", JSON.stringify(c));
  check("Confirm: 'Not now' latar transparan", (await ev(`getComputedStyle(${btn("/^Not now$/")}).backgroundColor`)) === "rgba(0, 0, 0, 0)");
  check("Confirm: judul berat 500", (await ev(`getComputedStyle(${card}.querySelector("p:not(.sr-only)")).fontWeight`)) === "500");
  check("Confirm: deskripsi tampil", /Pushes branch refactor-reports/.test(await text()));
  await shot(`confirm-${tag}`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  ids = seedPy();
  await sleep(500);
  for (const theme of ["light", "dark"]) for (const width of [1280, 1712]) await suite(theme, width);
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
