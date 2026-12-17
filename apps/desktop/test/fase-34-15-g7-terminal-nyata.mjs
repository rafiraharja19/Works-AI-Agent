/**
 * Fase 34.15 / G-7: terminal dan Run code di Electron nyata (bukan PTY tiruan) + uji proses yatim.
 * Dibuktikan: Git Bash / PowerShell / cmd / WSL (bila ada distribusi) membalas perintah; Run code JavaScript/PowerShell/Bash/cmd/Python mengeluarkan keluaran nyata;
 * mematikan paksa HANYA proses main Electron uji ini (by PID) lalu mencatat apakah anak (PTY, conhost, backend) ikut berhenti.
 * Hanya proses yang dijalankan skrip ini yang dimatikan. WORKS_DATA_DIR sementara.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe")].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const results = [];
const check = (name, ok, detail = "") => { results.push(Boolean(ok)); console.log(`${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`); };
const waitFor = async (fn, timeout = 20_000) => { const end = Date.now() + timeout; while (Date.now() < end) { try { const v = await fn(); if (v) return v; } catch { /* ulang */ } await sleep(250); } return null; };

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-34-15-g7-"));
const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost", WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const child = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const psJson = (script) => JSON.parse(execFileSync("powershell.exe", ["-NoProfile", "-Command", script], { encoding: "utf8" }).trim() || "[]");
/** Keturunan (rekursif) dari PID: [{pid, name}]. */
const descendants = (root) => {
  const all = [].concat(psJson("Get-CimInstance Win32_Process | Select-Object ProcessId,ParentProcessId,Name | ConvertTo-Json -Compress"));
  const out = [];
  const walk = (pid) => { for (const p of all) if (p.ParentProcessId === pid) { out.push({ pid: p.ProcessId, name: p.Name }); walk(p.ProcessId); } };
  walk(root);
  return out;
};
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

