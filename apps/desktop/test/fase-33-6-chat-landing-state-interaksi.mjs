/**
 * Uji Electron nyata untuk Fase 33.6 (`ChatLandingState` di Tab Workspace):
 * 1. Tab `New chat` kosong merender `[data-chat-landing]` & `[data-workspace-landing-frame]` terpusat
 *    ("Hi there! What can I help with?", `[data-chat-composer]`, 4 tombol `[data-landing-chips]`),
 *    0 overflow horizontal pada `720x800`, `1280x800`, `1920x1080`, tanpa `AppToolbar`, `⋯`, maupun `SessionRail`.
 * 2. Klik chip "Research a topic" mengisi composer tanpa mengirim otomatis & fokus di `[data-composer-input]`.
 * 3. Transisi landing -> percakapan aktif (muat percakapan seed & buka tab `New chat` kosong via `+`):
 *    saat ada pesan, landing hilang, `⋯` & `SessionRail` tampil di `WorkspaceTabBar`, judul chip tersinkron;
 *    saat kembali ke tab `New chat` kosong, landing tampil kembali dan `⋯` / `SessionRail` tersembunyi.
 * 4. Split pane `2x1` (tab `New chat` kosong aktif di `g0` + tab `New chat` kosong tidak aktif di `g1`):
 *    0 overflow horizontal, `g1` menampilkan `[data-inactive-chat-landing]`, dan tombol Send di `g0` utuh di dalam `.composer-shell`.
 * 5. Menangkap 12 screenshot terang & gelap ke `docs/design/screenshots/fase-33-6-chat-landing-state/`.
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
const outDir =
  process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-33-6-chat-landing-state");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-33-6-"));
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

function buildEmptyLandingModel() {
  return {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: {
      g0: {
        id: "g0",
        tabs: [
          {
            id: "tab-land",
            kind: "chat",
            title: "New chat",
            isPinned: false,
            color: null,
            status: "idle",
          },
        ],
        activeTabId: "tab-land",
        recentTabIds: ["tab-land"],
      },
    },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };
}

function buildSplitLandingModel() {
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
            id: "tab-g0",
            kind: "chat",
            title: "New chat",
            isPinned: false,
            color: null,
            status: "idle",
          },
        ],
        activeTabId: "tab-g0",
        recentTabIds: ["tab-g0"],
      },
      g1: {
        id: "g1",
        tabs: [
          {
            id: "tab-g1",
            kind: "chat",
            title: "New chat",
            isPinned: false,
            color: null,
            status: "idle",
          },
        ],
        activeTabId: "tab-g1",
        recentTabIds: ["tab-g1"],
      },
    },
    activeGroupId: "g0",
    preset: "2x1",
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
    localStorage.setItem("works.sidebarRail", "0"),
    localStorage.setItem("works.sidebarCollapsed", "0"),
    localStorage.setItem("works.sidebarWidth", "245"),
    ${model ? `localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(model))}),` : ""}
    window.__worksReloading = true,
    location.hash = ${JSON.stringify(hash)}
  )`);
  await page.send("Page.reload");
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
      () => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector('[data-workspace-tab-bar]')`),
      25_000,
    );
  }
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(250);
}

async function clickSelector(selector) {
  const pt = await ev(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)});
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
  })()`);
  if (!pt) throw new Error(`Elemen tidak ditemukan: ${selector}`);
  await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: pt.x, y: pt.y });
  await page.send("Input.dispatchMouseEvent", { type: "mousePressed", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
  await page.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: pt.x, y: pt.y, button: "left", clickCount: 1 });
}

try {
  page = await waitForPage(port, { timeout: 90_000 });
  page.on((evt) => {
    if (evt.method === "Runtime.exceptionThrown") {
      pageErrors.push(evt.params?.exceptionDetails?.text || "Runtime exception");
    }
  });
  await page.send("Runtime.enable").catch(() => {});
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  await waitFor(() => ev(`!!document.querySelector('[data-workspace-tab-bar]')`), 25_000);

  // Cari percakapan seed yang memiliki pesan untuk uji transisi landing <-> chat aktif
  const seedConv = await ev(`(async () => {
    try {
      const r = await fetch(window.works.apiBase + "/api/conversations?limit=10", {
        headers: { Authorization: "Bearer " + window.works.token },
      });
      const b = await r.json();
      const rows = b.conversations ?? b.items ?? b ?? [];
      for (const row of rows) {
        const mr = await fetch(window.works.apiBase + "/api/conversations/" + row.id + "/messages", {
          headers: { Authorization: "Bearer " + window.works.token },
        });
        const mb = await mr.json();
        const msgs = mb.messages ?? mb ?? [];
        if (msgs.length > 0) return { id: row.id, title: row.title || "Seed chat" };
      }
      return null;
    } catch {
      return null;
    }
  })()`);

  const emptyModel = buildEmptyLandingModel();
  const splitModel = buildSplitLandingModel();

  // 1. Cek landing kosong pada light & dark across 720x800, 1280x800, 1920x1080 + tangkap 6 screenshot landing
  for (const theme of ["light", "dark"]) {
    for (const [width, height] of [
      [1280, 800],
      [720, 800],
      [1920, 1080],
    ]) {
      await openWorkspace({ theme, width, height, model: emptyModel });
      await waitFor(() => ev(`!!document.querySelector('[data-chat-landing]')`), 15_000);
      await waitForStableBox(page, "[data-chat-landing]");
      await sleep(150);

      const metrics = await ev(`(() => {
        const landing = document.querySelector('[data-chat-landing]');
        const frame = document.querySelector('[data-workspace-landing-frame]');
        const greeting = document.querySelector('[data-landing-greeting]');
        const composer = document.querySelector('[data-chat-composer]');
        const chips = [...document.querySelectorAll('[data-landing-chips] button')];
        const bar = document.querySelector('[data-workspace-tab-bar]');
        const lr = landing?.getBoundingClientRect();
        const area = document.querySelector('[data-chat-area]')?.getBoundingClientRect();
        const sendBtn = document.querySelector('[data-composer-controls] [type="submit"]')?.getBoundingClientRect();
        const shellRect = document.querySelector('.composer-shell')?.getBoundingClientRect();
        return {
          dataTheme: document.documentElement.getAttribute("data-theme"),
          hasLanding: Boolean(landing),
          hasFrame: Boolean(frame),
          greetingText: greeting?.textContent?.trim() ?? "",
          hasComposer: Boolean(composer),
          chipCount: chips.length,
          hasAppToolbar: Boolean(document.querySelector("header.app-toolbar")),
          hasChatActions: Boolean(bar?.querySelector('[aria-label="Chat actions"]')),
          hasRailToggle: Boolean(bar?.querySelector('[data-rail-toggle]')),
          centeredHoriz: lr && area ? Math.abs((lr.left + lr.width / 2) - (area.left + area.width / 2)) <= 2 : false,
          sendInsideShell: sendBtn && shellRect ? sendBtn.left >= shellRect.left - 1 && sendBtn.right <= shellRect.right + 1 : false,
          hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
        };
      })()`);

      check(
        `landing ${theme} ${width}x${height}: terpusat, 4 chip, 0 AppToolbar/⋯/Rail, 0 hscroll`,
        metrics.dataTheme === theme &&
          metrics.hasLanding &&
          metrics.hasFrame &&
          metrics.greetingText === "Hi there! What can I help with?" &&
          metrics.hasComposer &&
          metrics.chipCount === 4 &&
          !metrics.hasAppToolbar &&
          !metrics.hasChatActions &&
          !metrics.hasRailToggle &&
          metrics.centeredHoriz &&
          metrics.sendInsideShell &&
          !metrics.hscroll,
        JSON.stringify(metrics),
      );
      await shot(`${theme}-${width}x${height}-landing`);
    }
  }

  // 2. Klik chip "Research a topic" di light & dark 1280x800 -> isi composer tanpa mengirim, fokus di [data-composer-input]
  for (const theme of ["light", "dark"]) {
    await openWorkspace({ theme, width: 1280, height: 800, model: emptyModel });
    await waitFor(() => ev(`!!document.querySelector('[data-landing-chips] button')`), 15_000);
    await clickSelector('[data-landing-chips] button:first-child');
    const filled = await waitFor(
      () =>
        ev(`(() => {
          const ed = document.querySelector('[data-composer-input]');
          const shell = document.querySelector('.composer-shell');
          if (!ed || !shell) return null;
          if (!ed.textContent.includes("Research this topic and summarize what you find:")) return null;
          return {
            text: ed.textContent,
            focused: document.activeElement === ed,
            state: shell.getAttribute("data-composer-state"),
            stillLanding: !!document.querySelector('[data-chat-landing]'),
          };
        })()`),
      5_000,
    );
    check(
      `klik chip "Research a topic" (${theme}): isi composer tanpa kirim & fokus di editor`,
      Boolean(filled) && filled.focused && filled.state === "open" && filled.stillLanding,
      JSON.stringify(filled),
    );
    await sleep(220);
    await shot(`${theme}-1280x800-landing-chip-filled`);
  }

  // 3. Split pane 2x1: g0 empty landing aktif + g1 empty landing tidak aktif ([data-inactive-chat-landing])
  for (const theme of ["light", "dark"]) {
    await openWorkspace({ theme, width: 1280, height: 800, model: splitModel });
    await waitFor(
      () => ev(`!!document.querySelector('[data-workspace-pane="g0"] [data-chat-landing]') && !!document.querySelector('[data-inactive-chat-pane="g1"] [data-inactive-chat-landing]')`),
      15_000,
    );
    await waitForStableBox(page, '[data-workspace-pane="g0"] [data-chat-landing]');
    await sleep(150);

    const splitMetrics = await ev(`(() => {
      const g0 = document.querySelector('[data-workspace-pane="g0"]');
      const g1 = document.querySelector('[data-workspace-pane="g1"]');
      const sendBtn = g0?.querySelector('[data-composer-controls] [type="submit"]')?.getBoundingClientRect();
      const shellRect = g0?.querySelector('.composer-shell')?.getBoundingClientRect();
      return {
        g0Landing: Boolean(g0?.querySelector('[data-chat-landing]')),
        g1InactiveLanding: Boolean(g1?.querySelector('[data-inactive-chat-landing]')),
        g1HasNoComposer: !g1?.querySelector('[data-chat-composer]'),
        g1Hint: g1?.querySelector('[data-inactive-chat-landing]')?.textContent ?? "",
        sendInsideShell: sendBtn && shellRect ? sendBtn.left >= shellRect.left - 1 && sendBtn.right <= shellRect.right + 1 : false,
        g0Overflow: g0 ? g0.scrollWidth > g0.clientWidth : true,
        g1Overflow: g1 ? g1.scrollWidth > g1.clientWidth : true,
        hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
      };
    })()`);
    check(
      `split 2x1 (${theme}): g0 landing + g1 inactive landing tanpa composer & Send utuh di .composer-shell`,
      splitMetrics.g0Landing &&
        splitMetrics.g1InactiveLanding &&
        splitMetrics.g1HasNoComposer &&
        splitMetrics.g1Hint.includes("Click pane to start chatting") &&
        splitMetrics.sendInsideShell &&
        !splitMetrics.g0Overflow &&
        !splitMetrics.g1Overflow &&
        !splitMetrics.hscroll,
      JSON.stringify(splitMetrics),
    );
    await shot(`${theme}-1280x800-landing-split-2x1`);
  }

  // 4. Transisi landing -> percakapan aktif & kembali ke tab New chat kosong via '+'
  if (seedConv) {
    for (const theme of ["light", "dark"]) {
      await openWorkspace({ theme, width: 1280, height: 800, model: emptyModel });
      await waitFor(() => ev(`!!document.querySelector('[data-chat-landing]')`), 15_000);
      await ev(`location.hash = ${JSON.stringify(`#/chat?c=${encodeURIComponent(seedConv.id)}`)}`);
      const chatLoaded = await waitFor(
        () =>
          ev(`(() => {
            const landing = document.querySelector('[data-chat-landing]');
            const msg = document.querySelector('[data-chat-column] [id^="msg-"]');
            const bar = document.querySelector('[data-workspace-tab-bar]');
            const actions = bar?.querySelector('[aria-label="Chat actions"]');
            const rail = bar?.querySelector('[data-rail-toggle]');
            const tabText = bar?.querySelector('[data-tab-active="true"]')?.textContent ?? "";
            if (landing || !msg || !actions || !rail) return null;
            return {
              hasMsg: true,
              hasActions: true,
              hasRail: true,
              hasAppToolbar: Boolean(document.querySelector("header.app-toolbar")),
              tabText,
            };
          })()`),
        15_000,
      );
      check(
        `transisi landing -> percakapan aktif (${theme}): landing hilang, ⋯ & Rail muncul, judul chip tersinkron`,
        Boolean(chatLoaded) && !chatLoaded.hasAppToolbar && chatLoaded.tabText.includes(seedConv.title),
        JSON.stringify(chatLoaded),
      );
      // Tunggu TWEEN_BASE (250 ms) selesai dan posisi gulir bawah virtualizer stabil sebelum memotret.
      await sleep(320);
      await waitFor(
        () =>
          ev(`(() => {
            const scroller = document.querySelector('[data-page-scroll]');
            if (!scroller) return true;
            const gap = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight;
            return gap <= 24 || scroller.scrollHeight <= scroller.clientHeight + 2;
          })()`),
        3_000,
      );
      await sleep(100);
      await shot(`${theme}-1280x800-landing-to-chat`);
    }

    // Buka tab New chat kosong baru lewat menu '+' dan verifikasi landing + ⋯/Rail sembunyi lagi
    await clickSelector('[data-workspace-tab-bar] [aria-label="New tab"]');
    await waitFor(() => ev(`!!document.querySelector('[data-new-tab-menu]')`), 5_000);
    await ev(`(() => {
      const items = [...document.querySelectorAll('[data-new-tab-menu] button')];
      const newChatBtn = items.find((b) => b.textContent?.includes("New general chat"));
      newChatBtn?.click();
    })()`);
    const backToLanding = await waitFor(
      () =>
        ev(`(() => {
          const landing = document.querySelector('[data-chat-landing]');
          const bar = document.querySelector('[data-workspace-tab-bar]');
          const actions = bar?.querySelector('[aria-label="Chat actions"]');
          const rail = bar?.querySelector('[data-rail-toggle]');
          if (!landing || actions || rail) return null;
          return {
            hasLanding: true,
            focusedInput: document.activeElement === document.querySelector('[data-composer-input]'),
            composerState: document.querySelector('.composer-shell')?.getAttribute("data-composer-state"),
          };
        })()`),
      8_000,
    );
    check(
      "kembali ke tab New chat baru lewat '+': landing tampil, ⋯ & Rail tersembunyi, composer fokus lembut & lipat",
      Boolean(backToLanding) && backToLanding.hasLanding && backToLanding.focusedInput && backToLanding.composerState === "collapsed",
      JSON.stringify(backToLanding),
    );
  } else {
    check("percakapan seed ditemukan", false, "seed_ui_audit.py tidak menghasilkan percakapan dengan pesan");
  }

  check("0 pageerror tak terduga selama sesi Electron", pageErrors.length === 0, JSON.stringify(pageErrors));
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
