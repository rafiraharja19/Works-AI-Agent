/**
 * Uji keadaan kartu 7.4 di Electron nyata lewat CDP: Answered, Expired, Cancelled, pil "Works is waiting for your answer" dan
 * placeholder composer per jenis kartu; terang dan gelap, 1280 dan 1712. DB SEMENTARA (WORKS_DATA_DIR); jawaban dicegat di klien
 * dan dijawab SSE yang tetap terbuka ("Oke.") (model tidak dipanggil).
 *
 *   node test/p7-4-keadaan-kartu-interaksi.mjs   (butuh `npm run build` di apps/ui; P74_OUT = folder screenshot)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p74-"));
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const seedCards = `
import sys, json, datetime
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db
from pending_tool_calls import save_pending_tool_call
def exp(delta):
    return (datetime.datetime.now(datetime.timezone.utc) + datetime.timedelta(seconds=delta)).strftime("%Y-%m-%dT%H:%M:%SZ")
def pending(title, text, questions):
    conv = db.insert("conversations", {"title": title})
    user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": text})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
    state = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": [{"text": text}]}, {"role": "model", "parts": [{"function_call": {"name": "ask_user_question", "args": {"questions": questions}}}]}], "model": "gemini-3.1-flash-lite", "system_instruction": "uji", "ask_round": 0, "tree_parent_id": user["id"], "tree_expected_leaf_id": user["id"]}
    save_pending_tool_call(conv["id"], "ask_user_question", state, questions=questions)
    return conv["id"]
def choice(title):
    return pending(title, "Rapikan modul laporan", [
        {"question": "How should I restructure the reports module?", "header": "Approach", "multiSelect": False, "options": [{"label": "Split by report type", "description": "One file per report; smallest diff per file"}, {"label": "Shared base class", "description": "Less duplication, touches every report"}]},
        {"question": "Include the CSV exporter?", "header": "Scope", "multiSelect": False, "options": [{"label": "Yes", "description": "Same PR"}, {"label": "No, later", "description": "Separate PR"}]}])
OPTS = [{"id": "approve", "label": "Allow once", "tone": "primary"}, {"id": "approve_session", "label": "Allow for this chat", "tone": "neutral"}, {"id": "deny", "label": "Deny", "tone": "neutral"}]
def approval(title, delta):
    return pending(title, "Bangun ulang", [{"question": "Allow Works to do this?\\nRun a command", "multiSelect": False, "options": OPTS, "kind": "approval", "header": "Approval", "expires_at": exp(delta), "tool": "run_shell", "target": "rm -rf build/ && npm run build", "reason": "Deletes generated files before rebuilding.", "detail": {"type": "command", "text": "rm -rf build/ && npm run build"}}])
confirm = pending("P74 confirm", "Siapkan PR", [{"question": "Open the PR now?\\nPushes branch refactor-reports and opens a draft PR.", "header": "Confirm", "multiSelect": False, "options": [{"label": "Open PR"}, {"label": "Not now"}]}])
print(",".join([choice("P74 choice"), confirm, approval("P74 approval", 600), approval("P74 expired", -60), choice("P74 answered"), choice("P74 cancelled")]))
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
const outDir = process.env.P74_OUT ?? join(repoRoot, "docs", "status", "uji-14b", "p7-4");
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
const shot = async (name) => writeFileSync(join(outDir, `p7-4-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const openChat = async (id, wait = "[data-question-card]") => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await waitFor(() => ev(`!!document.querySelector(${JSON.stringify(wait)})`), 30_000);
  await sleep(800);
};
const click = async (expr) => {
  const found = await ev(`(() => { const e = ${expr}; if (!e) return false; e.scrollIntoView({ block: "center" }); return true; })()`);
  if (!found) throw new Error(`elemen tidak ada: ${expr}`);
  await sleep(200);
  const [x, y] = await ev(`(() => { const r = (${expr}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  await sleep(300);
};
// Jawaban dicegat dan dijawab SSE yang tetap terbuka ("Oke."): kartu menjadi "Answered" tanpa memanggil model.
const hookFetch = () =>
  ev(`(() => { if (window.__sent) return; window.__sent = []; const f = window.fetch; window.fetch = (input, init) => { const body = typeof init?.body === "string" ? init.body : ""; if (body.includes('"selected"')) { window.__sent.push(body); const u = new URL(String(input.url ?? input)); f(u.origin + '/api/pending-tool-calls/' + JSON.parse(body).pending_id, { method: 'DELETE', headers: init.headers }); return Promise.resolve(new Response('data: {"type": "token", "text": "Oke."}' + String.fromCharCode(10, 10) + 'data: {"type": "done", "conversation_id": "' + new URLSearchParams(location.hash.split("?")[1]).get("c") + '", "message_id": null, "model": "uji", "route": null, "sources": null, "web_sources": null, "images": null, "message": "Oke."}' + String.fromCharCode(10, 10), { status: 200, headers: { "content-type": "text/event-stream" } })); } return f(input, init); }; })()`);
const card = `document.querySelector("[data-question-card]")`;
const btn = (text) => `[...document.querySelectorAll("[data-question-card] button")].find((b) => b.innerText.trim().startsWith(${JSON.stringify(text)}))`;
const placeholder = () => ev(`document.querySelector("[data-composer-input]").getAttribute("data-placeholder")`);
const pill = () =>
  ev(`(() => { const p = document.querySelector("[data-dock-hint] span"); if (!p) return null; const s = getComputedStyle(p); const r = p.getBoundingClientRect(); const d = document.querySelector("[data-dock]").getBoundingClientRect(); return { text: p.innerText.trim(), fs: s.fontSize, pad: s.padding, rad: s.borderTopLeftRadius, bw: s.borderTopWidth, arrow: !!p.querySelector("svg.lucide-arrow-up"), centered: Math.abs(r.left + r.width / 2 - (d.left + d.width / 2)) < 40 }; })()`);

async function suite(theme, width) {
  const tag = `${theme}-${width}`;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);

  // Pil + placeholder: Choice, Confirm, Approval
  for (const [name, idx, ph] of [["choice", 0, "Type your own answer"], ["confirm", 1, "Type your own answer"], ["approval", 2, "Tell Works what to do instead"]]) {
    await openChat(ids[idx]);
    const p = await pill();
    check(`${name}: pil 'Works is waiting for your answer' (12px, 4px 10px, bulat, hairline, arrow-up, tengah)`, p && p.text === "Works is waiting for your answer" && p.fs === "12px" && p.pad === "4px 10px" && parseFloat(p.rad) >= 99 && parseFloat(p.bw) < 1 && p.arrow && p.centered, JSON.stringify(p));
    check(`${name}: placeholder '${ph}'`, (await placeholder()) === ph, String(await placeholder()));
    if (name !== "confirm") await shot(`pil-${name}-${tag}`);
  }

  // Answered: dua langkah, Submit
  await openChat(ids[4]);
  await hookFetch();
  await click(`${card}.querySelectorAll("[data-option]")[0]`);
  await click(btn("Next"));
  await click(`${card}.querySelectorAll("[data-option]")[1]`);
  await click(btn("Submit"));
  await waitFor(() => ev(`!!document.querySelector("[data-ask-summary]")`), 10_000);
  if (process.env.P74_DEBUG) console.log(await ev(`document.querySelector("[data-chat-column]")?.innerText.slice(0, 600) ?? document.body.innerText.slice(0,600)`));
  const a = await ev(`(() => { const r = document.querySelector("[data-ask-summary]"); if (!r) return null; const s = r.querySelector("summary"); const cs = getComputedStyle(r); return { text: s.innerText.replace(/\\s+/g, " ").trim(), fs: cs.fontSize, bw: cs.borderTopWidth, bg: cs.backgroundColor, icon: !!s.querySelector("svg.lucide-circle-check"), card: !!document.querySelector("[data-question-card]") }; })()`);
  check("Answered: baris 13px tanpa kartu, ikon circle-check, 'Answered · Approach: … · Scope: … Show'", a && a.text === "Answered · Approach: Split by report type · Scope: No, later Show" && a.fs === "13px" && a.bw === "0px" && a.bg === "rgba(0, 0, 0, 0)" && a.icon && !a.card, JSON.stringify(a));
  check("Answered: pil hilang, placeholder 'Reply to Works…'", (await pill()) === null && (await placeholder()) === "Reply to Works…");
  await click(`document.querySelector("[data-ask-summary] summary")`);
  check("Answered: 'Show' membuka rincian", await ev(`document.querySelector("[data-ask-summary]").open === true && /How should/.test(document.querySelector("[data-ask-summary] dl").innerText)`));
  await shot(`answered-${tag}`);

  // Expired
  await openChat(ids[3]);
  const e = await ev(`(() => { const c = ${card}; const t = c.querySelector("[role=timer]"); const blk = c.querySelector(".opacity-40"); const p = c.querySelector("[role=status]"); return { timer: t?.innerText.trim(), clock: !!t?.querySelector("svg.lucide-clock-alert"), tfs: getComputedStyle(t).fontSize, head: c.firstElementChild.innerText.replace(/\\s+/g, " ").trim(), op: blk && getComputedStyle(blk).opacity, text: p?.innerText.trim(), opts: c.querySelectorAll("[data-option]").length }; })()`);
  check("Expired: 'Run command' + 'Expired' 13px, blok opacity .4, 'The command was not run', tanpa opsi", e.timer === "Expired" && e.clock && e.tfs === "13px" && /^Run command Expired$/.test(e.head) && e.op === "0.4" && e.text === "The command was not run" && e.opts === 0, JSON.stringify(e));
  check("Expired: tanpa pil", (await pill()) === null);
  await shot(`expired-${tag}`);

  // Cancelled: Stop saat kartu terbuka
  await openChat(ids[5]);
  await click(`document.querySelector('[aria-label="Stop answer"]')`);
  await waitFor(() => ev(`!!document.querySelector("[data-ask-cancelled]")`), 10_000);
  const c = await ev(`(() => { const r = document.querySelector("[data-ask-cancelled]"); if (!r) return null; const cs = getComputedStyle(r); return { text: r.innerText.trim(), fs: cs.fontSize, icon: !!r.querySelector("svg.lucide-circle-x"), card: !!document.querySelector("[data-question-card]") }; })()`);
  check("Cancelled: baris 13px, circle-x, 'Cancelled · <pertanyaan>', tanpa kartu", c && c.text === "Cancelled · How should I restructure the reports module?" && c.fs === "13px" && c.icon && !c.card, JSON.stringify(c));
  check("Cancelled: pil hilang, placeholder 'Reply to Works…'", (await pill()) === null && (await placeholder()) === "Reply to Works…");
  await shot(`cancelled-${tag}`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"])
    for (const width of [1280, 1712]) {
      ids = seedPy(); // Answered/Cancelled menghabiskan pending: benih baru tiap suite
      await sleep(500);
      await suite(theme, width);
    }
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
for (const item of failed) console.log(`  GAGAL: ${item.name} ${item.detail}`);
process.exit(failed.length ? 1 : 0);
