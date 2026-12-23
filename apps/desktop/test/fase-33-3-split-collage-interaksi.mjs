/**
 * Uji Electron nyata untuk Fase 33.3 (Split & kolase 1–4 pane, F5):
 * 1. Verifikasi `.workspace-top-bar` vs `.workspace-tab-bar` (pane kiri/bawah bebas padding kanan titleBarOverlay) & 0 horizontal scroll.
 * 2. Preset `1`, `2x1`, `1x2`, `1+3`, `2x2`, `4x1`; tab tersembunyi di `g1..g3` tetap utuh saat `2x2 -> 1 -> 2x2`.
 * 3. Auto-rail sidebar (`4x1` -> rail ~56 px; kembali `1`/`2x1` -> expanded) & Reset memulihkan proporsi + lebar sidebar 245 px.
 * 4. Drag `resizer-v` / `resizer-h` mengubah lebar/tinggi pane nyata di DOM.
 * 5. Mode Fill (`⤢` / `⤡`) memperbesar pane aktif dan memulihkan grid split.
 * 6. Drag-swap `⋮⋮`, drag tab lintas pane, drag-to-split tepi (maks 4 pane O-4), serta menu `⋯ -> Open parallel` di `SidebarRecents`.
 * 7. Rute `/inbox` & `/settings` tanpa preset bar / tab bar aktif, plus 0 console.error & 0 pageerror tak terduga.
 * 8. Menangkap 14 PNG ke `docs/design/screenshots/fase-33-3-split-collage/`.
 *
 * Isolasi wajib: WORKS_DATA_DIR sementara, NO_PROXY=127.0.0.1,localhost, port bebas,
 * dan hanya mematikan PID child Electron milik skrip ini.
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-33-3-split-collage");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-33-3-"));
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

function buildMultiPaneModel(convIds) {
  const [c0, c1, c2] = convIds;
  return {
    version: 1,
    root: {
      type: "split",
      direction: "horizontal",
      ratios: [0.5, 0.5],
      children: [
        { type: "leaf", groupId: "g0" },
        { type: "leaf", groupId: "g1" },
      ],
    },
    groups: {
      g0: {
        id: "g0",
        tabs: [
          {
            id: "tab-home",
            kind: "bot-chat",
            title: "Works UI",
            isPinned: true,
            isPinnedHome: true,
            color: "purple",
            status: "idle",
            botId: "works-ui",
          },
          {
            id: "tab-c0",
            kind: "chat",
            title: "Main workspace thread",
            isPinned: false,
            color: "blue",
            status: "working",
            providerId: "anthropic",
            ...(c0 ? { conversationId: c0 } : {}),
          },
          {
            id: "tab-extra-0",
            kind: "file-preview",
            title: "works-design.md",
            filePath: "docs/design/works-design.md",
            isPinned: false,
            color: "yellow",
            status: "idle",
          },
        ],
        activeTabId: "tab-c0",
        recentTabIds: ["tab-home", "tab-extra-0", "tab-c0"],
      },
      g1: {
        id: "g1",
        tabs: [
          {
            id: "tab-c1",
            kind: "chat",
            title: "Parallel audit",
            isPinned: false,
            color: "green",
            status: "done",
            providerId: "openai",
            ...(c1 ? { conversationId: c1 } : {}),
          },
          {
            id: "tab-term-1",
            kind: "terminal",
            title: "PowerShell",
            shellId: "pwsh",
            isPinned: false,
            color: null,
            status: "idle",
            dormant: true,
          },
        ],
        activeTabId: "tab-c1",
        recentTabIds: ["tab-term-1", "tab-c1"],
      },
      g2: {
        id: "g2",
        tabs: [
          {
            id: "tab-browser-2",
            kind: "browser",
            title: "Works docs",
            url: "https://example.com/docs",
            isPinned: false,
            color: "blue",
            status: "unread",
            dormant: true,
          },
        ],
        activeTabId: "tab-browser-2",
        recentTabIds: ["tab-browser-2"],
      },
      g3: {
        id: "g3",
        tabs: [
          {
            id: "tab-c2",
            kind: "chat",
            title: "Review notes",
            isPinned: false,
            color: null,
            status: "idle",
            providerId: "gemini",
            ...(c2 ? { conversationId: c2 } : {}),
          },
        ],
        activeTabId: "tab-c2",
        recentTabIds: ["tab-c2"],
      },
    },
    activeGroupId: "g0",
    preset: "2x1",
    filledGroupId: null,
  };
}

function buildSinglePaneModel(convId) {
  return {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: {
      g0: {
        id: "g0",
        tabs: [
          {
            id: "tab-home",
            kind: "bot-chat",
            title: "Works UI",
            isPinned: true,
            isPinnedHome: true,
            color: "purple",
            status: "idle",
            botId: "works-ui",
          },
          {
            id: "tab-c0",
            kind: "chat",
            title: "Split workspace plan",
            isPinned: false,
            color: "blue",
            status: "idle",
            providerId: "anthropic",
            ...(convId ? { conversationId: convId } : {}),
          },
        ],
        activeTabId: "tab-c0",
        recentTabIds: ["tab-home", "tab-c0"],
      },
    },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };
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

async function dragByCoords(x1, y1, x2, y2, steps = 10) {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: x1, y: y1, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: x1, y: y1, button: "left", buttons: 1, clickCount: 1 });
  for (let i = 1; i <= steps; i += 1) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const y = y1 + ((y2 - y1) * i) / steps;
    await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "left", buttons: 1 });
    await sleep(16);
  }
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: x2, y: y2, button: "left", buttons: 0, clickCount: 1 });
}

async function rightClickSelector(selector) {
  await waitFor(() => ev(`!!document.querySelector(${JSON.stringify(selector)})`), 5_000);
  await waitForStableBox(page, selector);
  const diag = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return { reason: "no-el" };
    const r = el.getBoundingClientRect();
    const strip = el.closest('[data-workspace-tab-strip]');
    const sr = strip ? strip.getBoundingClientRect() : null;
    const left = sr ? Math.max(r.left, sr.left) : r.left;
    const right = sr ? Math.min(r.right, sr.right) : r.right;
    if (right <= left) return { reason: "clipped", r, sr, left, right };
    return { ok: true, x: left + (right - left) / 2, y: r.top + r.height / 2 };
  })()`);
  if (!diag?.ok) throw new Error("Missing visible element for right click: " + selector + " -> " + JSON.stringify(diag));
  const box = diag;
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y, button: "none", buttons: 0 });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: box.x, y: box.y, button: "right", buttons: 2, clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: box.x, y: box.y, button: "right", buttons: 0, clickCount: 1 });
  const menuOpened = await waitFor(() => ev(`!!document.querySelector('[role="menu"][data-state="open"]')`), 5_000);
  if (!menuOpened) throw new Error("ContextMenu did not open for: " + selector + " at " + JSON.stringify(box));
}

async function openContextSubmenu(triggerSelector) {
  await waitFor(() => ev(`!!document.querySelector(${JSON.stringify(triggerSelector)})`), 5_000);
  const box = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(triggerSelector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!box) throw new Error("Missing submenu trigger: " + triggerSelector);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: box.x, y: box.y, button: "none", buttons: 0 });
  await sleep(120);
  await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(triggerSelector)});
    el?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true }));
  })()`);
  await waitFor(() => ev(`document.querySelectorAll('[role="menu"][data-state="open"]').length >= 2`), 5_000);
  await sleep(120);
}

async function closeContextMenus() {
  await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape" });
  await waitFor(() => ev(`document.querySelectorAll('[role="menu"][data-state="open"]').length === 0`), 5_000).catch(() => {});
  await sleep(120);
}

async function choosePresetViaContextMenu(tabSelector, presetId) {
  await rightClickSelector(tabSelector);
  await openContextSubmenu('[data-tab-ctx-layout]');
  await ev(`document.querySelector('[role="menu"][data-state="open"] [data-workspace-preset="' + ${JSON.stringify(presetId)} + '"]')?.click()`);
  await waitFor(() => ev(`document.querySelectorAll('[role="menu"][data-state="open"]').length === 0`), 5_000);
  await sleep(150);
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await page.send("Runtime.enable").catch(() => {});

  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") {
      runtimeErrors.push(params?.exceptionDetails?.text || "Runtime.exceptionThrown");
    } else if (method === "Runtime.consoleAPICalled" && params?.type === "error") {
      const text = (params.args || []).map((a) => a.value ?? a.description ?? "").join(" ");
      if (!/favicon|404|net::ERR/i.test(text)) {
        runtimeErrors.push(text);
      }
    }
  });

  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

  const convIds = await ev(`(async () => {
    try {
      const r = await fetch(window.works.apiBase + "/api/conversations?limit=5", {
        headers: { Authorization: "Bearer " + window.works.token },
      });
      const b = await r.json();
      return (b.conversations ?? b.items ?? b).map((c) => c.id);
    } catch {
      return [];
    }
  })()`);

  const singleModel = buildSinglePaneModel(convIds[0]);
  const multiModel = buildMultiPaneModel(convIds);

  // 1. Screenshot + verifikasi tema light & dark (tab bar 48 px bg-background, konteks menu, edge-to-edge y=0)
  for (const theme of ["light", "dark"]) {
    const expectedBg = theme === "dark" ? "rgb(10, 10, 10)" : "rgb(255, 255, 255)";

    // 1a. Mode 1-pane: 48 px bg-background sejajar y=0 + klik kanan tab menu Layout Presets
    await openWorkspace({ theme, width: 1280, height: 800, model: singleModel });
    await rightClickSelector('[data-tab-id="tab-c0"]');
    await openContextSubmenu('[data-tab-ctx-layout]');
    const ctxCheck = await ev(`(() => {
      const bar = document.querySelector('[data-workspace-tab-bar]');
      const r = bar?.getBoundingClientRect();
      const pane = document.querySelector('[data-workspace-pane="g0"]');
      const pr = pane?.getBoundingClientRect();
      const presets = [...document.querySelectorAll('[role="menu"][data-state="open"] [data-workspace-preset]')].map((b) => b.getAttribute('data-workspace-preset'));
      return {
        barHeight: r ? Math.round(r.height) : 0,
        barTop: r ? Math.round(r.top) : -1,
        paneTop: pr ? Math.round(pr.top) : -1,
        bg: bar ? getComputedStyle(bar).backgroundColor : '',
        topDrag: Boolean(bar?.classList.contains('workspace-top-drag')),
        clearance: Boolean(bar?.classList.contains('workspace-titlebar-clearance')),
        noOldPresetBar: document.querySelectorAll('[data-workspace-preset-bar], [data-workspace-layout-trigger]').length === 0,
        hasMoveSplit: !!document.querySelector('[data-tab-ctx-move-split]'),
        presets,
        hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    })()`);
    check(
      `${theme} 1280x800 1-pane: bar 48 px bg-background y=0 tanpa bilah Layout, menu klik kanan 6 preset`,
      ctxCheck.barHeight === 48 &&
        ctxCheck.barTop === 0 &&
        ctxCheck.paneTop === 0 &&
        ctxCheck.bg === expectedBg &&
        ctxCheck.topDrag &&
        ctxCheck.clearance &&
        ctxCheck.noOldPresetBar &&
        ctxCheck.hasMoveSplit &&
        ctxCheck.presets.join(",") === "1,2x1,1x2,1+3,2x2,4x1" &&
        !ctxCheck.hscroll,
      JSON.stringify(ctxCheck),
    );
    await shot(`${theme}-1280x800-tab-context-menu`);
    await closeContextMenus();

    // 1b. Preset 2x1 di 1280x800 (clearance hanya di pane kanan atas, tanpa celah/bilah atas)
    await openWorkspace({ theme, width: 1280, height: 800, model: multiModel });
    const twoCol = await ev(`(() => {
      const bar0 = document.querySelector('[data-workspace-pane="g0"] [data-workspace-tab-bar]');
      const bar1 = document.querySelector('[data-workspace-pane="g1"] [data-workspace-tab-bar]');
      const r0 = bar0?.getBoundingClientRect();
      const r1 = bar1?.getBoundingClientRect();
      const res = document.querySelector('[data-workspace-resizer="vertical"]')?.getBoundingClientRect();
      return {
        panes: document.querySelectorAll('[data-workspace-pane]').length,
        noOldPresetBar: document.querySelectorAll('[data-workspace-preset-bar], [data-workspace-layout-trigger]').length === 0,
        heights: [r0 ? Math.round(r0.height) : 0, r1 ? Math.round(r1.height) : 0],
        tops: [r0 ? Math.round(r0.top) : -1, r1 ? Math.round(r1.top) : -1],
        bgs: [bar0 ? getComputedStyle(bar0).backgroundColor : '', bar1 ? getComputedStyle(bar1).backgroundColor : ''],
        g0Drag: Boolean(bar0?.classList.contains('workspace-top-drag')),
        g0Clear: Boolean(bar0?.classList.contains('workspace-titlebar-clearance')),
        g1Drag: Boolean(bar1?.classList.contains('workspace-top-drag')),
        g1Clear: Boolean(bar1?.classList.contains('workspace-titlebar-clearance')),
        resizerPx: res ? Math.round(res.width) : 0,
        hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    })()`);
    check(
      `${theme} 1280x800 2x1: edge-to-edge y=0 bar 48 px bg=${expectedBg}, clearance hanya kanan atas, resizer 1 px`,
      twoCol.panes === 2 &&
        twoCol.noOldPresetBar &&
        twoCol.heights[0] === 48 &&
        twoCol.heights[1] === 48 &&
        twoCol.tops[0] === 0 &&
        twoCol.tops[1] === 0 &&
        twoCol.bgs[0] === expectedBg &&
        twoCol.bgs[1] === expectedBg &&
        twoCol.g0Drag &&
        !twoCol.g0Clear &&
        twoCol.g1Drag &&
        twoCol.g1Clear &&
        twoCol.resizerPx === 1 &&
        !twoCol.hscroll,
      JSON.stringify(twoCol),
    );
    await shot(`${theme}-1280x800-preset-2x1`);

    // 1c. Preset 2x2 di 1280x800 (baris bawah tanpa top-drag maupun clearance, tanpa pengulangan judul pane/viewport, chip logo provider)
    await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "2x2");
    await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 4`), 5_000);
    await sleep(220);
    const grid2x2 = await ev(`(() => {
      const b0 = document.querySelector('[data-workspace-pane="g0"] [data-workspace-tab-bar]');
      const b1 = document.querySelector('[data-workspace-pane="g1"] [data-workspace-tab-bar]');
      const b2 = document.querySelector('[data-workspace-pane="g2"] [data-workspace-tab-bar]');
      const b3 = document.querySelector('[data-workspace-pane="g3"] [data-workspace-tab-bar]');
      const g1Body = document.querySelector('[data-inactive-chat-pane="g1"]');
      const g2Browser = document.querySelector('[data-workspace-dormant="browser"]');
      const tabLogo0 = document.querySelector('[data-tab-id="tab-c0"] [data-provider-logo]');
      return {
        topDrag: [b0, b1, b2, b3].map((b) => Boolean(b?.classList.contains('workspace-top-drag'))),
        clearance: [b0, b1, b2, b3].map((b) => Boolean(b?.classList.contains('workspace-titlebar-clearance'))),
        noInactiveRepeatTitle: Boolean(g1Body) && !g1Body.innerText.includes('Parallel audit'),
        noBrowserRepeatH2: Boolean(g2Browser) && g2Browser.querySelectorAll('h2').length === 0,
        hasTabProviderLogo: Boolean(tabLogo0),
        noTabBarStatus: !document.querySelector('[data-workspace-tab-bar] [data-activity-header], [data-workspace-tab-bar] [data-mode-badge]'),
      };
    })()`);
    check(
      `${theme} 1280x800 2x2: edge/clearance tepat, tanpa ulang judul di badan/viewport, chip tab berlogo, tab bar bersih status`,
      grid2x2.topDrag.join(",") === "true,true,false,false" &&
        grid2x2.clearance.join(",") === "false,true,false,false" &&
        grid2x2.noInactiveRepeatTitle &&
        grid2x2.noBrowserRepeatH2 &&
        grid2x2.hasTabProviderLogo &&
        grid2x2.noTabBarStatus,
      JSON.stringify(grid2x2),
    );
    await shot(`${theme}-1280x800-preset-2x2`);

    // 1d. Preset 1+3 di 1280x800
    await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "1+3");
    await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 4`), 5_000);
    await sleep(220);
    await shot(`${theme}-1280x800-preset-1plus3`);

    // 1e. Preset 4x1 + auto-rail di 1280x800
    await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "4x1");
    await waitFor(() => ev(`document.querySelector('#app-sidebar')?.getAttribute('data-sidebar-mode') === 'rail'`), 5_000);
    await sleep(320);
    const railCheck = await ev(`(() => {
      const aside = document.querySelector('#app-sidebar');
      const pane0 = document.querySelector('[data-workspace-pane="g0"]');
      const paneRect = pane0?.getBoundingClientRect();
      const shell = pane0?.querySelector('.composer-shell');
      const shellRect = shell?.getBoundingClientRect();
      const sendBtn = pane0?.querySelector('[data-chat-composer] button[type="submit"]');
      const sendRect = sendBtn?.getBoundingClientRect();
      const activeStripTab = pane0?.querySelector('[data-workspace-tab-strip] [role="tab"][aria-selected="true"]');
      const activeTabAny = pane0?.querySelector('[role="tab"][aria-selected="true"]');
      const tabRect = (activeStripTab || activeTabAny)?.getBoundingClientRect();
      const homeTitle = pane0?.querySelector('[data-pinned-home-slot] [data-tab-id] span.truncate');
      const homeTitleVisible = homeTitle ? getComputedStyle(homeTitle).display !== 'none' : false;
      const g3Bar = document.querySelector('[data-workspace-pane="g3"] [data-workspace-tab-bar]');
      return {
        mode: aside?.getAttribute('data-sidebar-mode'),
        width: aside ? Math.round(aside.getBoundingClientRect().width) : 0,
        panes: document.querySelectorAll('[data-workspace-pane]').length,
        hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        paneWidth: paneRect ? Math.round(paneRect.width) : 0,
        sendRightOk: Boolean(sendRect && shellRect && paneRect && sendRect.right <= shellRect.right + 1 && sendRect.right <= paneRect.right + 1),
        sendWidth: sendRect ? Math.round(sendRect.width) : 0,
        activeTabWidth: tabRect ? Math.round(tabRect.width) : 0,
        homeTitleHidden: !homeTitleVisible,
        g3Clear: Boolean(g3Bar?.classList.contains('workspace-titlebar-clearance')),
      };
    })()`);
    check(
      `${theme} 1280x800 4x1: auto-rail ~56 px, Send di dalam composer/pane, tab aktif >= 50 px`,
      railCheck.mode === "rail" &&
        railCheck.width >= 52 &&
        railCheck.width <= 60 &&
        railCheck.panes === 4 &&
        !railCheck.hscroll &&
        railCheck.sendRightOk &&
        railCheck.sendWidth >= 24 &&
        railCheck.activeTabWidth >= 50 &&
        railCheck.homeTitleHidden &&
        railCheck.g3Clear,
      JSON.stringify(railCheck),
    );
    await shot(`${theme}-1280x800-preset-4x1-rail`);

    // 1f. Preset 2x1 di 720x800 + tombol Open navigation overlay (!docked, hanya di pane kiri atas g0)
    await openWorkspace({ theme, width: 720, height: 800, model: multiModel });
    const navTriggerState = await ev(`(() => {
      const triggers = [...document.querySelectorAll('[data-sidebar-overlay-trigger]')];
      const r = triggers[0]?.getBoundingClientRect();
      return {
        count: triggers.length,
        paneId: triggers[0]?.closest('[data-workspace-pane]')?.getAttribute('data-workspace-pane') || null,
        visible: Boolean(r && r.width > 0 && r.height > 0),
      };
    })()`);
    let navOverlayWorks = false;
    if (navTriggerState.visible) {
      await ev(`document.querySelector('[data-sidebar-overlay-trigger]')?.click()`);
      const opened = await waitFor(() => ev(`!!document.querySelector('[role="dialog"][aria-label="Main navigation"]')`), 5_000);
      if (opened) {
        await ev(`document.querySelector('button[aria-label="Close navigation"]')?.click()`);
        const closed = await waitFor(() => ev(`!document.querySelector('[role="dialog"][aria-label="Main navigation"]')`), 5_000);
        navOverlayWorks = Boolean(closed);
      }
    }
    await sleep(150);
    const narrowCheck = await ev(`(() => {
      const bars = [...document.querySelectorAll('[data-workspace-tab-bar]')];
      return {
        panes: document.querySelectorAll('[data-workspace-pane]').length,
        bars48: bars.every((b) => Math.round(b.getBoundingClientRect().height) === 48),
        hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        navCount: ${JSON.stringify(navTriggerState.count)},
        navPaneId: ${JSON.stringify(navTriggerState.paneId)},
        navOverlayWorks: ${JSON.stringify(navOverlayWorks)},
      };
    })()`);
    check(
      `${theme} 720x800 2x1: 2 pane 48 px bersih, tombol Open navigation hanya di kiri atas & buka overlay`,
      narrowCheck.panes === 2 &&
        narrowCheck.bars48 &&
        !narrowCheck.hscroll &&
        narrowCheck.navCount === 1 &&
        narrowCheck.navPaneId === "g0" &&
        narrowCheck.navOverlayWorks,
      JSON.stringify(narrowCheck),
    );
    await shot(`${theme}-720x800-preset-2x1`);
  }

  // 2. Dark 1920x1080 preset 2x2
  await openWorkspace({ theme: "dark", width: 1920, height: 1080, model: multiModel });
  await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "2x2");
  await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 4`), 5_000);
  await sleep(220);
  const fullHdG1 = await ev(`(() => {
    const tab = document.querySelector('[data-workspace-pane="g1"] [data-tab-id="tab-c1"]');
    const bar = document.querySelector('[data-workspace-pane="g1"] [data-workspace-tab-bar]');
    const tabRect = tab?.getBoundingClientRect();
    const pr = bar ? parseFloat(getComputedStyle(bar).paddingRight) : 9999;
    return { tabWidth: tabRect ? Math.round(tabRect.width) : 0, paddingRight: Math.round(pr) };
  })()`);
  check(
    "dark 1920x1080 2x2: tab kanan atas >= 80 px & paddingRight <= 180 px",
    fullHdG1.tabWidth >= 80 && fullHdG1.paddingRight <= 180,
    JSON.stringify(fullHdG1),
  );
  await shot("dark-1920x1080-preset-2x2");

  // 3. Interaksi lengkap pada 1280x800 dark
  // 3a. Move Tab to Split -> Right lewat menu klik kanan pada tab (termasuk 1-pane 1-tab!)
  const oneTabModel = {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: {
      g0: {
        id: "g0",
        tabs: [
          {
            id: "tab-sole",
            kind: "chat",
            title: "Sole chat",
            isPinned: false,
            color: null,
            status: "idle",
            ...(convIds[0] ? { conversationId: convIds[0] } : {}),
          },
        ],
        activeTabId: "tab-sole",
        recentTabIds: ["tab-sole"],
      },
    },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };
  await openWorkspace({ theme: "dark", width: 1280, height: 800, model: oneTabModel });
  await rightClickSelector('[data-tab-id="tab-sole"]');
  await openContextSubmenu('[data-tab-ctx-move-split]');
  await ev(`document.querySelector('[role="menu"][data-state="open"] [data-tab-ctx-split="right"]')?.click()`);
  await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 2`), 5_000);
  const moveSplitOk = await ev(`!!document.querySelector('[data-workspace-pane="g1"] [data-tab-id="tab-sole"]')`);
  check("klik kanan Move Tab to Split -> Right membelah pane 1-tab ke kanan", moveSplitOk);

  // 3b. Auto-rail 4x1 -> kembali ke 2x1 -> expand sidebar & Reset memulihkan sidebar 245 px + rasio lewat klik kanan
  await openWorkspace({ theme: "dark", width: 1280, height: 800, model: multiModel, sidebarWidth: "310" });
  await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "4x1");
  await waitFor(() => ev(`document.querySelector('#app-sidebar')?.getAttribute('data-sidebar-mode') === 'rail' && Math.round(document.querySelector('#app-sidebar')?.getBoundingClientRect().width || 0) <= 60`), 5_000);
  await sleep(150);
  await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "2x1");
  await waitFor(() => ev(`document.querySelector('#app-sidebar')?.getAttribute('data-sidebar-mode') === 'expanded' && Math.round(document.querySelector('#app-sidebar')?.getBoundingClientRect().width || 0) >= 240`), 5_000);
  await sleep(150);

  // Drag resizer-v nyata mengubah lebar pane di DOM
  const resizerBox = await ev(`(() => {
    const r = document.querySelector('[data-workspace-resizer="vertical"]')?.getBoundingClientRect();
    const g0 = document.querySelector('[data-workspace-pane="g0"]')?.getBoundingClientRect();
    return r && g0 ? { rx: r.left + r.width / 2, ry: r.top + r.height / 2, g0Width: g0.width } : null;
  })()`);
  await dragByCoords(resizerBox.rx, resizerBox.ry, resizerBox.rx + 120, resizerBox.ry);
  await sleep(150);
  const g0AfterDrag = await ev(`document.querySelector('[data-workspace-pane="g0"]')?.getBoundingClientRect().width`);
  check("drag resizer-v 1 px mengubah lebar pane g0 secara nyata", g0AfterDrag > resizerBox.g0Width + 60, `${Math.round(resizerBox.g0Width)} -> ${Math.round(g0AfterDrag)}`);

  // Uji resizer-h di 1x2 lalu Reset via ContextMenu
  await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "1x2");
  await waitFor(() => ev(`!!document.querySelector('[data-workspace-resizer="horizontal"]')`), 5_000);
  const resizerHBox = await ev(`(() => {
    const r = document.querySelector('[data-workspace-resizer="horizontal"]')?.getBoundingClientRect();
    const g0 = document.querySelector('[data-workspace-pane="g0"]')?.getBoundingClientRect();
    return r && g0 ? { rx: r.left + r.width / 2, ry: r.top + r.height / 2, g0Height: g0.height } : null;
  })()`);
  await dragByCoords(resizerHBox.rx, resizerHBox.ry, resizerHBox.rx, resizerHBox.ry + 80);
  await sleep(150);
  const g0HeightAfterDrag = await ev(`document.querySelector('[data-workspace-pane="g0"]')?.getBoundingClientRect().height`);
  check("drag resizer-h 1 px mengubah tinggi pane g0 secara nyata", g0HeightAfterDrag > resizerHBox.g0Height + 40, `${Math.round(resizerHBox.g0Height)} -> ${Math.round(g0HeightAfterDrag)}`);

  await rightClickSelector('[data-tab-id="tab-c0"]');
  await openContextSubmenu('[data-tab-ctx-layout]');
  await ev(`document.querySelector('[role="menu"][data-state="open"] [data-workspace-reset]')?.click()`);
  await waitFor(() => ev(`document.querySelectorAll('[role="menu"][data-state="open"]').length === 0`), 5_000);
  await sleep(320);
  const afterReset = await ev(`(() => {
    const g0 = document.querySelector('[data-workspace-pane="g0"]')?.getBoundingClientRect();
    const g1 = document.querySelector('[data-workspace-pane="g1"]')?.getBoundingClientRect();
    const sb = document.querySelector('#app-sidebar')?.getBoundingClientRect();
    return {
      heightDiff: g0 && g1 ? Math.abs(g0.height - g1.height) : 999,
      sidebarWidth: sb ? Math.round(sb.width) : 0,
    };
  })()`);
  check("klik Reset proportions mengembalikan rasio split & lebar sidebar 245 px", afterReset.heightDiff <= 3 && afterReset.sidebarWidth === 245, JSON.stringify(afterReset));

  // 3c. Tab tersembunyi g2/g3 tetap utuh saat 2x2 -> 1 -> 2x2
  await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "2x2");
  await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 4`), 5_000);
  await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "1");
  await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 1`), 5_000);
  await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "2x2");
  await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 4`), 5_000);
  const preservedG2 = await ev(`!!document.querySelector('[data-workspace-pane="g2"] [data-tab-id="tab-browser-2"]')`);
  check("tab pada grup tersembunyi g2 utuh setelah 2x2 -> 1 -> 2x2", preservedG2);

  // 3d. Fill mode (⤢ -> screenshot -> ⤡ edge-to-edge)
  await ev(`document.querySelector('[data-pane-fill-toggle="g0"]')?.click()`);
  await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 1`), 5_000);
  await sleep(200);
  const fillBounds = await ev(`(() => {
    const p = document.querySelector('[data-workspace-pane="g0"]')?.getBoundingClientRect();
    const c = document.querySelector('[data-workspace-split-canvas]')?.getBoundingClientRect();
    const bar = document.querySelector('[data-workspace-pane="g0"] [data-workspace-tab-bar]');
    return p && c ? { fillsWidth: Math.abs(p.width - c.width) <= 2, clearance: Boolean(bar?.classList.contains('workspace-titlebar-clearance')) } : null;
  })()`);
  check("mode Fill (⤢) memperbesar pane aktif edge-to-edge dengan clearance", Boolean(fillBounds?.fillsWidth && fillBounds?.clearance), JSON.stringify(fillBounds));
  await shot("dark-1280x800-fill-mode");
  await ev(`document.querySelector('[data-pane-fill-toggle="g0"]')?.click()`);
  await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 4`), 5_000);

  // 3e. Swap pane (⋮⋮), pindah tab antar pane, & drag-to-split tepi (maks 4 pane)
  await choosePresetViaContextMenu('[data-tab-id="tab-c0"]', "2x1");
  await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 2`), 5_000);
  await ev(`(() => {
    const h = document.querySelector('[data-pane-swap-handle="g0"]');
    const target = document.querySelector('[data-workspace-pane="g1"]');
    const dt = new DataTransfer();
    h.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    target.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    target.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    h.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
  })()`);
  await sleep(150);
  const orderAfterSwap = await ev(`[...document.querySelectorAll('[data-workspace-pane]')].map((p) => p.getAttribute('data-workspace-pane'))`);
  check("drag-swap ⋮⋮ menukar posisi pane g0 <-> g1", orderAfterSwap.join(",") === "g1,g0", JSON.stringify(orderAfterSwap));

  // Pindah tab-extra-0 dari g0 ke strip tab g1
  await ev(`(() => {
    const src = document.querySelector('[data-tab-id="tab-extra-0"]');
    const strip = document.querySelector('[data-workspace-pane="g1"] [data-workspace-tab-strip]');
    const dt = new DataTransfer();
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    strip.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt }));
    strip.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt }));
    src.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
  })()`);
  await sleep(150);
  const movedToG1 = await ev(`!!document.querySelector('[data-workspace-pane="g1"] [data-tab-id="tab-extra-0"]')`);
  check("drag tab antar pane memindahkan tab-extra-0 ke g1", movedToG1);

  // Drag tab-extra-0 ke tepi kanan g1 -> split jadi 3 pane
  await ev(`(() => {
    const src = document.querySelector('[data-tab-id="tab-extra-0"]');
    const pane = document.querySelector('[data-workspace-pane="g1"]');
    const r = pane.getBoundingClientRect();
    const dt = new DataTransfer();
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    pane.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.right - 10, clientY: r.top + r.height / 2 }));
    pane.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: r.right - 10, clientY: r.top + r.height / 2 }));
    src.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
  })()`);
  await sleep(150);
  const panesAfterEdgeSplit = await ev(`document.querySelectorAll('[data-workspace-pane]').length`);
  check("drag-to-split tepi kanan membelah menjadi 3 pane", panesAfterEdgeSplit === 3, `panes=${panesAfterEdgeSplit}`);

  // 3f. SidebarRecents menu ⋯ -> Open parallel dari 1 pane ke 2 pane
  await openWorkspace({ theme: "dark", width: 1280, height: 800, model: singleModel });
  if (convIds.length >= 2) {
    const targetConv = convIds[1];
    await ev(`(() => {
      const triggers = [...document.querySelectorAll('[data-sidebar-recents] button[aria-label="Conversation menu"]')];
      const btn = triggers[1] || triggers[0];
      btn?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    })()`);
    const parallelBtn = await waitFor(
      () => ev(`[...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent?.trim() === 'Open parallel') ? true : null`),
      5_000,
    );
    if (parallelBtn) {
      await ev(`[...document.querySelectorAll('[role="menuitem"]')].find((el) => el.textContent?.trim() === 'Open parallel')?.click()`);
      await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 2`), 5_000);
      const twoPanesOpen = await ev(`document.querySelectorAll('[data-workspace-pane]').length === 2`);
      check(`menu ⋯ Open parallel membuka percakapan di pane ke-2 (${targetConv})`, twoPanesOpen);
    } else {
      check("menu ⋯ Open parallel ditemukan", false);
    }
  }

  // 3g. Poin 3 (2A): Bot avatar chip + error fallback ke Bot, & Chat tanpa provider -> Sparkles
  const avatarAndFallbackModel = {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: {
      g0: {
        id: "g0",
        tabs: [
          {
            id: "tab-bot-good",
            kind: "bot-chat",
            title: "Avatar Bot",
            botId: "avatar-bot",
            botAvatarUrl: "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
            isPinned: true,
            isPinnedHome: true,
            color: "purple",
            status: "idle",
          },
          {
            id: "tab-bot-broken",
            kind: "bot-chat",
            title: "Broken Avatar Bot",
            botId: "broken-bot",
            botAvatarUrl: "https://127.0.0.1:1/missing-avatar.png",
            isPinned: false,
            color: null,
            status: "idle",
          },
          {
            id: "tab-chat-fallback",
            kind: "chat",
            title: "Offline chat",
            isPinned: false,
            color: null,
            status: "idle",
          },
        ],
        activeTabId: "tab-chat-fallback",
        recentTabIds: ["tab-bot-good", "tab-bot-broken", "tab-chat-fallback"],
      },
    },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };
  await openWorkspace({ theme: "dark", width: 1280, height: 800, model: avatarAndFallbackModel });
  await ev(`(() => {
    const brokenImg = document.querySelector('[data-tab-id="tab-bot-broken"] img[data-tab-bot-avatar]');
    brokenImg?.dispatchEvent(new Event('error'));
  })()`);
  await sleep(150);
  const chipIconsCheck = await ev(`(() => {
    const goodImg = document.querySelector('[data-tab-id="tab-bot-good"] img[data-tab-bot-avatar]');
    const goodRect = goodImg?.getBoundingClientRect();
    const brokenHasBot = !!document.querySelector('[data-tab-id="tab-bot-broken"] svg.lucide-bot');
    const brokenStillImg = !!document.querySelector('[data-tab-id="tab-bot-broken"] img[data-tab-bot-avatar]');
    const chatLogoOrSparkles = !!document.querySelector('[data-tab-id="tab-chat-fallback"] [data-provider-logo], [data-tab-id="tab-chat-fallback"] svg.lucide-sparkles');
    return {
      goodSizeOk: Boolean(goodRect && Math.round(goodRect.width) === 16 && Math.round(goodRect.height) === 16),
      brokenFallbackOk: brokenHasBot && !brokenStillImg,
      chatIconOk: chatLogoOrSparkles,
    };
  })()`);
  check(
    "Poin 3 (2A): botAvatarUrl 16 px tampil, fallback onError ke Bot, tab chat berikon provider/Sparkles",
    chipIconsCheck.goodSizeOk && chipIconsCheck.brokenFallbackOk && chipIconsCheck.chatIconOk,
    JSON.stringify(chipIconsCheck),
  );

  // 3h. Side chat tanpa ulang judul percakapan ("Reads this conversation. Uses its work mode and folder.")
  await openWorkspace({ theme: "dark", width: 1280, height: 800, model: singleModel });
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", modifiers: 2, key: ";", code: "Semicolon", windowsVirtualKeyCode: 186 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers: 2, key: ";", code: "Semicolon", windowsVirtualKeyCode: 186 });
  const sideReads = await waitFor(
    () => ev(`document.querySelector('[data-side-chat-reads]')?.textContent?.trim() || null`),
    5_000,
  );
  if (sideReads) {
    check(
      "Poin 2: Side chat [data-side-chat-reads] tidak mengulang judul percakapan",
      sideReads === "Reads this conversation. Uses its work mode and folder.",
      sideReads,
    );
  }

  // 4. Rute non-tab (/inbox, /settings) tanpa tab bar aktif
  await ev(`location.hash = "#/inbox"`);
  await waitFor(() => ev(`!!document.querySelector('header.app-toolbar')`), 10_000);
  const inboxClean = await ev(`document.querySelectorAll('[data-workspace-tab-bar]').length === 0`);
  check("rute /inbox tidak menampilkan tab bar", inboxClean);

  await ev(`location.hash = "#/settings?section=models"`);
  await waitFor(() => ev(`!!document.querySelector('[data-settings-page]')`), 10_000);
  const settingsClean = await ev(`[...document.querySelectorAll('[data-workspace-tab-bar]')].filter((el) => !el.closest('[inert][aria-hidden="true"]')).length === 0`);
  check("rute /settings tidak menampilkan tab bar aktif", settingsClean);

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
