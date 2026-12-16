/**
 * Uji Electron nyata untuk Fase 34.11 (Run code block = kartu izin + terminal PTY di kartu chat):
 * kartu "Run run.py with Python?", Deny tidak menjalankan apa pun, Allow menampilkan terminal di kartu, `input()` dijawab dari
 * kartu, Stop mematikan proses, berkas sementara terhapus, 0 proses yatim. Light + dark, 1280x800 / 720x800 / 720x600 tanpa
 * scroll horizontal. PNG ke docs/design/screenshots/fase-34-11-run-code-block/.
 *
 *   node apps/desktop/test/fase-34-11-run-code-block-interaksi.mjs [outDir]
 *
 * Isolasi: WORKS_DATA_DIR sementara, NO_PROXY=127.0.0.1,localhost, port bebas, hanya mematikan child Electron sendiri.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-34-11-run-code-block");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-11-"));
const seedCode = `
import os, sys
from pathlib import Path
sys.path.insert(0, ${JSON.stringify(join(repoRoot, "services", "agent"))})
from store import db
db.reset()
assert Path(db.db_path()).resolve().parent == Path(os.environ["WORKS_DATA_DIR"]).resolve()
conv = db.insert("conversations", {"title": "Run code block"})
u = db.insert("messages", {"conversation_id": conv["id"], "role": "user", "content": "Tulis dua skrip Python"})
body = (
    "Skrip pertama:\\n\\n\`\`\`python\\nname = input('Your name? ')\\nprint('Hello,', name)\\n\`\`\`\\n\\n"
    "Skrip kedua:\\n\\n\`\`\`python\\nimport time\\nprint('looping', flush=True)\\nwhile True:\\n    time.sleep(1)\\n\`\`\`"
)
asst = db.insert("messages", {"conversation_id": conv["id"], "role": "assistant", "content": body, "parent_id": u["id"]})
db.execute("UPDATE conversations SET active_leaf_id = ? WHERE id = ?", (asst["id"], conv["id"]))
print(conv["id"])
`;
const convId = execFileSync(python, ["-c", seedCode], {
  env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" },
  encoding: "utf8",
}).trim().split(/\r?\n/).pop();

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok) });
  console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
async function waitFor(fn, timeout = 25_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(120);
  }
  return null;
}
const has = (selector) => ev(`!!document.querySelector(${JSON.stringify(selector)})`);
const click = (expr) => ev(`(() => { const el = ${expr}; if (!el) return false; el.click(); return true; })()`);
const cardButton = (label) => `[...document.querySelectorAll("[data-code-run-card] button")].find((b) => b.textContent.trim() === ${JSON.stringify(label)})`;
const cardState = () => ev(`document.querySelector("[data-code-run-card]")?.getAttribute("data-code-run-card") ?? null`);
const screenText = () => ev(`document.querySelector("[data-code-run-card] .xterm-rows")?.innerText ?? ""`);
const runDirEntries = () => {
  try {
    return readdirSync(join(dataDir, "run-code"));
  } catch {
    return [];
  }
};
async function typeLine(text) {
  await ev(`document.querySelector("[data-code-run-card] .xterm-helper-textarea")?.focus()`);
  for (const ch of text) await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: ch, text: ch });
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13, text: "\r" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
}
function pythonDescendants() {
  const json = execFileSync("powershell", ["-NoProfile", "-Command", "Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  const kids = new Map();
  for (const p of JSON.parse(json)) (kids.get(p.ParentProcessId) ?? kids.set(p.ParentProcessId, []).get(p.ParentProcessId)).push(p);
  const out = [];
  const walk = (pid) => { for (const p of kids.get(pid) ?? []) { out.push(p); walk(p.ProcessId); } };
  walk(electron.pid);
  return out.filter((p) => /^(python|py|pythonw|cmd|powershell|conhost|OpenConsole)\.exe$/i.test(p.Name) && !/^conhost|OpenConsole/i.test(p.Name));
}

async function open(theme, width = 1280, height = 800) {
  await page.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false });
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    (window.__worksReloading = true, location.hash = ${JSON.stringify(`#/chat?c=${convId}`)})
  )`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && document.querySelectorAll("[data-code-run-button]").length >= 2`), 40_000);
  await sleep(400);
}
const noHScroll = () => ev(`document.documentElement.scrollWidth <= innerWidth + 1`);
const runButton = (index) => `document.querySelectorAll("[data-code-run-button]")[${index}]`;

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") runtimeErrors.push(params?.exceptionDetails?.text || "exception");
    else if (method === "Runtime.consoleAPICalled" && params?.type === "error") {
      const text = (params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
      if (!/favicon|404|409|net::ERR|Failed to load resource|AttachConsole/i.test(text)) runtimeErrors.push(text);
    }
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const baseline = pythonDescendants().length;

  for (const theme of ["light", "dark"]) {
    await open(theme);
    check(`[${theme}] tombol Run muncul di blok Python`, (await ev(`document.querySelectorAll("[data-code-run-button]").length`)) >= 2);
    check(`[${theme}] latar ${theme}`, (await ev(`getComputedStyle(document.body).backgroundColor`)) === (theme === "dark" ? "rgb(10, 10, 10)" : "rgb(255, 255, 255)"));

    // Kartu izin: tidak ada yang berjalan atau ditulis sebelum Allow.
    await click(runButton(0));
    check(`[${theme}] kartu izin tampil`, await waitFor(async () => (await cardState()) === "ask", 10_000));
    const title = await ev(`document.querySelector("[data-code-run-permission] [role=heading]")?.textContent ?? ""`);
    check(`[${theme}] judul kartu "Run <file>.py with <interpreter>?" (${title})`, /^Run run[\w-]*\.py with .+\?$/.test(title));
    check(`[${theme}] belum ada berkas sementara atau proses sebelum Allow`, runDirEntries().length === 0 && pythonDescendants().length === baseline);
    await shot(`a-kartu-izin-${theme}`);
    for (const [w, h] of [[720, 800], [720, 600]]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      check(`[${theme}] kartu izin ${w}x${h} tanpa scroll horizontal`, await noHScroll());
    }
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });

    // Deny: tidak menjalankan apa pun.
    await click(cardButton("Deny"));
    check(`[${theme}] Deny menampilkan hasil dan tidak menjalankan apa pun`, (await waitFor(async () => (await cardState()) === "denied", 5_000)) && runDirEntries().length === 0 && pythonDescendants().length === baseline);
    await shot(`d-deny-${theme}`);
    await click(cardButton("Close"));

    // Allow: terminal di kartu, input() dijawab.
    await click(runButton(0));
    await waitFor(async () => (await cardState()) === "ask", 10_000);
    await click(cardButton("Allow"));
    check(`[${theme}] Allow menampilkan terminal di kartu`, await waitFor(async () => (await cardState()) === "running" && (await has("[data-code-run-card] .xterm")), 15_000));
    check(`[${theme}] prompt input() muncul`, await waitFor(async () => /Your name\?/.test(await screenText()), 20_000));
    await shot(`b-berjalan-${theme}`);
    await typeLine("Platy");
    check(`[${theme}] jawaban input() dari kartu sampai ke program`, await waitFor(async () => /Hello, Platy/.test(await screenText()), 15_000));
    check(`[${theme}] proses selesai (exit code 0) dan berkas sementara terhapus`, (await waitFor(async () => (await cardState()) === "exited", 15_000)) && (await ev(`document.querySelector("[data-code-run-card]")?.textContent.includes("Process exited (code 0)")`)) && (await waitFor(() => runDirEntries().length === 0, 8_000)));
    await shot(`c-input-dijawab-${theme}`);
    await click(cardButton("Close"));

    // Stop: tanpa timeout otomatis, hanya tombol Stop mematikan proses.
    await click(runButton(1));
    await waitFor(async () => (await cardState()) === "ask", 10_000);
    await click(cardButton("Allow"));
    check(`[${theme}] skrip tanpa akhir berjalan`, await waitFor(async () => /looping/.test(await screenText()), 20_000));
    await sleep(1_500);
    check(`[${theme}] tetap berjalan tanpa kill otomatis`, (await cardState()) === "running");
    await click(cardButton("Stop"));
    check(`[${theme}] Stop mematikan proses dan menghapus berkas sementara`, (await waitFor(async () => (await cardState()) === "exited", 10_000)) && (await waitFor(() => runDirEntries().length === 0, 8_000)));
    check(`[${theme}] 0 proses python yatim`, await waitFor(() => pythonDescendants().length === baseline, 15_000));
    for (const [w, h] of [[720, 800], [720, 600]]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await sleep(300);
      check(`[${theme}] kartu terminal ${w}x${h} tanpa scroll horizontal`, await noHScroll());
    }
  }
  check("tidak ada console.error atau pageerror tak terduga", runtimeErrors.length === 0, JSON.stringify(runtimeErrors));
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  page?.close?.();
  killProcessTree(electron);
  try {
    rmSync(dataDir, { recursive: true, force: true });
  } catch {
    /* file lock sementara di Windows */
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
