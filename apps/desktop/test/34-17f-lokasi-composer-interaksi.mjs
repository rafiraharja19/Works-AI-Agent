/**
 * 34.17f bukti Electron lokasi lain: halaman awal, pane split (fokus/tidak), giliran berjalan, side chat; light + dark.
 *   node apps/desktop/test/34-17f-lokasi-composer-interaksi.mjs docs/design/screenshots/34-17f-composer-ringkas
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "34-17f-composer-ringkas");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-34-17f-b-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) {
  execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });
}

const port = await freePort();
const env = {
  ...process.env,
  WORKS_DATA_DIR: dataDir,
  WORKS_DEBUG_PORT: String(port),
  WORKS_PYTHON: python,
  WORKS_UI_DIR: join(repoRoot, "apps", "ui", "dist"),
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
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    localStorage.setItem("works.sidebarRail", ${JSON.stringify(sidebarRail)}),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.sidebarWidth", ${JSON.stringify(sidebarWidth)})
  )`);
  if (model) {
    await ev(`localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(model))})`);
  }
  await ev(`(window.__worksReloading = true, location.hash = ${JSON.stringify(hash)})`);
  await page.send("Page.reload");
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
const info = (sel) => ev(`(() => { const s = document.querySelector(${JSON.stringify(sel)}); if (!s) return null; return { compact: s.dataset.compact, w: Math.round(s.getBoundingClientRect().width) }; })()`);
const measure = async (sel) => { await sleep(500); return info(sel); };
const click = async (sel) => {
  const p = await ev(`(() => { const e = document.querySelector(${JSON.stringify(sel)}); if (!e) return null; const r = e.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!p) return false;
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await sleep(300);
  return true;
};
const key = async (k, code, vk, modifiers = 0) => {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers });
  await sleep(300);
};
const ph = (pane) => `${pane ? `[data-workspace-pane="${pane}"] ` : ""}.composer-shell:not([data-side-composer]) [data-composer-strip-placeholder]`;
const sh = (pane) => `${pane ? `[data-workspace-pane="${pane}"] ` : ""}.composer-shell:not([data-side-composer])`;

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const convIds = await ev(`(async () => {
    const r = await fetch(window.works.apiBase + "/api/conversations?limit=5", { headers: { Authorization: "Bearer " + window.works.token } });
    const b = await r.json();
    return (b.conversations ?? b.items ?? b).map((c) => c.id);
  })()`);
  check("seed punya >= 2 percakapan", convIds.length >= 2, String(convIds.length));
  const blur = () => click("[data-workspace-tab-bar]");

  for (const theme of ["light", "dark"]) {
    console.log(`\n=== ${theme} ===`);
    // 1. halaman awal (tab chat tanpa percakapan)
    await openWorkspace({ theme, width: 1280, height: 800, model: single(null) });
    await waitFor(() => ev(`!!document.querySelector('${sh()}')`), 15_000);
    await blur();
    const l0 = await measure(sh());
    check(`${theme}: halaman awal ringkas`, l0?.compact === "true", JSON.stringify(l0));
    await shot(`${theme}-8-halaman-awal-ringkas`);
    await click(ph());
    const l1 = await measure(sh());
    check(`${theme}: halaman awal melebar saat fokus`, l1?.compact === "false" && l1.w > l0.w, JSON.stringify(l1));
    await shot(`${theme}-9-halaman-awal-fokus`);

    // 2. pane split: g0 fokus, g1 tidak
    await openWorkspace({ theme, width: 1920, height: 1080, model: dual(convIds[0], convIds[1]) });
    await waitFor(() => ev(`!!document.querySelector('${sh("g0")}')`), 15_000);
    await blur();
    const s0 = await measure(sh("g0"));
    check(`${theme}: split dua pane ringkas`, s0?.compact === "true", JSON.stringify(s0));
    await click(ph("g0"));
    const f0 = await measure(sh("g0"));
    const inactive = await ev(`!!document.querySelector('[data-workspace-pane="g1"] [data-inactive-chat-pane]') || !document.querySelector('${sh("g1")}')`);
    check(`${theme}: split pane fokus lebar, pane tidak aktif tanpa composer`, f0?.compact === "false" && f0.w > s0.w && inactive, JSON.stringify({ s0, f0, inactive }));
    await shot(`${theme}-10-split-satu-fokus`);

    // 3. giliran berjalan + side chat (satu pane)
    await openWorkspace({ theme, width: 1280, height: 800, model: single(convIds[0]) });
    await waitFor(() => ev(`!!document.querySelector('${sh()}')`), 15_000);
    await click(ph());
    await page.send("Input.insertText", { text: "Halo" });
    await sleep(250);
    await key("Enter", "Enter", 13);
    let shotRun = false;
    const running = await waitFor(async () => {
      const m = await ev(`(() => { const s = document.querySelector('${sh()}'); return s?.querySelector('button[aria-label="Stop answer"]') ? s.dataset.compact : null; })()`);
      if (m && !shotRun) { shotRun = true; await shot(`${theme}-11-giliran-berjalan`); }
      return m ? { compact: m } : null;
    }, 8000);
    if (running) check(`${theme}: giliran berjalan ringkas walau fokus`, running.compact === "true", JSON.stringify(running));
    else check(`${theme}: giliran berjalan tertangkap`, false, "Stop tidak muncul");
    await sleep(2000);
    await blur();
    await key(";", "Semicolon", 186, 2);
    if (await waitFor(() => ev(`!!document.querySelector("[data-side-composer]")`), 6000)) {
      const si = await measure("[data-side-composer]");
      check(`${theme}: side chat ringkas`, si?.compact === "true", JSON.stringify(si));
      await shot(`${theme}-6-side-ringkas`);
      await click("[data-side-composer] [data-composer-strip-placeholder]");
      const so = await measure("[data-side-composer]");
      check(`${theme}: side chat melebar saat fokus`, so?.compact === "false" && so.w > si.w, JSON.stringify(so));
      await shot(`${theme}-7-side-fokus`);
    } else check(`${theme}: side chat terbuka`, false, "tidak muncul");
  }
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  try { page?.close?.(); } catch {}
  killProcessTree(electron);
  try { rmSync(dataDir, { recursive: true, force: true }); } catch {}
  const bad = results.filter((r) => !r.ok).length;
  console.log(`\nTotal cek: ${results.length}, gagal: ${bad}`);
  process.exit(bad ? 1 : 0);
}
