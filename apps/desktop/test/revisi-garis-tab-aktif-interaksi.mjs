/**
 * Uji Electron: garis terang 2 px di bawah strip tab (indikator pane aktif, box-shadow --primary) dihapus pada layout multi-pane.
 * Sebelum = CSS lama disuntik ulang lewat JS; sesudah = build apa adanya. Terang + gelap. PNG ke docs/design/screenshots/revisi-garis-tab-aktif/.
 *
 *   node apps/desktop/test/revisi-garis-tab-aktif-interaksi.mjs [outDir]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { delimiter, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "revisi-garis-tab-aktif");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-revisi-tm-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });

const fakeBin = mkdtempSync(join(tmpdir(), "works-fake-bin-"));
const fakeAgent = join(here, "fixtures", "fake-agent.mjs");
for (const name of ["claude", "codex"]) writeFileSync(join(fakeBin, `${name}.cmd`), `@echo off\r\n"${process.execPath}" "${fakeAgent}" ${name} %*\r\n`);
const settingsDir = join(dataDir, "agent-hooks");
const settingsFiles = () => (existsSync(settingsDir) ? readdirSync(settingsDir) : []);

const port = await freePort();
const env = { ...process.env, PATH: `${fakeBin}${delimiter}${process.env.PATH}`, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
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

const tab = (id, title) => ({ id, kind: "chat", title, isPinned: false, color: "blue", status: "idle", providerId: "anthropic" });

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  const layout = {
    version: 1,
    root: { type: "split", direction: "vertical", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
    groups: {
      g0: { id: "g0", tabs: [tab("t0", "New chat")], activeTabId: "t0", recentTabIds: ["t0"] },
      g1: { id: "g1", tabs: [tab("t1", "Second chat")], activeTabId: "t1", recentTabIds: ["t1"] },
    },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };
  const barShadow = () => ev(`getComputedStyle(document.querySelector('[data-workspace-tab-bar]')).boxShadow`);

  for (const theme of ["light", "dark"]) {
    await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
    await ev(`(
      localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
      window.works.desktop.setTheme(${JSON.stringify(theme)}),
      localStorage.setItem("works.uiSize", "default"),
      localStorage.setItem("works.sidebarCollapsed", "1"),
      localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layout))}),
      (window.__worksReloading = true, location.hash = "#/chat")
    )`);
    await page.send("Page.reload");
    await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && document.querySelectorAll('[data-workspace-tab-bar]').length === 2`), 25_000);
    await waitForStableBox(page, "[data-workspace-tab-bar]");
    await sleep(400);

    check(`[${theme}] dua pane tampil`, await ev(`document.querySelectorAll('[data-workspace-tab-bar]').length === 2`));
    const after = await barShadow();
    check(`[${theme}] sesudah: tab bar pane aktif tanpa garis (box-shadow none)`, after === "none", after);
    await shot(`sesudah-${theme}`);

    // sebelum: suntik CSS lama
    await ev(`(() => { const s = document.createElement("style"); s.id = "__old"; s.textContent = ".workspace-tab-bar-active{box-shadow:inset 0 -2px 0 0 var(--primary)}"; document.head.appendChild(s); document.querySelector('[data-workspace-tab-bar]').classList.add("workspace-tab-bar-active"); })()`);
    const before = await barShadow();
    check(`[${theme}] sebelum (CSS lama): garis 2 px ada`, before !== "none", before);
    await shot(`sebelum-${theme}`);
  }
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  page?.close?.();
  killProcessTree(electron);
  for (const dir of [dataDir, fakeBin]) {
    try {
      rmSync(dir, { recursive: true, force: true });
    } catch {
      /* file lock sementara di Windows */
    }
  }
}

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
