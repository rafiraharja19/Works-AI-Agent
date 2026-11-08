/**
 * Uji 3.9 di Electron nyata: openFolder, openTerminal, pickFolder/pickFile lewat jembatan window.works.desktop pada folder SEMENTARA
 * (nama berisi ' ; $ & spasi). Terminal diverifikasi lewat proses anak lalu ditutup; jendela Explorer ditutup lagi. Data SEMENTARA.
 *
 *   node test/p3-9-ipc-interaksi.mjs   (butuh `npm run build` di apps/ui dan Python backend)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p39-"));
const target = join(dataDir, "a'b;c$d&e f");
mkdirSync(target);
const file = join(dataDir, "berkas.txt");
writeFileSync(file, "x");
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_TEST_PICK_PATH: target };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let failed = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failed++;
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
async function waitFor(fn, timeout = 60_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(300);
  }
  return null;
}
const ps = (script) => execFileSync("powershell.exe", ["-NoProfile", "-Command", script], { stdio: "pipe" }).toString().trim();

let page;
let terminalPid = null;
try {
  page = await waitFor(() => connectPage(port));
  await waitFor(() => page.evaluate(`document.readyState === "complete" && !!window.works?.desktop?.pickFolder`));
  const call = (expr) => page.evaluate(`(async () => { try { return { ok: await ${expr} }; } catch (e) { return { err: String(e.message ?? e) }; } })()`);
  const T = JSON.stringify(target);

  console.log("== pickFolder / pickFile ==");
  check("pickFolder mengembalikan jalur pilihan", (await call(`window.works.desktop.pickFolder("C:/")`)).ok === target);
  check("pickFile(images) mengembalikan jalur pilihan", (await call(`window.works.desktop.pickFile("images")`)).ok === target);
  check("pickFile menolak filter bebas dari renderer", Boolean((await call(`window.works.desktop.pickFile({ name: "x", extensions: ["*"] })`)).err));

  console.log("== openFolder ==");
  const opened = await call(`window.works.desktop.openFolder(${T})`);
  check("openFolder(folder ada) sukses", opened.ok === "", JSON.stringify(opened));
  for (const [name, arg] of [["relatif", `"relatif"`], ["berkas", JSON.stringify(file)], ["UNC", `"\\\\server\\share"`], ["tidak ada", JSON.stringify(join(dataDir, "nope"))], ["bukan string", `{}`]]) {
    check(`openFolder menolak ${name}`, Boolean((await call(`window.works.desktop.openFolder(${arg})`)).err));
  }

  console.log("== openTerminal ==");
  const term = await call(`window.works.desktop.openTerminal(${T})`);
  terminalPid = term.ok?.pid ?? null;
  check("openTerminal mengembalikan pid", Number.isInteger(terminalPid), JSON.stringify(term));
  if (terminalPid) {
    await sleep(1500);
    const info = ps(`$p = Get-CimInstance Win32_Process -Filter "ProcessId=${terminalPid}"; if ($p) { $p.Name + '|' + $p.CommandLine }`);
    check("proses anak = powershell.exe hidup", /^powershell\.exe\|/i.test(info), info);
    check("baris perintah tetap dan tanpa jalur", info.includes("Set-Location -LiteralPath $env:WORKS_CWD") && !info.includes("a'b;c"), info);
  }
  for (const [name, arg] of [["relatif", `"relatif"`], ["UNC", `"\\\\server\\share"`], ["berkas", JSON.stringify(file)]]) {
    check(`openTerminal menolak ${name}`, Boolean((await call(`window.works.desktop.openTerminal(${arg})`)).err));
  }
} catch (error) {
  failed++;
  console.log("  GAGAL galat tak terduga —", error?.message ?? error);
} finally {
  if (terminalPid) try { execFileSync("taskkill", ["/PID", String(terminalPid), "/T", "/F"], { stdio: "ignore" }); } catch { /* sudah tutup */ }
  try { ps(`$s = New-Object -ComObject Shell.Application; foreach ($w in $s.Windows()) { if ($w.LocationURL -like '*works-p39-*') { $w.Quit() } }`); } catch { /* abaikan */ }
  try { page?.close?.(); } catch { /* abaikan */ }
  electron.kill();
  try { execFileSync("taskkill", ["/PID", String(electron.pid), "/T", "/F"], { stdio: "ignore" }); } catch { /* sudah tutup */ }
}
console.log(failed ? `\n${failed} GAGAL` : "\nsemua OK");
process.exit(failed ? 1 : 0);
