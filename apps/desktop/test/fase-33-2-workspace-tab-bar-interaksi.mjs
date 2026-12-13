/**
 * Uji Electron nyata untuk Fase 33.2 (`WorkspaceTabBar` dasar):
 * 1. Geometri: tinggi WorkspaceTabBar = 36 px, pil tab = 26 px, 0 horizontal scroll halaman utama.
 * 2. Tema `light` & `dark` pada `1280x800`, `1920x1080`, dan `720x800` (multi-tab + PinnedHomeTabSlot + overflow strip).
 * 3. Interaksi nyata: tombol `+`, klik tab, middle-click menutup tab non-pinned (PinnedHome terlindungi),
 *    drag-and-drop reorder, Ctrl+Tab ganti tab MRU, dan rute Inbox / Settings tanpa tab bar aktif.
 * 4. Menangkap screenshot ke `docs/design/screenshots/fase-33-2-workspace-tab-bar/`.
 *
 * Isolasi wajib: WORKS_DATA_DIR sementara, NO_PROXY=127.0.0.1,localhost, port bebas,
 * dan hanya mematikan PID Electron yang diluncurkan skrip ini.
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-33-2-workspace-tab-bar");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-33-2-"));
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

function buildSampleModel(convId, extraTabs = 0) {
  const tabs = [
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
      id: "tab-chat-1",
      kind: "chat",
      title: "Workspace TabBar Plan",
      isPinned: false,
      color: "blue",
      status: "working",
      ...(convId ? { conversationId: convId } : {}),
    },
    {
      id: "tab-term-1",
      kind: "terminal",
      title: "PowerShell",
      shellId: "pwsh",
      isPinned: false,
      color: null,
      status: "done",
      dormant: true,
    },
    {
      id: "tab-web-1",
      kind: "browser",
      title: "Works Docs",
      url: "https://example.com/docs",
      isPinned: false,
      color: "green",
      status: "unread",
      dormant: true,
    },
    {
      id: "tab-file-1",
      kind: "file-preview",
      title: "works-design.md",
      filePath: "docs/design/works-design.md",
      isPinned: false,
      color: "yellow",
      status: "waiting",
    },
  ];
  for (let i = 1; i <= extraTabs; i += 1) {
    tabs.push({
      id: `tab-extra-${i}`,
      kind: "chat",
      title: `Extra research thread ${i}`,
      isPinned: false,
      color: null,
      status: "idle",
    });
  }
  return {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: {
      g0: {
        id: "g0",
        tabs,
        activeTabId: "tab-chat-1",
        recentTabIds: tabs.map((t) => t.id),
      },
    },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };
}

async function openWorkspace({ theme, width, height, model, hash = "#/chat" }) {
  await page.send("Emulation.setDeviceMetricsOverride", {
    width,
    height,
    deviceScaleFactor: 1,
    mobile: false,
  });
  const expectedTabId = model?.groups?.g0?.tabs?.[0]?.id;
  await ev(`(
    localStorage.setItem("works.theme", ${JSON.stringify(theme)}),
    window.works.desktop.setTheme(${JSON.stringify(theme)}),
    localStorage.setItem("works.uiSize", "default"),
    ${model ? `localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(model))}),` : ""}
    window.__worksReloading = true,
    location.hash = ${JSON.stringify(hash)}
  )`);
  await page.send("Page.reload");
  if (hash.startsWith("#/chat")) {
    if (expectedTabId) {
      const selector = `[data-tab-id="${expectedTabId}"]`;
      const found = await waitFor(
        () => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector(${JSON.stringify(selector)})`),
        6_000,
      );
      if (!found) {
        await ev(`(localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(model))}), window.__worksReloading = true)`);
        await page.send("Page.reload");
        await waitFor(
          () => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector(${JSON.stringify(selector)})`),
          25_000,
        );
      }
    } else {
      await waitFor(
        () => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector("[data-workspace-tab-bar]")`),
        25_000,
      );
    }
    await waitForStableBox(page, "[data-workspace-tab-bar]");
  } else if (hash.startsWith("#/inbox")) {
    await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector("header.app-toolbar")`), 25_000);
  } else {
    await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector("main")`), 25_000);
  }
  await sleep(250);
}

async function middleClickElement(selector) {
  const box = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
  })()`);
  if (!box) throw new Error(`Elemen tidak ditemukan untuk middle-click: ${selector}`);
  await page.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: box.x,
    y: box.y,
    button: "middle",
    buttons: 4,
    clickCount: 1,
  });
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: box.x,
    y: box.y,
    button: "middle",
    buttons: 0,
    clickCount: 1,
  });
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await waitFor(() => ev(`!!document.querySelector('[data-workspace-tab-bar]')`), 25_000);

  const firstConvId = await ev(`(async () => {
    try {
      const r = await fetch(window.works.apiBase + "/api/conversations?limit=5", {
        headers: { Authorization: "Bearer " + window.works.token },
      });
      const b = await r.json();
      return (b.conversations ?? b.items ?? b)[0]?.id ?? null;
    } catch {
      return null;
    }
  })()`);

  const baseModel = buildSampleModel(firstConvId, 0);
  const overflowModel = buildSampleModel(firstConvId, 9);

  // 1. Screenshot + verifikasi geometri di tema light & dark pada 1280x800, 1920x1080, 720x800
  for (const theme of ["light", "dark"]) {
    for (const [width, height] of [
      [1280, 800],
      [1920, 1080],
      [720, 800],
    ]) {
      await openWorkspace({ theme, width, height, model: baseModel });
      const metrics = await ev(`(() => {
        const bar = document.querySelector('[data-workspace-tab-bar]');
        const strip = document.querySelector('[data-workspace-tab-strip]');
        const homeSlot = document.querySelector('[data-pinned-home-slot]');
        const homeClose = homeSlot?.querySelector('[aria-label="Close tab"]');
        const pills = [...document.querySelectorAll('[data-tab-id]')];
        const barRect = bar?.getBoundingClientRect();
        const pillHeights = pills.map((p) => Math.round(p.getBoundingClientRect().height));
        const bg = getComputedStyle(document.body).backgroundColor;
        const padRight = bar ? parseFloat(getComputedStyle(bar).paddingRight) || 0 : 0;
        const overlayRight = window.innerWidth - padRight;
        const chatActionsBtn = bar?.querySelector('[aria-label="Chat actions"]');
        const railToggleBtn = bar?.querySelector('[data-rail-toggle]');
        const chatActionsRect = chatActionsBtn?.getBoundingClientRect();
        const railToggleRect = railToggleBtn?.getBoundingClientRect();
        const lastRight = Math.max(chatActionsRect?.right ?? 0, railToggleRect?.right ?? 0);
        return {
          dataTheme: document.documentElement.getAttribute("data-theme"),
          bg,
          barHeight: barRect ? Math.round(barRect.height) : null,
          pillHeights,
          tabIds: pills.map((p) => p.getAttribute("data-tab-id")),
          storedCount: (() => {
            try {
              const s = JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}");
              return s?.groups?.g0?.tabs?.length ?? null;
            } catch {
              return "err";
            }
          })(),
          hasHomeSlot: Boolean(homeSlot),
          homeHasNoClose: homeClose === null,
          hasStrip: Boolean(strip),
          hasAppToolbar: Boolean(document.querySelector("header.app-toolbar")),
          hasChatActions: Boolean(chatActionsRect && chatActionsRect.width > 0),
          hasRailToggle: Boolean(railToggleRect && railToggleRect.width > 0),
          actionsWithinOverlay: lastRight > 0 && lastRight <= overlayRight + 1,
          lastRight,
          overlayRight,
          hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        };
      })()`);

      check(
        `${theme} ${width}x${height}: data-theme & bg berubah`,
        metrics.dataTheme === theme && (theme === "dark" ? metrics.bg === "rgb(10, 10, 10)" : metrics.bg === "rgb(255, 255, 255)"),
        `theme=${metrics.dataTheme}, bg=${metrics.bg}`,
      );
      check(
        `${theme} ${width}x${height}: tinggi bar 48 px & pil 32 px`,
        metrics.barHeight === 48 && metrics.pillHeights.length === 5 && metrics.pillHeights.every((h) => h === 32),
        `bar=${metrics.barHeight}, pills=${JSON.stringify(metrics.pillHeights)}, tabIds=${JSON.stringify(metrics.tabIds)}, stored=${metrics.storedCount}`,
      );
      check(
        `${theme} ${width}x${height}: tanpa header.app-toolbar di /chat & aksi kanan dalam batas titleBarOverlay`,
        !metrics.hasAppToolbar && (!firstConvId || (metrics.hasChatActions && metrics.hasRailToggle && metrics.actionsWithinOverlay)),
        `appToolbar=${metrics.hasAppToolbar}, chatActions=${metrics.hasChatActions}, railToggle=${metrics.hasRailToggle}, lastRight=${metrics.lastRight}, overlayRight=${metrics.overlayRight}`,
      );
      check(
        `${theme} ${width}x${height}: PinnedHomeTabSlot tanpa tombol tutup`,
        metrics.hasHomeSlot && metrics.homeHasNoClose,
      );
      check(
        `${theme} ${width}x${height}: 0 horizontal scroll halaman utama`,
        !metrics.hscroll,
      );

      await shot(`${theme}-${width}x${height}-tabs`);
    }

    // 2. Overflow strip gulir horizontal di 1280x800
    await openWorkspace({ theme, width: 1280, height: 800, model: overflowModel });
    const overflowMetrics = await ev(`(() => {
      const strip = document.querySelector('[data-workspace-tab-strip]');
      const addBtn = document.querySelector('[aria-label="New tab"]');
      const addRect = addBtn?.getBoundingClientRect();
      return {
        stripScrolls: strip ? strip.scrollWidth > strip.clientWidth : false,
        pageScrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        addBtnVisible: Boolean(addRect && addRect.width > 0 && addRect.right <= window.innerWidth),
      };
    })()`);
    check(
      `${theme} overflow: strip gulir horizontal tanpa bocor ke halaman & tombol + tetap terlihat`,
      overflowMetrics.stripScrolls && !overflowMetrics.pageScrolls && overflowMetrics.addBtnVisible,
      JSON.stringify(overflowMetrics),
    );
    await shot(`${theme}-1280x800-overflow`);
  }

  // 3. Interaksi nyata di Electron (1280x800 dark)
  await openWorkspace({ theme: "dark", width: 1280, height: 800, model: baseModel });

  // 3a. New Chat kosong: klik + buka menu, pilih New general chat -> tanpa header.app-toolbar, tanpa Chat actions & rail toggle
  await ev(`document.querySelector('[aria-label="New tab"]').click()`);
  await waitFor(() => ev(`!!document.querySelector('[data-new-tab-menu] [data-new-tab-item="chat"]')`), 5_000);
  await ev(`document.querySelector('[data-new-tab-menu] [data-new-tab-item="chat"]').click()`);
  await sleep(150);
  const countAfterAdd = await ev(`document.querySelectorAll('[data-tab-id]').length`);
  check("tombol + membuka menu lalu membuka tab baru", countAfterAdd === 6, `count=${countAfterAdd}`);
  const landingState = await ev(`(() => ({
    appToolbar: document.querySelector("header.app-toolbar"),
    chatActions: document.querySelector('[data-workspace-tab-bar] [aria-label="Chat actions"]'),
    railToggle: document.querySelector('[data-workspace-tab-bar] [data-rail-toggle]'),
  }))()`);
  check(
    "New Chat kosong: tanpa header.app-toolbar, Chat actions, atau rail toggle",
    landingState.appToolbar === null && landingState.chatActions === null && landingState.railToggle === null,
  );

  // 3a-2. Kembali ke tab percakapan nyata: klik Chat actions tampilkan 3 aksi OS; toggle rail buka/tutup SessionRail
  if (firstConvId) {
    await ev(`document.querySelector('[data-tab-id="tab-chat-1"] [role="tab"]').click()`);
    await sleep(200);
    await ev(`(() => {
      const btn = document.querySelector('[data-workspace-tab-bar] [aria-label="Chat actions"]');
      btn?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
    })()`);
    await sleep(150);
    const menuItems = await ev(`[...document.querySelectorAll('[role="menuitem"]')].map((el) => el.textContent?.trim() ?? "")`);
    const hasOsItems =
      menuItems.includes("Show browser") &&
      (menuItems.includes("Open work folder") || menuItems.includes("Open home folder")) &&
      (menuItems.includes("Open terminal") || menuItems.includes("Open terminal in home"));
    check("menu Chat actions memuat Show browser, Open work/home folder, dan Open terminal", hasOsItems, JSON.stringify(menuItems));
    await shot("dark-1280x800-chat-menu");
    await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27 });
    await sleep(120);

    const railBefore = await ev(`document.querySelector('[data-workspace-tab-bar] [data-rail-toggle]')?.getAttribute('aria-pressed') === 'true'`);
    await ev(`document.querySelector('[data-workspace-tab-bar] [data-rail-toggle]')?.click()`);
    const railAfterToggle = await waitFor(
      () => ev(`Boolean(document.querySelector('[data-session-rail]')) !== ${railBefore} ? Boolean(document.querySelector('[data-session-rail]')) : null`),
      5_000,
    );
    await ev(`document.querySelector('[data-workspace-tab-bar] [data-rail-toggle]')?.click()`);
    const railRestored = await waitFor(
      () => ev(`Boolean(document.querySelector('[data-session-rail]')) === ${railBefore}`),
      5_000,
    );
    check(
      "klik [data-rail-toggle] membuka/menutup [data-session-rail]",
      railAfterToggle !== null && Boolean(railRestored),
      `${railBefore} -> ${railAfterToggle} -> restored=${Boolean(railRestored)}`,
    );
  }

  // 3b. Klik tab dormant terminal -> surface dormant tanpa auto-run
  await ev(`document.querySelector('[data-tab-id="tab-term-1"] [role="tab"]').click()`);
  await sleep(150);
  const dormantShown = await ev(`!!document.querySelector('[data-workspace-dormant="terminal"]')`);
  check("klik tab dormant terminal menampilkan permukaan aman", dormantShown);

  // 3c. Klik tengah (auxclick button 1) menutup tab non-pinned, PinnedHome kebal
  await middleClickElement('[data-tab-id="tab-term-1"]');
  await sleep(150);
  const afterMiddleNonPinned = await ev(`!document.querySelector('[data-tab-id="tab-term-1"]') && document.querySelectorAll('[data-tab-id]').length === 5`);
  check("middle-click menutup tab non-pinned", afterMiddleNonPinned);

  await middleClickElement('[data-tab-id="tab-home"]');
  await sleep(150);
  const homeStillThere = await ev(`!!document.querySelector('[data-tab-id="tab-home"]')`);
  check("middle-click tidak menutup PinnedHomeTabSlot", homeStillThere);

  // 3d. Drag-and-drop reorder dalam strip (tab-web-1 pindah sebelum tab-chat-1)
  await ev(`(() => {
    const src = document.querySelector('[data-tab-id="tab-web-1"]');
    const dst = document.querySelector('[data-tab-id="tab-chat-1"]');
    if (!src || !dst) return false;
    const dt = new DataTransfer();
    src.dispatchEvent(new DragEvent('dragstart', { bubbles: true, cancelable: true, dataTransfer: dt }));
    dst.dispatchEvent(new DragEvent('dragover', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: dst.getBoundingClientRect().left + 2 }));
    dst.dispatchEvent(new DragEvent('drop', { bubbles: true, cancelable: true, dataTransfer: dt, clientX: dst.getBoundingClientRect().left + 2 }));
    src.dispatchEvent(new DragEvent('dragend', { bubbles: true, cancelable: true, dataTransfer: dt }));
    return true;
  })()`);
  await sleep(150);
  const orderAfterDrag = await ev(`[...document.querySelectorAll('[data-tab-id]')].map((el) => el.getAttribute('data-tab-id'))`);
  check(
    "drag reorder memindahkan tab dan menjaga tab-home di slot pertama",
    Array.isArray(orderAfterDrag) &&
      orderAfterDrag[0] === "tab-home" &&
      orderAfterDrag.indexOf("tab-web-1") < orderAfterDrag.indexOf("tab-chat-1"),
    JSON.stringify(orderAfterDrag),
  );

  // 3e. Ctrl+Tab berganti tab aktif
  const activeBeforeCtrlTab = await ev(`document.querySelector('[data-tab-active="true"]')?.getAttribute('data-tab-id')`);
  await page.send("Input.dispatchKeyEvent", {
    type: "rawKeyDown",
    modifiers: 2,
    key: "Tab",
    code: "Tab",
    windowsVirtualKeyCode: 9,
  });
  await page.send("Input.dispatchKeyEvent", {
    type: "keyUp",
    modifiers: 2,
    key: "Tab",
    code: "Tab",
    windowsVirtualKeyCode: 9,
  });
  await page.send("Input.dispatchKeyEvent", {
    type: "keyUp",
    modifiers: 0,
    key: "Control",
    code: "ControlLeft",
    windowsVirtualKeyCode: 17,
  });
  await sleep(150);
  const activeAfterCtrlTab = await ev(`document.querySelector('[data-tab-active="true"]')?.getAttribute('data-tab-id')`);
  check(
    "Ctrl+Tab berganti tab aktif",
    Boolean(activeBeforeCtrlTab && activeAfterCtrlTab && activeAfterCtrlTab !== activeBeforeCtrlTab),
    `${activeBeforeCtrlTab} -> ${activeAfterCtrlTab}`,
  );

  // 3f. Rute non-tab (/inbox dan /settings) tanpa tab bar aktif
  await openWorkspace({ theme: "dark", width: 1280, height: 800, hash: "#/inbox" });
  const inboxState = await ev(`(() => ({
    bars: document.querySelectorAll('[data-workspace-tab-bar]').length,
    appToolbar: Boolean(document.querySelector('header.app-toolbar')),
  }))()`);
  check("rute Inbox masih menampilkan header.app-toolbar dan tanpa WorkspaceTabBar", inboxState.bars === 0 && inboxState.appToolbar, JSON.stringify(inboxState));
  await shot("dark-1280x800-inbox-no-tabbar");

  await openWorkspace({ theme: "dark", width: 1280, height: 800, hash: "#/settings?section=models" });
  const settingsActiveBars = await ev(`[...document.querySelectorAll('[data-workspace-tab-bar]')].filter((el) => !el.closest('[inert][aria-hidden="true"]')).length`);
  check("rute Settings tanpa WorkspaceTabBar aktif", settingsActiveBars === 0, `activeBars=${settingsActiveBars}`);
} catch (error) {
  check("skrip uji berjalan sampai selesai", false, String(error?.stack ?? error));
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
console.log(`\n${results.length - failed.length}/${results.length} lulus`);
process.exit(failed.length ? 1 : 0);
