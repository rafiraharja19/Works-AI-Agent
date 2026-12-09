/**
 * Fase 30.3 kartu chat (B10 QuestionCard/RulePanel ramping, B11 latar kartu artefak) di Electron nyata lewat CDP: terang dan gelap, lebar 720, 1280, 1920.
 * Kartu dibuat oleh backend asli (`tools_local.dispatch_local_tool_call`) di DB SEMENTARA; pratinjau aturan memakai backend asli.
 * Hanya POST jawaban/aturan yang dicegat di klien (dicatat; 500 lalu SSE palsu): model tidak dipanggil dan perintah tidak dijalankan.
 *
 *   node test/30-3-kartu-chat-interaksi.mjs   (butuh `npm run build` di apps/ui; P303_OUT = folder screenshot)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
const agentDir = join(repoRoot, "services", "agent");

const dataDir = mkdtempSync(join(tmpdir(), "works-303-"));
const workRoot = mkdtempSync(join(tmpdir(), "works-303-proj-"));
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
def artifact_chat():
    cid = str(db.insert("conversations", {"title": "Artifak"})["id"])
    u = db.insert("messages", {"conversation_id": cid, "role": "user", "content": "Buat bagan"})
    ops = [{"id": "op-1", "kind": "create", "resource": "personal_reminder", "summary": "Buy a birthday gift", "payload": {"title": "Buy a birthday gift"}}]
    a = db.insert("messages", {"conversation_id": cid, "role": "assistant", "content": "Usulan.", "parent_id": u["id"], "artifacts": [{"type": "action", "operations": ops}, {"type": "diagram", "title": "Alur", "content": "graph TD; A-->B"}]})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], cid))
    return cid
print(",".join([
    artifact_chat(),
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
const outDir = process.env.P303_OUT ?? join(repoRoot, "docs", "design", "screenshots", "fase-30-3-kartu-chat");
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
const block = `document.querySelector("[data-chat-block]")`;
const reveal = async (expr) => {
  await ev(`(${expr})?.scrollIntoView({ block: "center" })`);
  await sleep(300);
};
const openChat = async (id, ready) => {
  await ev(`location.hash = "#/chat?c=${id}"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("[data-composer-input]") && document.readyState === "complete"`));
  await waitFor(() => ev(`!!${ready}`), 30_000);
  await sleep(900);
};
const noHScroll = () => ev(`document.documentElement.scrollWidth <= window.innerWidth`);
const bg = (expr) => ev(`getComputedStyle(${expr}).backgroundColor`);

async function suite(theme, width, ids) {
  const tag = `${theme}-${width}`;
  const [art, shell] = ids;
  console.log(`\n== ${theme} · ${width} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 900, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);

  await openChat(shell, card);
  await waitFor(() => ev(`!!document.querySelector("[data-rule-toggle]")`));
  const h = await ev(`Math.round(${card}.getBoundingClientRect().height)`);
  check(`kartu izin ${tag}: tinggi ${h}px, tanpa gulir mendatar`, (await noHScroll()) && h < 330, String(h));
  if (theme === "dark") {
    const [cardBg, optBg] = await ev(`[getComputedStyle(${card}).backgroundColor, getComputedStyle(${card}.querySelector("[data-option]")).backgroundColor]`);
    check(`kartu izin ${tag}: latar tombol = latar kartu`, cardBg === optBg, `${optBg} vs ${cardBg}`);
  }
  await reveal(card);
  await shot(`01-kartu-izin-${tag}`);
  await ev(`document.querySelector("[data-rule-toggle]").click()`);
  await waitFor(() => ev(`!!${panel} && /Matches:/.test(${panel}.innerText)`));
  check(`rule panel ${tag}: tanpa gulir mendatar`, await noHScroll());
  if (theme === "dark") {
    const [panelBg, cancelBg] = await ev(`[getComputedStyle(${panel}).backgroundColor, getComputedStyle([...${panel}.querySelectorAll("button")].find((b) => b.innerText.trim() === "Cancel")).backgroundColor]`);
    check(`rule panel ${tag}: latar Cancel = latar panel`, panelBg === cancelBg, `${cancelBg} vs ${panelBg}`);
  }
  await reveal(panel);
  await shot(`02-rule-panel-${tag}`);

  await openChat(art, block);
  const pageBg = await bg(`document.body`);
  const blockBg = await bg(block);
  check(`kartu artefak ${tag}: latar beda dari transkrip`, blockBg !== pageBg, `${blockBg} vs ${pageBg}`);
  check(`kartu artefak ${tag}: tanpa gulir mendatar`, await noHScroll());
  await reveal(block);
  await shot(`03-kartu-artefak-${tag}`);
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
