/**
 * R1: tidak ada ruang kosong di bawah viewport. Electron nyata lewat CDP; jendela diatur lewat Win32 (CDP Electron tanpa Browser.setWindowBounds).
 * Data SEMENTARA (WORKS_DATA_DIR). Ukur: innerHeight vs tinggi klien Win32, tepi bawah shell, jarak footer Settings ke tepi bawah.
 *
 *   node test/r1-ruang-bawah-interaksi.mjs   (butuh `npm run build` di apps/ui; R1_OUT = folder screenshot, R1_AUDIT=1 = hanya cetak angka)
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectBrowser, connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");
// Jarak tepi bawah baris Settings ke tepi bawah sidebar = padding bawah mockup sidebar-kanal (.sb padding 12px 8px).
const MOCKUP_BOTTOM = 12;

const dataDir = mkdtempSync(join(tmpdir(), "works-r1-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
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
const outDir = process.env.R1_OUT ?? join(here, "out", "r1");
mkdirSync(outDir, { recursive: true });
let page;
let pid;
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

const WIN32 = "using System;using System.Runtime.InteropServices;public struct RC{public int l,t,r,b;}public static class W{[DllImport(\"user32.dll\")]public static extern bool ShowWindow(IntPtr h,int c);[DllImport(\"user32.dll\")]public static extern bool MoveWindow(IntPtr h,int x,int y,int w,int ht,bool r);[DllImport(\"user32.dll\")]public static extern bool GetClientRect(IntPtr h,out RC r);[DllImport(\"user32.dll\")]public static extern bool GetWindowRect(IntPtr h,out RC r);}";
const PS = (body) =>
  execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", `Add-Type -TypeDefinition '${WIN32}'; $h=(Get-Process -Id ${pid}).MainWindowHandle; ${body}`], { encoding: "utf8" }).trim();
const win = {
  client: () => { const [w, h] = PS(`$r=New-Object RC;[void][W]::GetClientRect($h,[ref]$r);"$($r.r) $($r.b)"`).split(" ").map(Number); return { w, h }; },
  outer: () => { const [l, t, r, b] = PS(`$r=New-Object RC;[void][W]::GetWindowRect($h,[ref]$r);"$($r.l) $($r.t) $($r.r) $($r.b)"`).split(" ").map(Number); return { l, t, w: r - l, h: b - t }; },
  workArea: () => Number(execFileSync("powershell", ["-NoProfile", "-NonInteractive", "-Command", "Add-Type -AssemblyName System.Windows.Forms;[System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea.Height"], { encoding: "utf8" }).trim()),
  maximize: () => PS(`[void][W]::ShowWindow($h,3)`),
  restore: () => PS(`[void][W]::ShowWindow($h,9)`),
  resize: (w, ht) => PS(`[void][W]::ShowWindow($h,9);$r=New-Object RC;[void][W]::GetWindowRect($h,[ref]$r);[void][W]::MoveWindow($h,$r.l,$r.t,${w},${ht},$true)`),
};

const MEASURE = `(() => {
  const box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { top: Math.round(r.top * 100) / 100, bottom: Math.round(r.bottom * 100) / 100, h: Math.round(r.height * 100) / 100 }; };
  const aside = document.querySelector("aside[data-sidebar-mode]");
  const settings = aside && [...aside.querySelectorAll("a")].find((a) => a.textContent.trim() === "Settings");
  const shell = document.getElementById("root")?.firstElementChild;
  return { dpr: devicePixelRatio, inner: innerHeight, html: box(document.documentElement), body: box(document.body), root: box(document.getElementById("root")), shell: box(shell), aside: box(aside), settings: box(settings), main: box(document.getElementById("main")), docScrollH: document.documentElement.scrollHeight };
})()`;

const r2 = (n) => Math.round(n * 100) / 100;
async function measure(label) {
  const m = await ev(MEASURE);
  // PowerShell tidak sadar-DPI: Win32 melapor piksel logis (= piksel CSS), jadi tidak dibagi dpr.
  const clientCss = win.client().h;
  const o = win.outer();
  const row = {
    label,
    client: clientCss,
    inner: m.inner,
    shellBottom: m.shell?.bottom,
    asideBottom: m.aside?.bottom,
    gapShell: r2(clientCss - (m.shell?.bottom ?? 0)),
    gapInner: r2(m.inner - (m.shell?.bottom ?? 0)),
    settingsGap: m.settings && m.aside ? r2(m.aside.bottom - m.settings.bottom) : null,
    outerH: o.h,
    workAreaH: win.workArea(),
    docScrollH: m.docScrollH,
    dpr: m.dpr,
  };
  console.log("  ", JSON.stringify(row));
  return row;
}

const PAGES = [["chat", "#/chat"], ["setup", "#/setup"], ["settings", "#/settings?section=models"], ["inbox", "#/inbox"], ["tasks", "#/tasks?tab=scheduled"], ["knowledge", "#/knowledge?tab=memory"]].filter(([name]) => !process.env.R1_FAST || name === "chat" || name === "setup");
const STATES = [["normal", () => win.restore()], ["maksimal", () => win.maximize()], ["resize-1280x800", () => win.resize(1280, 800)], ["resize-1712x900", () => win.resize(1712, 900)]];
const rows = [];

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  const browser = await connectBrowser(port);
  pid = (await browser.send("SystemInfo.getProcessInfo")).processInfo.find((p) => p.type === "browser")?.id;
  browser.close();
  await waitFor(() => ev(`document.querySelector("aside[data-sidebar-mode]")`), 30_000);
  for (const theme of ["light", "dark"]) {
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sidebarRail", "0"), localStorage.removeItem("works.sidebarCollapsed"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    for (const [stateName, apply] of STATES) {
      apply();
      await sleep(2000);
      for (const [pageName, hash] of PAGES) {
        await ev(`location.hash = ${JSON.stringify(hash)}`);
        await sleep(900);
        const row = await measure(`${theme}/${stateName}/${pageName}`);
        rows.push(row);
        if (pageName === "chat" || pageName === "setup") await shot(`${theme}-${stateName}-${pageName}`);
      }
    }
  }
  writeFileSync(join(outDir, "r1-medidas.json"), JSON.stringify(rows, null, 1));
  if (!process.env.R1_AUDIT) {
    for (const r of rows) {
      check(`${r.label}: tepi bawah shell = area isi jendela`, Math.abs(r.gapShell) < 0.5 && Math.abs(r.gapInner) < 0.5, `klien ${r.client}, inner ${r.inner}, shell ${r.shellBottom}`);
      if (r.settingsGap !== null) check(`${r.label}: footer Settings ${MOCKUP_BOTTOM}px dari tepi bawah`, Math.abs(r.settingsGap - MOCKUP_BOTTOM) < 0.5, `${r.settingsGap}px`);
    }
  }
} finally {
  page?.close?.();
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
