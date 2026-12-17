/**
 * Uji live 34.15 kategori E (langkah 25-28): Run code block, tanpa env WORKS_TEST_*.
 * Folder data terisolasi + seed kunci Gemini (ciphertext, read-only dari DB pemilik). Slot Electron diambil di sini.
 *   node fase-34-15-uji-live-e.mjs <folder screenshot>
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2];
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe");
const ownerDb = join(process.env.APPDATA ?? "", "Works", "works.db");
const base = "C:/Users/user/AppData/Local/Temp/orch/e";
mkdirSync(base, { recursive: true });
const dataDir = mkdtempSync(join(base, "data-"));
const MARK = "SECRETMARK12345";

const seedOut = execFileSync(python, ["-I", join(here, "fase-34-9c-live-seed.py"), dataDir, ownerDb], { encoding: "utf8", env: { ...process.env, WORKS_DATA_DIR: dataDir } }).trim().split(/\r?\n/).pop();
console.log(`seed: ${seedOut}`);
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Run code multi"})
u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Tulis skrip kecil"})
def fence(lang, code): return "\`\`\`" + lang + "\\n" + code + "\\n\`\`\`\\n\\n"
body = ("Skrip:\\n\\n" + fence("powershell", "Write-Output 'ps-ok ${MARK}'") + fence("bash", "echo bash-ok") + fence("cmd", "echo cmd-ok") + fence("javascript", "console.log('js-ok')") + fence("powershell", "# ${MARK}\\nwhile($true){}"))
a = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": body, "parent_id": u["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (a["id"], conv["id"]))
print(conv["id"])
`;
const convId = execFileSync(python, ["-c", seedCode], { env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" }, encoding: "utf8" }).trim().split(/\r?\n/).pop();

// slot Electron atomik
const slotRoot = "C:/Users/user/AppData/Local/Temp/orch/electron-slots";
mkdirSync(slotRoot, { recursive: true });
let slot = null;
while (!slot) {
  for (const s of ["slot1", "slot2"]) {
    try { mkdirSync(join(slotRoot, s)); slot = join(slotRoot, s); writeFileSync(join(slot, "owner.txt"), String(process.pid)); break; } catch { /* terpakai */ }
  }
  if (!slot) { console.log("slot penuh, tunggu 60 dtk"); await sleep(60_000); }
}
console.log(`slot: ${slot}`);

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
for (const k of Object.keys(env)) if (k.startsWith("WORKS_TEST_")) delete env[k];
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const results = [];
const check = (name, ok, detail = "") => { results.push({ name, ok: Boolean(ok) }); console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`); };
const shot = async (name) => { await ev(`document.querySelector("[data-code-run-card]")?.scrollIntoView({ block: "center" })`).catch(() => {}); await sleep(200); const { data } = await page.send("Page.captureScreenshot", { format: "png" }); writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64")); };
async function waitFor(fn, timeout = 25_000) { const end = Date.now() + timeout; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch { /* ulang */ } await sleep(150); } return null; }
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);
const cardButton = (label) => `[...document.querySelectorAll("[data-code-run-card] button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)})`;
const cardState = () => ev(`document.querySelector("[data-code-run-card]")?.getAttribute("data-code-run-card") ?? null`);
const screenText = () => ev(`document.querySelector("[data-code-run-card] .xterm-rows")?.innerText ?? ""`);
const runDirEntries = () => { try { return readdirSync(join(dataDir, "run-code")); } catch { return []; } };
const runButton = (i) => `[...document.querySelectorAll("[data-code-run-button]")].filter((b) => b.offsetParent)[${i}]`;
function descendants() {
  const json = execFileSync("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const kids = new Map();
  for (const p of JSON.parse(json)) (kids.get(p.ParentProcessId) ?? kids.set(p.ParentProcessId, []).get(p.ParentProcessId)).push(p);
  const out = []; const walk = (pid) => { for (const p of kids.get(pid) ?? []) { out.push(p); walk(p.ProcessId); } }; walk(electron.pid);
  return out.filter((p) => /^(python|py|pythonw|cmd|powershell|pwsh|bash|sh|node)\.exe$/i.test(p.Name) && p.ProcessId !== electron.pid);
}
const goto = async (hash) => { await ev(`(window.__r = true, location.hash = ${JSON.stringify(hash)})`); await page.send("Page.reload"); await sleep(1500); };
async function runBlock(i, expect, label) {
  await click(runButton(i));
  const ask = await waitFor(async () => (await cardState()) === "ask", 10_000);
  check(`${label}: kartu izin tampil dulu`, ask);
  return ask;
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Runtime.enable").catch(() => {}); await page.send("Page.enable").catch(() => {});
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const baseline = descendants().length;

  // ---- 25: agent nyata (Gemini) menulis blok python
  await goto("#/chat");
  await click(`[...document.querySelectorAll("button,a")].find((b) => b.textContent.trim() === "New chat")`);
  await sleep(1200);
  const editor = `.composer-shell:not([data-side-composer]) [data-composer-input]`;
  await waitFor(() => ev(`!!document.querySelector(${JSON.stringify(editor)})`), 30_000);
  await ev(`document.querySelector(${JSON.stringify(editor)}).focus()`);
  await page.send("Input.insertText", { text: 'Reply with ONLY one fenced python code block that runs print("ok"). No other text.' });
  await sleep(300);
  await click(`document.querySelector('button[aria-label="Send"]')`);
  const got = await waitFor(() => ev(`[...document.querySelectorAll("[data-code-run-button]")].filter((b) => b.offsetParent).length >= 1`), 90_000);
  check("25a: agent nyata (Gemini) menulis blok python dengan tombol Run", got);
  if (got) {
    await click(runButton(0));
    check("25b: kartu izin tampil, belum ada berkas/proses", (await waitFor(async () => (await cardState()) === "ask", 10_000)) && runDirEntries().length === 0 && descendants().length === baseline);
    await shot("25-kartu-izin");
    await sleep(2000);
    check("25c: tanpa klik Allow tidak berjalan (2 dtk kemudian masih ask)", (await cardState()) === "ask" && descendants().length === baseline);
    await click(cardButton("Allow"));
    check("25d: setelah Allow keluaran `ok`", await waitFor(async () => /^ok$/m.test(await screenText()), 20_000), JSON.stringify((await screenText()).slice(0, 80)));
    check("25e: exit code 0", await waitFor(async () => (await cardState()) === "exited", 15_000) && (await ev(`document.querySelector("[data-code-run-card]")?.textContent.includes("Process exited (code 0)")`)));
    await shot("25-hasil-ok");
  }

  // ---- 26: PowerShell, Bash, cmd, JavaScript
  await goto(`#/chat?c=${convId}`);
  await waitFor(() => ev(`document.querySelectorAll("[data-code-run-button]").length === 5`), 40_000);
  check("26: konversasi seed punya 5 tombol Run", (await ev(`document.querySelectorAll("[data-code-run-button]").length`)) === 5);
  for (const [i, lang, pat] of [[0, "PowerShell", /ps-ok/], [1, "Bash", /bash-ok/], [2, "cmd", /cmd-ok/], [3, "JavaScript", /js-ok/]]) {
    await runBlock(i, pat, `26 ${lang}`);
    if (i === 0) await shot("26-kartu-izin-powershell");
    await click(cardButton("Allow"));
    const ok = await waitFor(async () => pat.test(await screenText()), 25_000);
    check(`26 ${lang}: keluaran sesuai`, ok, JSON.stringify((await screenText()).slice(0, 120)));
    await waitFor(async () => (await cardState()) === "exited", 15_000);
    await shot(`26-${lang.toLowerCase()}`);
    const t = await ev(`document.querySelector("[data-code-run-card]")?.textContent ?? ""`);
    check(`26 ${lang}: proses selesai`, /Process exited \(code 0\)/.test(t), t.slice(-80));
    await click(cardButton("Close"));
  }
  check("26: tidak ada berkas sisa di run-code/", await waitFor(() => runDirEntries().length === 0, 8_000));

  // ---- 27: loop tak berujung, Stop
  await runBlock(4, null, "27 `while($true){}`");
  await click(cardButton("Allow"));
  await sleep(2500);
  check("27: loop berjalan tanpa kill otomatis", (await cardState()) === "running" && descendants().length > baseline);
  await shot("27-loop-berjalan");
  await click(cardButton("Stop"));
  check("27: Stop menghentikan (state exited/Stopped)", await waitFor(async () => (await cardState()) === "exited", 10_000));
  check("27: tidak ada proses sisa setelah Stop", await waitFor(() => descendants().length === baseline, 15_000), JSON.stringify(descendants().map((p) => p.Name)));
  check("27: run-code/ kosong setelah Stop", await waitFor(() => runDirEntries().length === 0, 8_000), JSON.stringify(runDirEntries()));
  await shot("27-setelah-stop");
  await click(cardButton("Close"));
  // tutup tab saat loop berjalan: pindah rute melepas kartu
  await runBlock(4, null, "27b loop lagi");
  await click(cardButton("Allow"));
  await sleep(2000);
  check("27b: loop kedua berjalan", (await cardState()) === "running");
  await ev(`location.hash = "#/settings"`);
  await sleep(1500);
  check("27b: kartu ditutup (pindah rute): tidak ada proses sisa", await waitFor(() => descendants().length === baseline, 15_000), JSON.stringify(descendants().map((p) => p.Name)));
  check("27b: run-code/ kosong", await waitFor(() => runDirEntries().length === 0, 8_000), JSON.stringify(runDirEntries()));

  // ---- 28: audit
  const audit = await ev(`fetch(window.works.apiBase + "/api/audit?tool=code_run&limit=100", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.text())`);
  console.log("audit mentah:", audit.slice(0, 1500));
  check("28: ada entri code_run", /code_run/.test(audit));
  check("28: metadata memuat bahasa dan hash", /language/.test(audit) && /(sha|hash)/i.test(audit));
  check("28: isi kode TIDAK ada di audit", !audit.includes(MARK) && !audit.includes("while($true)") && !audit.includes("ps-ok"));
  writeFileSync(join(outDir, "audit-code_run.json"), audit);
  await goto("#/activity");
  await shot("28-activity");
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  page?.close?.();
  killProcessTree(electron);
  await sleep(1500);
  try { rmSync(slot, { recursive: true, force: true }); } catch { /* */ }
  try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* */ }
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
