/**
 * Uji 11.2zc: kartu izin Run shell tanpa penyedia/kunci: Deny (regresi 11.2zb), Allow once normal (tool jalan, model gagal), dan keadaan TIDAK PASTI (penanda write-ahead tanpa hasil, disemai) -> selesai lokal tanpa eksekusi ulang:
 * kartu tertutup, tanpa teks galat (tanpa panggilan model), hasil tool tampil. Foto terang + gelap. Data SEMENTARA (WORKS_DATA_DIR); tanpa kunci API.
 *
 *   P112ZC_OUT=<folder foto> node test/p11-2zc-deny-lokal.mjs   (butuh `npm run build` di apps/ui)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112zc-"));
const agentDir = join(repoRoot, "services", "agent");
execFileSync(python, ["-I", join(agentDir, "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
// Seed bawaan hanya punya kartu tanpa state.approval; di sini kartu dengan approval nyata: satu segar (Deny) dan satu kedaluwarsa (asked_at 1 hari lalu) per tema.
const seedPy = `
import sys, time
sys.path.insert(0, ${JSON.stringify(agentDir)})
from datetime import datetime, timezone, timedelta
from pending_tool_calls import save_pending_tool_call
from store import db
db.reset()
OPTS = [{"id": "approve", "label": "Allow once", "tone": "primary"}, {"id": "approve_session", "label": "Allow for this chat"}, {"id": "deny", "label": "Deny", "tone": "danger"}]
def card(title, age, marker=False):
    q = [{"question": "Run command", "header": "Permission", "multiSelect": False, "options": OPTS, "kind": "approval", "reason": "Run a shell command", "tool": "run_shell", "target": "echo hi",
          "expires_at": (datetime.now(timezone.utc) + timedelta(hours=1)).isoformat(), "detail": {"type": "command", "text": "echo hi"}}]
    conv = db.insert("conversations", {"title": title})
    user = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "jalankan echo"})
    db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (user["id"], conv["id"]))
    state = {"tool_name": "ask_user_question", "contents": [{"role": "user", "parts": [{"text": "jalankan echo"}]}, {"role": "model", "parts": [{"function_call": {"name": "ask_user_question", "args": {"questions": q}}}]}],
             "model": "gemini-3.1-flash-lite", "system_instruction": "uji", "ask_round": 0, "tree_parent_id": user["id"], "tree_expected_leaf_id": user["id"],
             "approval": {"tool": "run_shell", "args": {"command": "echo hi"}, "summary": "echo hi", "slot": 0, "results": [None], "image_parts": [], "asked_at": time.time() - age, "call_id": "zb1"},
             "tool_activity": [{"id": "zb1", "kind": "shell", "name": "run_shell", "summary": "Run command echo hi", "input_summary": "echo hi", "target": "echo hi", "status": "waiting_approval"}]}
    save_pending_tool_call(conv["id"], "ask_user_question", state, questions=q)
    if marker:
        pid = db.row("SELECT id FROM pending_tool_calls WHERE conversation_id = ?", (conv["id"],))["id"]
        db.execute("INSERT INTO pending_action_starts (pending_id, conversation_id, tool) VALUES (?, ?, 'run_shell')", (pid, conv["id"]))
for theme in ("light", "dark"):
    card("ZC deny " + theme, 0)
    card("ZC allow " + theme, 0)
    card("ZC uncertain " + theme, 0, marker=True)
`;
const seedFile = join(dataDir, "seed_zc.py");
writeFileSync(seedFile, seedPy);
execFileSync(python, ["-I", seedFile], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
const outDir = process.env.P112ZC_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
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
const shot = async (name) => writeFileSync(join(outDir, `${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const open = (title) => waitFor(() => ev(`(() => { const el = [...document.querySelectorAll("*")].find((e) => e.children.length === 0 && e.textContent.trim() === ${JSON.stringify(title)}); if (!el) return false; el.click(); return true; })()`), 30_000);
const hasButton = (label) => ev(`[...document.querySelectorAll("button")].some((b) => b.textContent.trim().includes(${JSON.stringify(label)}))`);

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  for (const theme of ["light", "dark"]) {
    console.log(`\n== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.reload())`);
    await sleep(2500);
    await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
    for (const [slug, title, button] of [["deny", `ZC deny ${theme}`, "Deny"], ["allow", `ZC allow ${theme}`, "Allow once"], ["uncertain", `ZC uncertain ${theme}`, "Allow once"]].filter(([slug]) => !process.env.P112ZC_ONLY || slug === process.env.P112ZC_ONLY)) {
      const tag = `${theme}-${slug}`;
      const opened = await open(title);
      check(`${tag}: percakapan kartu dibuka`, !!opened);
      const card = await waitFor(() => hasButton(button), 20_000);
      check(`${tag}: kartu ada (${button})`, !!card);
      await ev(`(() => { window.__n = 0; if (window.__wrapped) return; window.__wrapped = true; const f = window.fetch; window.fetch = (...a) => { if (String(a[0]).includes("ask-user-response") && (a[1]?.method ?? "GET") === "POST") window.__n++; return f(...a); }; })()`);
      await shot(`${tag}-1-sebelum`);
      await ev(`[...document.querySelectorAll("button")].find((b) => b.textContent.trim().includes(${JSON.stringify(button)})).click()`);
      const closed = await waitFor(async () => !(await hasButton(button)), 20_000);
      if (slug !== "allow") check(`${tag}: kartu tertutup`, !!closed);
      await sleep(3500);
      const alerts = await ev(`[...document.querySelectorAll("[role=alert]")].map((a) => a.textContent).join(" | ")`);
      const body = await ev("document.body.innerText");
      if (slug !== "allow") {
        check(`${tag}: tanpa teks galat`, alerts === "", alerts);
        check(`${tag}: model tidak dipanggil (tanpa teks provider/galat)`, !body.includes("isn't connected") && !body.includes("went wrong"));
        check(`${tag}: tanpa tombol Retry`, !(await hasButton("Retry")));
      }
      const n = await ev("window.__n");
      check(`${tag}: tepat 1 request jawaban`, n === 1, `request=${n}`);
      if (slug === "uncertain") check(`${tag}: judul "Result unknown", tool tidak dijalankan ulang`, /Result unknown\s*echo hi/.test(body) && /execution_uncertain/.test(body) && !body.includes("Allowed once"));
      if (slug === "allow") {
        // tool jalan 1x; model tidak ada kunci -> galat penyedia dan Retry; Retry tidak menjalankan ulang (hasil tersimpan; tidak pasti tidak terjadi)
        check(`${tag}: tool dijalankan (hasil echo)`, /hi/.test(body));
        const retry = await hasButton("Retry");
        check(`${tag}: ada galat penyedia + Retry (model tak tersedia)`, retry);
      }
      console.log(`  teks halaman (potongan): ${body.replace(/\s+/g, " ").slice(-300)}`);
      await shot(`${tag}-2-sesudah`);
    }
  }
} catch (error) {
  check("uji berjalan sampai selesai", false, String(error?.stack ?? error));
} finally {
  try {
    await page?.evaluate("window.works.desktop.quit()");
  } catch {
    /* halaman mati */
  }
  await Promise.race([new Promise((r) => electron.once("exit", r)), sleep(15_000)]);
  try {
    execFileSync("taskkill", ["/pid", String(electron.pid), "/T", "/F"], { stdio: "ignore" });
  } catch {
    /* sudah mati */
  }
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
