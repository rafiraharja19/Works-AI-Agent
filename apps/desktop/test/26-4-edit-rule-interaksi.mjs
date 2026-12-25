/**
 * Uji panel "Always allow… / Edit rule" (26.4) di Electron nyata lewat CDP: terang dan gelap, lebar 720, 1280, 1920.
 * Kartu dibuat oleh backend asli (`tools_local.dispatch_local_tool_call`) di DB SEMENTARA; pratinjau aturan memakai backend asli.
 * Hanya POST jawaban/aturan yang dicegat di klien (dicatat; 500 lalu SSE palsu): model tidak dipanggil dan perintah tidak dijalankan.
 *
 *   node test/26-4-edit-rule-interaksi.mjs   (butuh `npm run build` di apps/ui; P264_OUT = folder screenshot)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets } from "./cdp.mjs";
import { option, trigger } from "./select.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const agentDir = join(repoRoot, "services", "agent");

const dataDir = mkdtempSync(join(tmpdir(), "works-264-"));
const workRoot = mkdtempSync(join(tmpdir(), "works-264-proj-"));
const workDir = join(workRoot, "invoices");
mkdirSync(workDir);
const backendEnv = { ...process.env, WORKS_DATA_DIR: dataDir };
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });

const seedCards = `
import sys
sys.path.insert(0, ${JSON.stringify(agentDir)})
from store import db, audit
import model_registry, pending_tool_calls, run_context, tools_local
work = ${JSON.stringify(workDir)}
audit.add_folder(work, "readwrite")
def pending(title, text, tool, args):
    conv = db.insert("conversations", {"title": title})
    cid = str(conv["id"])
    user = db.insert("messages", {"conversation_id": cid, "role": "user", "content": text})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], cid))
    run_context.set_current(run_context.RunContext(channel="desktop", task_id="t-" + cid, conversation_id=cid))
    approval = tools_local.dispatch_local_tool_call(tool, args)[0]["__approval__"]
    question = approval.pop("question")
    state = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": [{"text": text}]}], "model": next(iter(model_registry.MODELS)), "fallback_model": None, "system_instruction": "uji", "max_output_tokens": max(model_registry.OUTPUT_BUDGET_TOKENS.values()), "quality_gate": None, "ask_round": 0, "tree_parent_id": user["id"], "tree_expected_leaf_id": user["id"], "approval": {**approval, "results": [None], "slot": 0}}
    pending_tool_calls.save_pending_tool_call(cid, "ask_user_question", state, questions=question["questions"])
    return cid
shell = {"command": "npm test -- --watch", "cwd": work}
print(",".join([
    pending("Run the tests", "Run the invoice tests", "run_shell", shell),
    pending("Clean the build", "Clean the build folder", "run_shell", {"command": "Remove-Item -Recurse -Force build", "cwd": work}),
    pending("Write the report", "Write the report", "write_file", {"path": work + "\\\\report.txt", "content": "Total: 42\\n"}),
    pending("Run the tests again", "Run the tests again", "run_shell", shell),
]))
`;
const seed = () => execFileSync(python, ["-I", "-c", seedCards], { env: backendEnv, encoding: "utf8" }).trim().split(/\r?\n/).pop().split(",");

// Jawaban palsu tidak sampai ke server, jadi baris pending dibuang sendiri (seperti sesudah resume asli).
const dropPending = (cid) => execFileSync(python, ["-I", "-c", `import sys; sys.path.insert(0, ${JSON.stringify(agentDir)}); import pending_tool_calls as p; p.delete_pending_tool_call(p.load_conversation_pending_question(sys.argv[1])["id"])`, cid], { env: backendEnv });

const port = await freePort();
const env = { ...backendEnv, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
env.WORKS_UI_DIR ??= join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${ok || !detail ? "" : ` — ${detail}`}`);
};
const outDir = process.env.P264_OUT ?? join(repoRoot, "docs", "design", "screenshots", "fase-26-4");
mkdirSync(outDir, { recursive: true });
let page;
const consoleErrors = [];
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
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const card = `document.querySelector("[data-question-card]")`;
const panel = `document.querySelector("[data-rule-panel]")`;
const button = (label) => `[...document.querySelectorAll("button")].find((b) => b.innerText.trim() === ${JSON.stringify(label)})`;
const optionTexts = () => ev(`[...${card}.querySelectorAll("[data-option]")].map((o) => o.innerText.replace(/\\s+/g, " ").trim())`);
const openChat = async (id) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await waitFor(() => ev(`!!${card}`), 30_000);
  await sleep(900);
};
const click = async (expr) => {
  const found = await ev(`(() => { const e = ${expr}; if (!e) return false; e.scrollIntoView({ block: "center" }); return true; })()`);
  if (!found) throw new Error(`elemen tidak ada: ${expr}`);
  await sleep(200);
  const [x, y] = await ev(`(() => { const r = (${expr}).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
  for (const type of ["mouseMoved", "mousePressed", "mouseReleased"]) await page.send("Input.dispatchMouseEvent", { type, x, y, button: "left", clickCount: 1 });
  await sleep(300);
};
const key = async (name, code, vk, text) => {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: name, code, windowsVirtualKeyCode: vk, ...(text ? { text } : {}) });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code, windowsVirtualKeyCode: vk });
  await sleep(300);
};
const typePattern = async (value) => {
  await ev(`(() => { const e = ${panel}.querySelector("input"); e.focus(); e.select(); })()`);
  await page.send("Input.insertText", { text: value });
  await sleep(900);
};
// POST jawaban/aturan dicegat: `window.__mode` "fail" = 500, "ok" = SSE selesai dengan X-Task-Id.
const hookFetch = () =>
  ev(`(() => { if (window.__sent) return; window.__sent = []; window.__mode = "fail"; const f = window.fetch; window.fetch = (input, init) => { const url = String(input?.url ?? input); const body = typeof init?.body === "string" ? init.body : ""; const isRule = init?.method === "POST" && /\\/api\\/approvals\\/[^/]+\\/rule$/.test(url); if (!isRule && !body.includes('"selected"')) return f(input, init); window.__sent.push({ url, body }); if (window.__mode === "fail") return Promise.resolve(new Response("{}", { status: 500 })); return Promise.resolve(new Response('data: {"type":"done","message":"Tests passed."}\\n\\n', { status: 200, headers: { "Content-Type": "text/event-stream", "X-Task-Id": "uji-264" } })); }; })()`);
const sent = () => ev(`window.__sent ?? []`);
const noHScroll = () => ev(`document.documentElement.scrollWidth <= window.innerWidth && (!${card} || ${card}.scrollWidth <= ${card}.clientWidth + 1)`);
const reveal = async (expr) => {
  await ev(`(${expr})?.scrollIntoView({ block: "center" })`);
  await sleep(300);
};

async function suite(theme, width, ids) {
  const tag = `${theme}-${width}`;
  const [shell, destructive, file, again] = ids;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);

  await openChat(shell);
  await hookFetch();
  await waitFor(() => ev(`!!document.querySelector("[data-rule-toggle]")`));
  const options = await optionTexts();
  check("kartu: 1 Allow, 2 Always allow…, 3 Deny", options.length === 3 && /^1 Allow$/.test(options[0]) && /^2 Always allow…/.test(options[1]) && /^3 Deny/.test(options[2]), JSON.stringify(options));
  check("kartu: tanpa gulir mendatar", await noHScroll());
  await reveal(card);
  await shot(`01-card-${tag}`);

  await ev(`${card}.querySelector("[data-option]").focus()`);
  await key("2", "Digit2", 50, "2");
  await waitFor(() => ev(`!!${panel} && /Matches:/.test(${panel}.innerText)`));
  check("angka 2 membuka panel tanpa mengirim jawaban", (await ev(`!!${panel}`)) && (await sent()).length === 0);
  const value = await ev(`${panel}.querySelector("input").value`);
  check("pola terisi saran server", value === "npm test *", value);
  check("panel: tanpa gulir mendatar", await noHScroll());
  await reveal(panel);
  await shot(`02-edit-folder-${tag}`);

  await key("Escape", "Escape", 27);
  check("Escape menutup panel saja", await ev(`!${panel} && !!${card}`));
  await click(`document.querySelector("[data-rule-toggle]")`);
  await waitFor(() => ev(`!!${panel} && /Matches:/.test(${panel}.innerText)`));

  await click(trigger("Where"));
  await sleep(250);
  await click(option("Everywhere"));
  await sleep(900);
  check("Everywhere: catatan 'In every'", await ev(`/In every/.test(${panel}.innerText)`));
  await reveal(panel);
  await shot(`03-edit-everywhere-${tag}`);

  await typePattern("*");
  const error = await ev(`${panel}.innerText`);
  check("pola '*': galat server tampil, Save mati", /too broad/.test(error) && (await ev(`${button("Save rule and allow")}.disabled`)), error);
  await reveal(panel);
  await shot(`04-pattern-error-${tag}`);

  await typePattern("npm test *");
  await waitFor(() => ev(`!${button("Save rule and allow")}.disabled`));
  await click(button("Save rule and allow"));
  // 500 diulang otomatis 3 kali dengan jeda 3 detik sebelum kartu kembali.
  const failed = await waitFor(() => ev(`!!${panel} && !!${card}.querySelector("[role=alert]")`), 30_000);
  await sleep(900);
  const posts = await sent();
  check("POST ke /rule berisi {pattern, scope} saja", posts.length > 0 && posts.every((p) => p.url.endsWith("/rule") && p.body === JSON.stringify({ pattern: "npm test *", scope: "everywhere" })), JSON.stringify(posts[0]));
  check("gagal simpan: panel terbuka lagi, pola tetap, tanpa Retry", Boolean(failed) && (await ev(`${panel}.querySelector("input").value === "npm test *" && !${button("Retry")}`)));
  await reveal(card);
  await shot(`05-save-failed-${tag}`);

  await openChat(again);
  await hookFetch();
  await ev(`window.__mode = "ok"`);
  await waitFor(() => ev(`!!document.querySelector("[data-rule-toggle]")`));
  await click(`document.querySelector("[data-rule-toggle]")`);
  await waitFor(() => ev(`!!${panel} && !${button("Save rule and allow")}.disabled`));
  dropPending(again);
  await click(button("Save rule and allow"));
  const saved = await waitFor(() => ev(`document.querySelector("[data-rule-saved]")?.parentElement.innerText`));
  await sleep(1200);
  check("baris Rule saved menyebut pola dan folder, kartu hilang", /Rule saved: run commands matching npm test \* in .*invoices/.test(saved ?? "") && (await ev(`!!document.querySelector("[data-rule-saved]") && !${card}`)), String(saved));
  check("Rule saved: tanpa gulir mendatar", await noHScroll());
  check("Rule saved: ikon sebaris dengan awal teks", await ev(`(() => { const row = document.querySelector("[data-rule-saved]"); const i = row.querySelector("svg").getBoundingClientRect(); const t = row.querySelector(":scope > span").getBoundingClientRect(); return t.left > i.right && i.top >= t.top && i.bottom <= t.top + 28; })()`));
  await reveal(`document.querySelector("[data-rule-saved]")`);
  await shot(`06-rule-saved-${tag}`);

  await openChat(destructive);
  await sleep(1200);
  const old = await optionTexts();
  check("perintah destruktif: tiga opsi lama, tanpa Always allow", /Allow once/.test(old[0]) && /Allow for this chat/.test(old[1]) && /Deny/.test(old[2]), JSON.stringify(old));
  await reveal(card);
  await shot(`07-not-eligible-${tag}`);

  await openChat(file);
  await waitFor(() => ev(`!!document.querySelector("[data-rule-toggle]")`));
  await click(`document.querySelector("[data-rule-toggle]")`);
  await waitFor(() => ev(`!!${panel} && /Matches:/.test(${panel}.innerText)`));
  check("kartu berkas: pola folder berakhiran *", /invoices[\\/]\*$/.test(await ev(`${panel}.querySelector("input").value`)));
  check("kartu berkas: tanpa gulir mendatar", await noHScroll());
  await reveal(panel);
  await shot(`08-edit-file-${tag}`);
}

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Page.bringToFront").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await ev(`localStorage.setItem("works.setup.skipped", "1")`);
  page.on((e) => e.method === "Runtime.exceptionThrown" && consoleErrors.push(e.params.exceptionDetails?.exception?.description ?? e.params.exceptionDetails?.text));
  for (const theme of ["light", "dark"]) for (const width of [720, 1280, 1920]) await suite(theme, width, seed());
  check("tanpa exception di halaman", consoleErrors.length === 0, consoleErrors.join(" | "));
} catch (error) {
  check("skrip berjalan tanpa galat", false, error.stack?.split("\n").slice(0, 3).join(" | "));
} finally {
  killProcessTree(electron);
  await sleep(1500);
  for (const dir of [dataDir, workRoot]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* Windows: berkas masih terkunci; folder ada di tmp */
    }
  }
}
const failedChecks = results.filter((r) => !r.ok);
console.log(`\n${results.length - failedChecks.length}/${results.length} lulus`);
process.exit(failedChecks.length ? 1 : 0);