try {
  const page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Page.enable");
  await waitFor(() => page.evaluate(`typeof window.works === "object" && !!window.works.desktop?.terminal`), 60_000);
  await page.evaluate(`(() => { window.__out = {}; window.__exit = {}; window.works.desktop.terminal.onData((id, d) => { window.__out[id] = (window.__out[id] || "") + d; }); window.works.desktop.terminal.onExit((id, code) => { window.__exit[id] = code; }); })()`);
  const out = (id) => page.evaluate(`window.__out[${JSON.stringify(id)}] || ""`);
  const T = (expr) => page.evaluate(`window.works.desktop.terminal.${expr}`);

  const shells = await T("shells()");
  console.log("shell terdeteksi:", JSON.stringify(shells));
  const ids = new Set(shells.map((s) => s.id ?? s));

  // ---- tab terminal interaktif ----
  const interactive = [
    ["git-bash", "echo G7_$((20+22))_bash; uname -s; exit", /G7_42_bash/],
    ["powershell", "Write-Output ('G7_' + (20+22) + '_ps'); exit", /G7_42_ps/],
    ["cmd", "echo G7_%OS%_cmd & exit", /G7_Windows_NT_cmd/],
  ];
  for (const [shell, cmd, re] of interactive) {
    if (!ids.has(shell)) { check(`shell ${shell} terdeteksi`, false); continue; }
    const { id } = await T(`open({ shell: ${JSON.stringify(shell)}, cols: 100, rows: 30 })`);
    await sleep(2_500);
    await T(`write(${JSON.stringify(id)}, ${JSON.stringify(cmd + "\r")})`);
    const ok = await waitFor(async () => re.test(await out(id)), 20_000);
    check(`tab terminal ${shell}: perintah nyata dijawab`, ok, ok ? "" : (await out(id)).slice(-200).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ""));
    await waitFor(() => page.evaluate(`window.__exit[${JSON.stringify(id)}] !== undefined`), 10_000);
  }
  // WSL: wsl.exe ada, tapi mungkin tanpa distribusi terpasang
  if (ids.has("wsl")) {
    const { id } = await T(`open({ shell: "wsl", cols: 100, rows: 30 })`);
    await sleep(4_000);
    const first = (await out(id)).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, "").replace(/\0/g, "");
    const noDistro = /no installed distributions|tidak ada distribusi/i.test(first);
    if (noDistro) check("WSL: dibuka tetapi mesin ini TANPA distribusi (tidak bisa diuji lebih jauh)", true, first.trim().split(/\r?\n/)[0]);
    else {
      await T(`write(${JSON.stringify(id)}, "echo G7_$((20+22))_wsl; exit\\r")`);
      check("tab terminal wsl: perintah nyata dijawab", await waitFor(async () => /G7_42_wsl/.test(await out(id)), 20_000));
    }
    await T(`kill(${JSON.stringify(id)})`).catch(() => {});
  } else console.log("wsl tidak terdeteksi");

  // ---- Run code ----
  const runs = [
    ["javascript", "console.log('G7RUN_' + (20+22) + '_' + process.versions.node.split('.')[0] + '_js');", /G7RUN_42_\d+_js/],
    ["powershell", "Write-Output ('G7RUN_' + (20+22) + '_ps')", /G7RUN_42_ps/],
    ["bash", "echo G7RUN_$((20+22))_bash", /G7RUN_42_bash/],
    ["cmd", "@echo G7RUN_%OS%_cmd", /G7RUN_Windows_NT_cmd/],
    ["python", "print('G7RUN_%d_py' % (20+22))", /G7RUN_42_py/],
  ];
  for (const [language, code, re] of runs) {
    let id;
    try {
      const prep = await T(`runPrepare({ language: ${JSON.stringify(language)}, code: ${JSON.stringify(code)}, conversation: "g7" })`);
      ({ id } = await T(`runStart({ token: ${JSON.stringify(prep.token)}, decision: "allow", cols: 100, rows: 30 })`));
    } catch (error) {
      check(`Run code ${language}`, false, String(error?.message ?? error).slice(0, 160));
      continue;
    }
    const ok = await waitFor(async () => re.test(await out(id)), 25_000);
    check(`Run code ${language}: keluaran nyata`, ok, ok ? "" : (await out(id)).slice(-200).replace(/\x1b\[[0-9;?]*[A-Za-z]/g, ""));
  }

  // ---- proses yatim ----
  const { id: orphanTerm } = await T(`open({ shell: "cmd", cols: 80, rows: 24 })`);
  const { id: orphanBash } = ids.has("git-bash") ? await T(`open({ shell: "git-bash", cols: 80, rows: 24 })`) : { id: null };
  await sleep(2_500);
  const mainPid = child.pid;
  const kids = descendants(mainPid);
  const named = kids.filter((k) => /cmd|bash|powershell|conhost|OpenConsole|python/i.test(k.name));
  console.log("keturunan main sebelum dimatikan:", JSON.stringify(named));
  check("ada proses PTY anak sebelum main dimatikan", named.some((k) => /cmd|bash/i.test(k.name)));
  execFileSync("taskkill", ["/F", "/PID", String(mainPid)], { stdio: "ignore" }); // HANYA main (tanpa /T): meniru crash
  await sleep(6_000);
  const survivors = named.filter((k) => alive(k.pid));
  console.log("anak yang MASIH hidup setelah main dimatikan paksa:", JSON.stringify(survivors));
  check("catatan yatim: PTY shell (cmd/bash) ikut berhenti setelah main dimatikan paksa", !survivors.some((k) => /^(cmd|bash|powershell)\.exe$/i.test(k.name)), JSON.stringify(survivors.map((k) => k.name)));
  check("catatan yatim: backend python ikut berhenti", !survivors.some((k) => /python/i.test(k.name)), JSON.stringify(survivors.filter((k) => /python/i.test(k.name))));
  // bersihkan hanya yang tercatat dari kita
  for (const k of survivors) { try { execFileSync("taskkill", ["/F", "/T", "/PID", String(k.pid)], { stdio: "ignore" }); } catch { /* sudah hilang */ } }
  void orphanTerm; void orphanBash;
} catch (error) {
  check("skrip tanpa galat", false, String(error?.stack ?? error));
} finally {
  try { killProcessTree(child); } catch { /* sudah mati */ }
}
console.log(results.every(Boolean) ? "SEMUA OK" : "ADA YANG GAGAL");
process.exit(results.every(Boolean) ? 0 : 1);
