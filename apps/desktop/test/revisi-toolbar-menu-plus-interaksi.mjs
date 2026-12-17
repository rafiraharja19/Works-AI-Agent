/**
 * Uji Electron revisi pemilik 2026-12-17: garis di bawah strip tab (AppToolbar/tab bar) dihapus dan menu + tanpa bagian
 * "Agent (terminal)" (Create tab, New general chat + daftar agen tetap). Terang + gelap, 1280 dan 720 px.
 * Menangkap PNG ke docs/design/screenshots/revisi-toolbar-menu-plus/.
 *
 *   node apps/desktop/test/revisi-toolbar-menu-plus-interaksi.mjs [outDir]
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "revisi-toolbar-menu-plus");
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

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Page.enable").catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  const layout = {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: { g0: { id: "g0", tabs: [{ id: "tab-main", kind: "chat", title: "New chat", isPinned: false, color: "blue", status: "idle", providerId: "anthropic" }], activeTabId: "tab-main", recentTabIds: ["tab-main"] } },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };

  for (const theme of ["light", "dark"]) {
    for (const width of [1280, 720]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await ev(`(
        localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
        window.works.desktop.setTheme(${JSON.stringify(theme)}),
        localStorage.setItem("works.uiSize", "default"),
        localStorage.setItem("works.sidebarCollapsed", "0"),
        localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(layout))}),
        (window.__worksReloading = true, location.hash = "#/chat")
      )`);
      await page.send("Page.reload");
      await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`), 25_000);
      await waitForStableBox(page, "[data-workspace-tab-bar]");
      await sleep(400);

      const tag = `${theme}-${width}`;
      check(`[${tag}] data-theme sesuai`, await ev(`document.documentElement.getAttribute("data-theme") === ${JSON.stringify(theme)} || document.documentElement.classList.contains(${JSON.stringify(theme)})`));
      check(`[${tag}] tab bar tanpa border bawah`, await ev(`parseFloat(getComputedStyle(document.querySelector("[data-workspace-tab-bar]")).borderBottomWidth) === 0`));
      check(`[${tag}] tab aktif tetap ada`, await ev(`!!document.querySelector("[data-workspace-tab-bar] [data-tab-id=\\"tab-main\\"]")`));
      check(`[${tag}] 0 scroll horizontal`, await ev(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`));
      await shot(`toolbar-${tag}`);

      if (width === 1280) {
        await click(`document.querySelector('[aria-label="New tab"]')`);
        await waitFor(() => has("[data-new-tab-menu]"), 5_000);
        check(`[${tag}] menu +: bagian Agent (terminal) tidak ada`, !(await has("[data-new-tab-agents]")) && !(await ev(`document.querySelector("[data-new-tab-menu]").innerText.includes("Agent (terminal)")`)));
        check(`[${tag}] menu +: Create tab tetap ada`, await ev(`/create tab/i.test(document.querySelector("[data-new-tab-menu]").innerText)`));
        check(`[${tag}] menu +: New general chat tetap ada`, await ev(`/new general chat/i.test(document.querySelector("[data-new-tab-menu]").innerText)`));
        await shot(`menu-plus-${tag}`);
        await ev(`document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true }))`);
      }
    }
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
