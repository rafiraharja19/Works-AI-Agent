/**
 * Uji kartu Plan 7.6c (.plan: judul, langkah, meta, 4 tombol) di Electron nyata lewat CDP, terang dan gelap, 1280 dan 1712.
 * Percakapan dengan kartu Plan tertunda ditambahkan ke DB SEMENTARA (WORKS_DATA_DIR). Jawaban dicegat di klien (dicatat lalu ditolak 500):
 * model tidak dipanggil dan pending tidak habis.
 *
 *   node test/p7-6c-kartu-izin-interaksi.mjs   (butuh `npm run build` di apps/ui; P76C_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p76c-"));
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const seedCards = `
import sys, json
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
from pending_tool_calls import save_pending_tool_call
TEXT = "\\n".join(["Goal: Arsipkan backup lama", "", "Steps:", "1. Buat checkpoint untuk D:\\\\Backup dan D:\\\\Arsip.", "   path: D:\\\\Backup", "2. Pindahkan 126 berkas berumur > 90 hari ke D:\\\\Arsip\\\\2026.", "   run: move_files", "3. Hapus 9 duplikat yang hash-nya sama.", "4. Tampilkan ringkasan dan ukuran yang dibebaskan.", "", "Risks:", "- Medium: deletes 9 files", "", "Rollback: Restore checkpoint from Changes"])
OPTS = [{"id": "run_manual", "label": "Run in Manual", "tone": "primary"}, {"id": "run_auto", "label": "Run in Auto", "tone": "neutral"}, {"id": "revise", "label": "Revise", "tone": "neutral"}, {"id": "cancel", "label": "Cancel", "tone": "neutral"}]
def pending(title, text):
    questions = [{"question": "Review this plan. Nothing has been changed yet.\\n\\n" + TEXT, "multiSelect": False, "options": OPTS, "kind": "plan", "header": "Plan", "detail": {"type": "text", "text": TEXT}}]
    conv = db.insert("conversations", {"title": title})
    user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": text})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
    state = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": [{"text": text}]}, {"role": "model", "parts": [{"function_call": {"name": "ask_user_question", "args": {"questions": questions}}}]}], "model": "gemini-3.1-flash-lite", "system_instruction": "uji", "ask_round": 0, "tree_parent_id": user["id"], "tree_expected_leaf_id": user["id"]}
    save_pending_tool_call(conv["id"], "ask_user_question", state, questions=questions)
    return conv["id"]
print(",".join(pending("P76C " + n, "Rapikan folder backup") for n in ("shot", "manual", "auto", "revise", "cancel")))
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
const outDir = process.env.P76C_OUT ?? join(repoRoot, "docs", "status", "uji-14b", "p7-6c");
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
const shot = async (name) => writeFileSync(join(outDir, `p7-6c-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const openChat = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await waitFor(() => ev(`!!document.querySelector("[data-question-card]")`), 30_000);
  await sleep(800);
};
const card = `document.querySelector("[data-question-card]")`;
const block = `${card}.querySelector("[data-detail] .thin")`;
const opt = (n) => `${card}.querySelectorAll("[data-option]")[${n}]`;
const click = async (expr) => {
  const found = await ev(`(() => { const e = ${expr}; if (!e) return false; e.scrollIntoView({ block: "center" }); return true; })()`);
  if (!found) throw new Error(`elemen tidak ada: ${expr}`);
  await sleep(200);
  const [x, y] = await ev(`(() => { const r = (${expr}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  await sleep(250);
};
// Jawaban dicegat di klien (dicatat lalu ditolak 500): model tidak dipanggil dan pending di DB tidak habis.
const hookFetch = () =>
  ev(`(() => { if (window.__sent) return; window.__sent = []; const f = window.fetch; window.fetch = (input, init) => { const body = typeof init?.body === "string" ? init.body : ""; if (body.includes('"selected"')) { window.__sent.push(body); return Promise.resolve(new Response("{}", { status: 500 })); } return f(input, init); }; })()`);
const sent = () => ev(`JSON.stringify(window.__sent ?? [])`);

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`
== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await openChat(ids[0]);
  const g = await ev(`(() => { const c = ${card}; const cs = getComputedStyle(c); const h = c.querySelector("h4"); const hs = getComputedStyle(h); const ol = c.querySelector("ol"); const os = getComputedStyle(ol); const dl = c.querySelector("dl"); const ds = getComputedStyle(dl); const btns = [...c.querySelectorAll("[data-options] button")]; const bs = getComputedStyle(btns[0]); const b1 = getComputedStyle(btns[1]); return { radius: cs.borderTopLeftRadius, pad: cs.padding, bw: cs.borderTopWidth, h4: hs.fontSize + "/" + hs.fontWeight, icon: !!h.querySelector("svg"), title: h.innerText, olFs: os.fontSize, olLh: os.lineHeight, items: ol.children.length, cols: ds.gridTemplateColumns, labels: [...dl.querySelectorAll("dt")].map((e) => e.innerText), btnFs: bs.fontSize, btnPad: bs.padding, gap: getComputedStyle(btns[0].parentElement).columnGap, labelsBtn: btns.map((b) => b.innerText), priBg: bs.backgroundColor, secBg: b1.backgroundColor, secBorder: b1.borderTopWidth, skip: /Skip|Next/.test(c.innerText), hits: btns.every((b) => b.hasAttribute("data-hit")) }; })()`);
  check("kartu: radius 12, padding 12px 14px, hairline", g.radius === "12px" && g.pad === "12px 14px" && parseFloat(g.bw) < 1, JSON.stringify(g));
  check("h4 14/500 berikon, judul 'Plan · …'", g.h4 === "14px/500" && g.icon && g.title === "Plan · Arsipkan backup lama", `${g.h4} ${g.title}`);
  check("ol 13px, line-height 1.7 (22.1px), 4 langkah", g.olFs === "13px" && Math.abs(parseFloat(g.olLh) - 22.1) < 0.2 && g.items === 4, `${g.olFs} ${g.olLh} ${g.items}`);
  check("meta grid 70px/1fr: Touches, Risk, Undo", /^70px /.test(g.cols) && g.labels.join() === "Touches,Risk,Undo", `${g.cols} ${g.labels}`);
  check("tombol 12px, padding 6px 12px, gap 6px, urutan mockup", g.btnFs === "12px" && g.btnPad === "6px 12px" && g.gap === "6px" && g.labelsBtn.join("|") === "Approve and run|Run in Auto|Revise|Cancel", JSON.stringify(g.labelsBtn));
  check("utama terisi, lainnya hairline; tanpa Skip/Next; semua data-hit", g.priBg !== g.secBg && parseFloat(g.secBorder) < 1 && !g.skip && g.hits);
  await shot(`plan-${tag}`);
  const cases = [[1, "Run in Manual", 0], [2, "Run in Auto", 1], [3, "Revise", 2], [4, "Cancel", 3]];
  for (const [id, expected, index] of cases) {
    await openChat(ids[id]);
    await hookFetch();
    await click(`${card}.querySelectorAll("[data-options] button")[${index}]`);
    await sleep(500);
    const body = await sent();
    check(`klik tombol ${index + 1} mengirim '${expected}'`, body.includes(`\\"selected\\":[\\"${expected}\\"]`), body.slice(0, 160));
  }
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
