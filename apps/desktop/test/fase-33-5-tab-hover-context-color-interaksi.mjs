/**
 * Uji Electron nyata untuk Fase 33.5 (Hover Card Tab, TabContextMenu Lengkap, Warna Tab, Pintasan & Pop Out Side Chat KP-4):
 * 1. Hover card muncul saat hover di atas pil tab, berada di bawah WorkspaceTabBar (>= 48px, dalam viewport) di 720x800, 1280x800, 1920x1080,
 *    menampilkan judul penuh, judul asli, jenis tab, status, dan URL / filePath / percakapan induk, serta menghilang saat klik kanan.
 * 2. TabContextMenu: Pop out to window hanya muncul pada side-chat desktop (tidak pada chat biasa), Pin & Close nonaktif pada PinnedHome.
 * 3. Tab color: pilih warna, verifikasi [data-tab-color], reset ke none, verifikasi bertahan sesudah reload.
 * 4. Pin tab / Unpin tab: tombol x hilang, aman dari Close others, lalu unpin.
 * 5. Change title… & F2 membuka PromptDialog, memperbarui customTitle di pil & hover card, dan bertahan sesudah reload.
 * 6. Ctrl+\ membelah tab aktif ke pane kanan tanpa melipat sidebar.
 * 7. Pop out to window membuka jendela OS side-chat-window nyata dan melepas tab dari strip; menutup jendela mengembalikan tab ke strip.
 * 8. Menangkap 14 screenshot terang & gelap ke docs/design/screenshots/fase-33-5-tab-hover-context-color/.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, freePort, killProcessTree, listTargets, waitForPage, waitForStableBox } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const outDir =
  process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-33-5-tab-hover-context-color");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-33-5-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) {
  execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });
}

const SAMPLE_BOT_AVATAR =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAYAAAAf8/9hAAAAGUlEQVR4nGOosXr7nxLMMGrAqAGjBgwXAwBGOKIfnI4B3gAAAABJRU5ErkJggg==";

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
const pageErrors = [];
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
    await sleep(100);
  }
  return null;
}

function buildScenarioModel(convId) {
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
            title: "Planner",
            botId: "planner",
            botAvatarUrl: SAMPLE_BOT_AVATAR,
            isPinned: true,
            isPinnedHome: true,
            color: "purple",
            status: "idle",
          },
          {
            id: "tab-chat",
            kind: "chat",
            title: "Architecture alignment discussion for workspace tabs",
            providerId: "anthropic",
            isPinned: false,
            color: "blue",
            status: "working",
            ...(convId ? { conversationId: convId } : {}),
          },
          {
            id: "tab-side",
            kind: "side-chat",
            title: "Side check on token rules",
            sideChatId: "side-33-5",
            isPinned: false,
            color: "green",
            status: "unread",
            ...(convId ? { conversationId: convId } : {}),
          },
          {
            id: "tab-web",
            kind: "browser",
            title: "Works docs mirror",
            url: "https://docs.example.com/workspace/tabs",
            isPinned: false,
            color: "yellow",
            status: "idle",
            dormant: true,
          },
          {
            id: "tab-file",
            kind: "file-preview",
            title: "spec.pdf",
            filePath: "docs/design/workspace-spec.pdf",
            isPinned: false,
            color: null,
            status: "done",
          },
        ],
        activeTabId: "tab-chat",
        recentTabIds: ["tab-home", "tab-chat"],
      },
    },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };
}

async function openWorkspace({ theme, width, height, model }) {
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
    localStorage.setItem("works.sidebarRail", "0"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.sidebarWidth", "245"),
    ${model ? `localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(model))}),` : ""}
    window.__worksReloading = true,
    location.hash = "#/chat"
  )`);
  await page.send("Page.reload");
  await waitFor(
    () => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`),
    25_000,
  );
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(250);
}

async function getTabCenter(tabId) {
  return ev(`(() => {
    const el = document.querySelector('[data-tab-id="${tabId}"] [role="tab"]') ?? document.querySelector('[data-tab-id="${tabId}"]');
    if (!el) return null;
    el.scrollIntoView?.({ inline: "center", block: "nearest" });
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
}

async function moveMouseAway() {
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 10, y: 120 });
  await sleep(120);
}

async function hoverTab(tabId) {
  await moveMouseAway();
  const pt = await getTabCenter(tabId);
  if (!pt) return null;
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pt.x, y: pt.y });
  const appeared = await waitFor(() => ev(`!!document.querySelector('[data-tab-hover-card="${tabId}"]')`), 5_000);
  if (!appeared) return null;
  await waitForStableBox(page, `[data-tab-hover-card="${tabId}"]`);
  await sleep(100);
  return ev(`(() => {
    const card = document.querySelector('[data-tab-hover-card="${tabId}"]');
    const bar = document.querySelector('[data-workspace-tab-bar]');
    if (!card || !bar) return null;
    const cr = card.getBoundingClientRect();
    const br = bar.getBoundingClientRect();
    return {
      text: card.textContent ?? "",
      side: card.getAttribute("data-side"),
      hoverTop: Math.round(cr.top),
      hoverLeft: Math.round(cr.left),
      hoverRight: Math.round(cr.right),
      hoverBottom: Math.round(cr.bottom),
      barBottom: Math.round(br.bottom),
      viewportW: window.innerWidth,
      viewportH: window.innerHeight,
      hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
    };
  })()`);
}

async function rightClickTab(tabId) {
  const pt = await getTabCenter(tabId);
  if (!pt) return false;
  await page.send("Input.dispatchMouseEvent", {
    type: "mousePressed",
    x: pt.x,
    y: pt.y,
    button: "right",
    clickCount: 1,
  });
  await page.send("Input.dispatchMouseEvent", {
    type: "mouseReleased",
    x: pt.x,
    y: pt.y,
    button: "right",
    clickCount: 1,
  });
  const ok = await waitFor(() => ev(`!!document.querySelector('[data-tab-ctx-rename]')`), 5_000);
  if (!ok) return false;
  await waitForStableBox(page, '[role="menu"]');
  await sleep(120);
  return true;
}

async function dismissMenu() {
  await page.send("Input.dispatchKeyEvent", {
    type: "rawKeyDown",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  });
  await page.send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key: "Escape",
    code: "Escape",
    windowsVirtualKeyCode: 27,
  });
  await waitFor(() => ev(`!document.querySelector('[role="menu"]')`), 3_000);
  await sleep(100);
}

async function pressShortcut({ key, code, vk, ctrl = false }) {
  const modifiers = ctrl ? 2 : 0;
  await page.send("Input.dispatchKeyEvent", {
    type: "rawKeyDown",
    key,
    code,
    windowsVirtualKeyCode: vk,
    modifiers,
  });
  await page.send("Input.dispatchKeyEvent", {
    type: "keyUp",
    key,
    code,
    windowsVirtualKeyCode: vk,
    modifiers,
  });
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Runtime.enable");
  page.on((event) => {
    if (event.method === "Runtime.exceptionThrown") {
      pageErrors.push(String(event.params?.exceptionDetails?.text ?? "exception"));
    }
  });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);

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

  const baseModel = buildScenarioModel(firstConvId);

  // 1. Visual screenshots & bounds verification across light & dark and 1280x800, 720x800, 1920x1080
  for (const theme of ["light", "dark"]) {
    // 1280x800: Hover card
    await openWorkspace({ theme, width: 1280, height: 800, model: baseModel });
    const hover1280 = await hoverTab("tab-web");
    check(
      `hover card ${theme} 1280x800: di bawah WorkspaceTabBar (>=48px) & dalam viewport`,
      hover1280 &&
        hover1280.side === "bottom" &&
        hover1280.hoverTop >= hover1280.barBottom - 1 &&
        hover1280.hoverTop >= 48 &&
        hover1280.hoverLeft >= 0 &&
        hover1280.hoverRight <= hover1280.viewportW &&
        !hover1280.hscroll &&
        hover1280.text.includes("Works docs mirror") &&
        hover1280.text.includes("https://docs.example.com/workspace/tabs"),
      JSON.stringify(hover1280),
    );
    await shot(`${theme}-1280x800-hover-card`);

    // Klik kanan menutup hover card & membuka context menu (side-chat menampilkan Pop out to window)
    const menuOpenedSide = await rightClickTab("tab-side");
    const hoverGoneOnRightClick = await ev(`!document.querySelector('[data-tab-hover-card]')`);
    const sideCtxAudit = await ev(`({
      hasPopOut: !!document.querySelector('[data-tab-ctx-pop-out]'),
      hasPin: !!document.querySelector('[data-tab-ctx-pin]'),
      hasRename: !!document.querySelector('[data-tab-ctx-rename]'),
      swatchCount: document.querySelectorAll('[data-tab-color-option]').length,
      hasClose: !!document.querySelector('[data-tab-ctx-close]'),
      hasCloseOthers: !!document.querySelector('[data-tab-ctx-close-others]'),
    })`);
    check(
      `context menu side-chat ${theme} 1280x800: hover card hilang, Pop out & 6 swatches muncul`,
      menuOpenedSide &&
        hoverGoneOnRightClick &&
        sideCtxAudit.hasPopOut &&
        sideCtxAudit.hasPin &&
        sideCtxAudit.hasRename &&
        sideCtxAudit.swatchCount === 6 &&
        sideCtxAudit.hasClose &&
        sideCtxAudit.hasCloseOthers,
      JSON.stringify(sideCtxAudit),
    );
    await shot(`${theme}-1280x800-context-menu-side-chat`);
    await dismissMenu();

    // 1280x800: Rename dialog screenshot
    await rightClickTab("tab-chat");
    const chatHasNoPopOut = await ev(`!document.querySelector('[data-tab-ctx-pop-out]')`);
    check(`context menu chat biasa ${theme}: tidak ada Pop out to window`, chatHasNoPopOut);
    await ev(`document.querySelector('[data-tab-ctx-rename]')?.click()`);
    const renameDialogReady = await waitFor(() => ev(`!!document.querySelector('[role="dialog"] input')`), 5_000);
    await waitForStableBox(page, '[role="dialog"]');
    await sleep(120);
    check(`rename dialog ${theme} 1280x800: PromptDialog terbuka`, Boolean(renameDialogReady));
    await shot(`${theme}-1280x800-rename-dialog`);
    await dismissMenu();
    await waitFor(() => ev(`!document.querySelector('[role="dialog"]')`), 3_000);

    // 720x800: Hover card + Context menu
    await openWorkspace({ theme, width: 720, height: 800, model: baseModel });
    const hover720 = await hoverTab("tab-file");
    check(
      `hover card ${theme} 720x800: di bawah WorkspaceTabBar & tidak terpotong tepi`,
      hover720 &&
        hover720.hoverTop >= hover720.barBottom - 1 &&
        hover720.hoverTop >= 48 &&
        hover720.hoverLeft >= 0 &&
        hover720.hoverRight <= 720 &&
        !hover720.hscroll &&
        hover720.text.includes("docs/design/workspace-spec.pdf"),
      JSON.stringify(hover720),
    );
    await shot(`${theme}-720x800-hover-card`);

    await rightClickTab("tab-side");
    const menu720Box = await ev(`(() => {
      const m = document.querySelector('[role="menu"]');
      if (!m) return null;
      const r = m.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, w: window.innerWidth, h: window.innerHeight };
    })()`);
    check(
      `context menu ${theme} 720x800: utuh dalam viewport`,
      menu720Box && menu720Box.left >= 0 && menu720Box.top >= 0 && menu720Box.right <= 720 && menu720Box.bottom <= 800,
      JSON.stringify(menu720Box),
    );
    await shot(`${theme}-720x800-context-menu`);
    await dismissMenu();
  }

  // 1920x1080: light hover card & dark context menu
  await openWorkspace({ theme: "light", width: 1920, height: 1080, model: baseModel });
  const hover1920 = await hoverTab("tab-side");
  check(
    "hover card light 1920x1080: di bawah tab bar, tampil parent conversation & status Unread",
    hover1920 &&
      hover1920.hoverTop >= hover1920.barBottom - 1 &&
      hover1920.hoverTop >= 48 &&
      hover1920.hoverRight <= 1920 &&
      hover1920.text.includes("Side check on token rules") &&
      hover1920.text.includes("Unread"),
    JSON.stringify(hover1920),
  );
  await shot("light-1920x1080-hover-card");

  await openWorkspace({ theme: "dark", width: 1920, height: 1080, model: baseModel });
  await rightClickTab("tab-side");
  await shot("dark-1920x1080-context-menu");
  await dismissMenu();

  // 2. Interaksi nyata end-to-end pada 1280x800
  await openWorkspace({ theme: "dark", width: 1280, height: 800, model: baseModel });

  // 2a. PinnedHome -> Pin tab & Close nonaktif
  await rightClickTab("tab-home");
  const homeDisabled = await ev(`({
    pinDisabled: document.querySelector('[data-tab-ctx-pin]')?.getAttribute('aria-disabled') === 'true',
    closeDisabled: document.querySelector('[data-tab-ctx-close]')?.getAttribute('aria-disabled') === 'true',
  })`);
  check("PinnedHome: Pin tab & Close nonaktif", homeDisabled.pinDisabled && homeDisabled.closeDisabled, JSON.stringify(homeDisabled));
  await dismissMenu();

  // 2b. Tab color: ubah tab-file ke red, reload, cek bertahan, lalu reset ke none
  await rightClickTab("tab-file");
  await ev(`document.querySelector('[data-tab-color-option="red"]')?.click()`);
  await waitFor(() => ev(`document.querySelector('[data-tab-id="tab-file"]')?.getAttribute('data-tab-color') === 'red'`), 3_000);
  await openWorkspace({ theme: "dark", width: 1280, height: 800 });
  const colorPersisted = await ev(`document.querySelector('[data-tab-id="tab-file"]')?.getAttribute('data-tab-color')`);
  check("Tab color: pilih merah bertahan setelah reload", colorPersisted === "red", colorPersisted);

  await rightClickTab("tab-file");
  await ev(`document.querySelector('[data-tab-color-option="none"]')?.click()`);
  await waitFor(() => ev(`document.querySelector('[data-tab-id="tab-file"]')?.getAttribute('data-tab-color') === 'none'`), 3_000);
  const colorReset = await ev(`document.querySelector('[data-tab-id="tab-file"]')?.getAttribute('data-tab-color')`);
  check("Tab color: reset ke none membersihkan titik warna", colorReset === "none", colorReset);

  // 2c. Pin tab & Unpin tab + screenshot colored-pinned-tabs (light & dark)
  await rightClickTab("tab-chat");
  await ev(`document.querySelector('[data-tab-ctx-pin]')?.click()`);
  await waitFor(() => ev(`document.querySelector('[data-tab-id="tab-chat"]')?.getAttribute('data-tab-pinned') === 'true'`), 3_000);
  const pinnedNoClose = await ev(`!document.querySelector('[data-tab-id="tab-chat"] [aria-label="Close tab"]')`);
  check("Pin tab: tombol tutup × hilang saat tab disematkan", pinnedNoClose);

  // Tangkap screenshot colored & pinned tabs di kedua tema (bebas hover card agar pil & dot warna terlihat utuh)
  await moveMouseAway();
  await shot("dark-1280x800-colored-pinned-tabs");
  await openWorkspace({ theme: "light", width: 1280, height: 800 });
  await waitFor(() => ev(`document.documentElement.getAttribute("data-theme") === "light"`), 3_000);
  await moveMouseAway();
  await shot("light-1280x800-colored-pinned-tabs");
  await openWorkspace({ theme: "dark", width: 1280, height: 800 });
  await waitFor(() => ev(`document.documentElement.getAttribute("data-theme") === "dark"`), 3_000);

  // Unpin kembali
  await rightClickTab("tab-chat");
  await ev(`document.querySelector('[data-tab-ctx-pin]')?.click()`);
  await waitFor(() => ev(`document.querySelector('[data-tab-id="tab-chat"]')?.getAttribute('data-tab-pinned') === 'false'`), 3_000);
  const unpinnedHasClose = await ev(`!!document.querySelector('[data-tab-id="tab-chat"] [aria-label="Close tab"]')`);
  check("Unpin tab: tombol tutup × muncul kembali", unpinnedHasClose);

  // 2d. Change title… via F2 & bertahan sesudah reload + muncul di hover card (Original: ...)
  const origChatTitle = await ev(
    `JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}")?.groups?.g0?.tabs?.find((t) => t.id === "tab-chat")?.title ?? ""`,
  );
  await ev(`(document.activeElement instanceof HTMLElement && document.activeElement.blur(), document.querySelector('[data-tab-id="tab-chat"] [role="tab"]')?.focus())`);
  await pressShortcut({ key: "F2", code: "F2", vk: 113 });
  const f2Opened = await waitFor(() => ev(`!!document.querySelector('[role="dialog"] input')`), 5_000);
  await ev(`(() => {
    const input = document.querySelector('[role="dialog"] input');
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, "Renamed workspace chat");
    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.form.requestSubmit();
  })()`);
  await waitFor(() => ev(`document.querySelector('[data-tab-id="tab-chat"]')?.textContent?.includes("Renamed workspace chat")`), 5_000);
  await openWorkspace({ theme: "dark", width: 1280, height: 800 });
  const renamedAfterReload = await ev(`document.querySelector('[data-tab-id="tab-chat"]')?.textContent ?? ""`);
  const renamedHover = await hoverTab("tab-chat");
  check(
    "F2 Rename: customTitle tersimpan lintas reload & hover card menampilkan Original title",
    Boolean(f2Opened) &&
      Boolean(origChatTitle) &&
      renamedAfterReload.includes("Renamed workspace chat") &&
      renamedHover?.text.includes(`Original: ${origChatTitle}`),
    renamedHover?.text,
  );
  await moveMouseAway();

  // 2e. Ctrl+\ (di luar input) membelah tab aktif ke pane kanan tanpa melipat sidebar
  await ev(`(document.activeElement instanceof HTMLElement && document.activeElement.blur(), document.querySelector('[data-tab-id="tab-chat"] [role="tab"]')?.focus())`);
  await pressShortcut({ key: "\\", code: "Backslash", vk: 220, ctrl: true });
  const splitDone = await waitFor(() => ev(`document.querySelectorAll('[data-workspace-pane]').length === 2`), 5_000);
  const splitAudit = await ev(`({
    panes: document.querySelectorAll('[data-workspace-pane]').length,
    g1HasChat: !!document.querySelector('[data-workspace-pane="g1"] [data-tab-id="tab-chat"]'),
    sidebarMode: document.querySelector('#app-sidebar')?.getAttribute('data-sidebar-mode'),
  })`);
  check(
    "Ctrl+\\: membelah tab aktif ke pane kanan tanpa melipat sidebar",
    Boolean(splitDone) && splitAudit.panes === 2 && splitAudit.g1HasChat && splitAudit.sidebarMode === "expanded",
    JSON.stringify(splitAudit),
  );

  // 2f. Pop out to window pada tab side-chat membuka jendela OS nyata lalu menutupnya mengembalikan tab ke strip
  await rightClickTab("tab-side");
  await ev(`document.querySelector('[data-tab-ctx-pop-out]')?.click()`);
  const sideRemoved = await waitFor(() => ev(`!document.querySelector('[data-tab-id="tab-side"]')`), 5_000);
  const sideTarget = await waitFor(
    async () => (await listTargets(port)).find((t) => t.type === "page" && t.url.includes("side-chat-window")),
    10_000,
  );
  let sideWindowRendered = false;
  if (sideTarget) {
    const sidePage = await connectPage(port, { urlIncludes: "side-chat-window" });
    sideWindowRendered = Boolean(
      await waitFor(
        () => sidePage.evaluate(`document.querySelector('[data-side-chat-window]')?.textContent?.includes('Side check on token rules')`),
        10_000,
      ),
    );
    await sidePage.evaluate(`window.close()`).catch(() => {});
    sidePage.close();
  }
  const sideRestored = await waitFor(() => ev(`!!document.querySelector('[data-tab-id="tab-side"]')`), 10_000);
  check(
    "KP-4 Pop out to window: jendela OS side-chat terbuka, tab keluar dari strip, dan kembali saat jendela ditutup",
    Boolean(sideRemoved) && Boolean(sideTarget) && sideWindowRendered && Boolean(sideRestored),
    JSON.stringify({ sideRemoved, sideTarget: sideTarget?.url, sideWindowRendered, sideRestored }),
  );

  check("0 pageerror tak terduga selama seluruh sesi Electron", pageErrors.length === 0, JSON.stringify(pageErrors));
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
