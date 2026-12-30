/**
 * 38.1 bukti Electron: menu `/` sebelum dan sesudah (backend asli, model tiruan tidak dipakai); light + dark.
 *   node apps/desktop/test/38-1-menu-perintah.mjs <folder-keluaran> <label> [folder-dist-ui]
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { freePort, killProcessTree, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const [outDir, label = "sesudah", uiDir = join(repoRoot, "apps", "ui", "dist")] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-38-1-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir, NO_PROXY: "127.0.0.1,localhost" } });

const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  WORKS_UI_DIR: uiDir,
  NO_PROXY: "127.0.0.1,localhost",
};
delete env.ELECTRON_RUN_AS_NODE;

const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (expr) => page.evaluate(expr);
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok: Boolean(ok), detail });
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

async function openWorkspace({ theme, width, height, model, hash = "#/chat", sidebarRail = "0", sidebarWidth = "245" }) {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  await ev(`(() => {
    window.__worksReloading = true;
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.uiSize", "default");
    localStorage.setItem("works.sidebarRail", ${JSON.stringify(sidebarRail)});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.sidebarWidth", ${JSON.stringify(sidebarWidth)});
    ${model ? `localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(model))});` : ""}
    location.hash = ${JSON.stringify(hash)};
    location.reload();
  })()`);
  if (hash.startsWith("#/chat")) {
    await waitFor(
      () => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`),
      25_000,
    );
    await waitForStableBox(page, "[data-workspace-tab-bar]");
  } else {
    await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector("main")`), 25_000);
  }
  await sleep(250);
}


const chatTab = (id, conv) => ({ id, kind: "chat", title: id, isPinned: false, color: null, status: "idle", providerId: "anthropic", ...(conv ? { conversationId: conv } : {}) });
const group = (id, tab) => ({ id, tabs: [tab], activeTabId: tab.id, recentTabIds: [tab.id] });
const single = (conv) => ({ version: 1, root: { type: "leaf", groupId: "g0" }, groups: { g0: group("g0", chatTab("t0", conv)) }, activeGroupId: "g0", preset: "1", filledGroupId: null });
const dual = (c0, c1) => ({
  version: 1,
  root: { type: "split", direction: "horizontal", ratios: [0.5, 0.5], children: [{ type: "leaf", groupId: "g0" }, { type: "leaf", groupId: "g1" }] },
  groups: { g0: group("g0", chatTab("t0", c0)), g1: group("g1", chatTab("t1", c1)) },
  activeGroupId: "g0", preset: "2x1", filledGroupId: null,
});
const api = (path) => ev(`(async () => {
  const r = await fetch(window.works.apiBase + ${JSON.stringify(path)}, { headers: { Authorization: "Bearer " + window.works.token } });
  return { status: r.status, body: await r.json().catch(() => null) };
})()`);
try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const listed = (await api("/api/conversations?limit=10")).body;
  const conv = (listed.conversations ?? listed.items ?? listed)[0].id;
  const menu = () => ev(`(() => { const l = document.querySelector('[role="listbox"][aria-label="Type / for quick commands"]'); if (!l) return null; return { rows: [...l.children].map((c) => c.textContent), height: Math.round(l.getBoundingClientRect().height) }; })()`);
  const type = async (text) => {
    await ev(`(() => { const e = document.querySelector('.composer-shell [role="textbox"]'); e.focus(); document.execCommand("selectAll"); document.execCommand("delete"); })()`);
    // Ketukan tombol sungguhan: Input.insertText pertama ke editor yang belum pernah diisi meninggalkan caret di 0 (juga di main), sehingga menu tidak terbuka.
    for (const ch of text) {
      await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: ch, text: ch, unmodifiedText: ch });
      await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: ch });
    }
    await sleep(400);
  };
  for (const theme of ["light", "dark"]) {
    await openWorkspace({ theme, width: 1280, height: 800, model: single(conv) });
    await waitFor(() => ev(`!!document.querySelector('.composer-shell [role="textbox"]')`), 15_000);
    await sleep(800);
    await type("/");
    const open = await menu();
    check(`${theme}: menu terbuka`, open, JSON.stringify(open));
    await shot(`${label}-${theme}-1-menu`);
    await type("/goal fix tests");
    const after = await menu();
    check(`${theme}: setelah argumen, kotak menu`, label === "sebelum" ? after?.rows.length === 0 : after === null, JSON.stringify(after));
    await shot(`${label}-${theme}-2-argumen`);
    await type("");
  }
} finally {
  try { page?.close?.(); } catch { /* sudah tertutup */ }
  killProcessTree(electron);
  await sleep(1500);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch { /* masih terkunci */ }
}
process.exit(results.every((r) => r.ok) ? 0 : 1);
