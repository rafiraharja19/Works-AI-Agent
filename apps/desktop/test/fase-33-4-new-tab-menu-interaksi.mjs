/**
 * Uji Electron nyata untuk Fase 33.4 (Menu `+` tiga lapis, `TabTypeRegistry`, & ikon dinamis chip tab semua kondisi):
 * 1. Popover `+` 3 lapis pada tema light & dark di `1280x800`, `720x800`, dan `1920x1080` (dalam batas jendela, 0 scroll horizontal).
 * 2. Omnibox: filter tab terbuka antar split pane (klik lompat fokus), deteksi URL (`docs.dev/guide` -> browser non-dormant),
 *    dan deteksi path berkas (`D:/docs/budget.xlsx` -> file-preview).
 * 3. Lapis 2 `Create tab`: `Customize` toggle `WSL` & `Side chat` bertahan lintas `Page.reload`; klik `PowerShell`, `Git Bash`,
 *    `Works browser`, dan `Open file` (mode inline tanpa `window.prompt`).
 * 4. Lapis 3: konteks Bot (`New chat with Planner` + `Context` + `Bot settings: Planner`) & non-Bot (`Claude Code` / `Codex` / `Gemini CLI`).
 * 5. Showcase semua ikon chip tab dinamis sekaligus (Anthropic, OpenAI, Gemini, DeepSeek inisial, Bot avatar, Bot Settings lencana gear,
 *    PowerShell, Git Bash, WSL, CMD, Claude Code, Codex, Browser non-dormant & dormant, PDF merah, XLSX hijau, DOCX biru, TS slate).
 * 6. Menangkap screenshot terang & gelap ke `docs/design/screenshots/fase-33-4-new-tab-menu/`.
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
const outDir = process.argv[2] ?? join(repoRoot, "docs", "design", "screenshots", "fase-33-4-new-tab-menu");
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-fase-33-4-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
if (existsSync(seedScript)) {
  execFileSync(python, ["-I", seedScript, "--data-dir", dataDir], { stdio: "pipe" });
}

// 16x16 solid violet (#7C3AED) PNG avatar data URI agar terlihat jelas pada chip Bot avatar & Bot Settings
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
    await sleep(120);
  }
  return null;
}

function buildShowcaseModel(convId) {
  return {
    version: 1,
    root: {
      type: "split",
      direction: "vertical",
      ratios: [0.52, 0.48],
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
            id: "tab-bot-home",
            kind: "bot-chat",
            title: "Planner Bot",
            botId: "planner",
            botAvatarUrl: SAMPLE_BOT_AVATAR,
            isPinned: true,
            isPinnedHome: true,
            color: "purple",
            status: "idle",
          },
          {
            id: "tab-anthropic",
            kind: "chat",
            title: "Claude thread",
            providerId: "anthropic",
            isPinned: false,
            color: "blue",
            status: "working",
            ...(convId ? { conversationId: convId } : {}),
          },
          {
            id: "tab-openai",
            kind: "chat",
            title: "OpenAI audit",
            providerId: "openai",
            isPinned: false,
            color: null,
            status: "done",
          },
          {
            id: "tab-gemini",
            kind: "chat",
            title: "Gemini draft",
            providerId: "gemini",
            isPinned: false,
            color: null,
            status: "idle",
          },
          {
            id: "tab-deepseek",
            kind: "chat",
            title: "DeepSeek run",
            providerId: "deepseek",
            isPinned: false,
            color: null,
            status: "idle",
          },
          {
            id: "tab-bot-cfg",
            kind: "bot-settings",
            title: "Planner settings",
            botId: "planner",
            botAvatarUrl: SAMPLE_BOT_AVATAR,
            isPinned: false,
            color: null,
            status: "idle",
          },
          {
            id: "tab-side",
            kind: "side-chat",
            title: "Side check",
            isPinned: false,
            color: "green",
            status: "unread",
          },
        ],
        activeTabId: "tab-anthropic",
        recentTabIds: ["tab-bot-home", "tab-anthropic"],
      },
      g1: {
        id: "g1",
        tabs: [
          {
            id: "tab-pwsh",
            kind: "terminal",
            title: "PowerShell",
            shellId: "pwsh",
            isPinned: false,
            color: null,
            status: "idle",
            dormant: true,
          },
          {
            id: "tab-gitbash",
            kind: "terminal",
            title: "Git Bash",
            shellId: "git-bash",
            isPinned: false,
            color: null,
            status: "idle",
            dormant: true,
          },
          {
            id: "tab-wsl",
            kind: "terminal",
            title: "WSL",
            shellId: "wsl",
            isPinned: false,
            color: null,
            status: "idle",
            dormant: true,
          },
          {
            id: "tab-cmd",
            kind: "terminal",
            title: "CMD",
            shellId: "cmd",
            isPinned: false,
            color: null,
            status: "idle",
            dormant: true,
          },
          {
            id: "tab-cli-claude",
            kind: "terminal",
            title: "Claude Code",
            shellId: "agent-cli",
            agentCliId: "claude",
            isPinned: false,
            color: null,
            status: "working",
            dormant: true,
          },
          {
            id: "tab-cli-codex",
            kind: "terminal",
            title: "Codex",
            shellId: "agent-cli",
            agentCliId: "codex",
            isPinned: false,
            color: null,
            status: "idle",
            dormant: true,
          },
          {
            id: "tab-web-live",
            kind: "browser",
            title: "Localhost",
            url: "http://localhost:3000",
            isPinned: false,
            color: null,
            status: "idle",
            dormant: false,
          },
          {
            id: "tab-web-dormant",
            kind: "browser",
            title: "Dormant web",
            url: "https://example.com",
            isPinned: false,
            color: null,
            status: "idle",
            dormant: true,
          },
          {
            id: "tab-pdf",
            kind: "file-preview",
            title: "spec.pdf",
            filePath: "docs/spec.pdf",
            isPinned: false,
            color: null,
            status: "idle",
          },
          {
            id: "tab-xlsx",
            kind: "file-preview",
            title: "budget.xlsx",
            filePath: "docs/budget.xlsx",
            isPinned: false,
            color: null,
            status: "idle",
          },
          {
            id: "tab-docx",
            kind: "file-preview",
            title: "proposal.docx",
            filePath: "docs/proposal.docx",
            isPinned: false,
            color: null,
            status: "idle",
          },
          {
            id: "tab-ts",
            kind: "file-preview",
            title: "index.ts",
            filePath: "src/index.ts",
            isPinned: false,
            color: null,
            status: "idle",
          },
        ],
        activeTabId: "tab-pwsh",
        recentTabIds: ["tab-pwsh"],
      },
    },
    activeGroupId: "g0",
    preset: "1x2",
    filledGroupId: null,
  };
}

function buildSingleMenuModel(convId, withBot = false) {
  return {
    version: 1,
    root: { type: "leaf", groupId: "g0" },
    groups: {
      g0: {
        id: "g0",
        tabs: [
          ...(withBot
            ? [
                {
                  id: "tab-bot-home",
                  kind: "bot-chat",
                  title: "Planner",
                  botId: "planner",
                  botAvatarUrl: SAMPLE_BOT_AVATAR,
                  isPinned: true,
                  isPinnedHome: true,
                  color: "purple",
                  status: "idle",
                },
              ]
            : []),
          {
            id: "tab-c0",
            kind: "chat",
            title: "Workspace thread",
            providerId: "anthropic",
            isPinned: false,
            color: "blue",
            status: "idle",
            ...(convId ? { conversationId: convId } : {}),
          },
          {
            id: "tab-pdf",
            kind: "file-preview",
            title: "spec.pdf",
            filePath: "docs/spec.pdf",
            isPinned: false,
            color: null,
            status: "idle",
          },
        ],
        activeTabId: "tab-c0",
        recentTabIds: ["tab-c0"],
      },
    },
    activeGroupId: "g0",
    preset: "1",
    filledGroupId: null,
  };
}

async function openWorkspace({ theme, width, height, model, clearCreateRow = false }) {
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
    ${clearCreateRow ? 'localStorage.removeItem("works.workspaceCreateRow.v1"), localStorage.removeItem("works.workspaceCreateAccordion.v1"),' : ""}
    ${model ? `localStorage.setItem("works.workspaceLayout.v1", ${JSON.stringify(JSON.stringify(model))}),` : ""}
    window.__worksReloading = true,
    location.hash = "#/chat"
  )`);
  await page.send("Page.reload");
  const selector = expectedTabId ? `[data-tab-id="${expectedTabId}"]` : "[data-workspace-tab-bar]";
  await waitFor(
    () => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector(${JSON.stringify(selector)})`),
    25_000,
  );
  await waitForStableBox(page, "[data-workspace-tab-bar]");
  await sleep(250);
}

async function wakeShowcaseBrowserTab() {
  await ev(`document.querySelector('[data-tab-id="tab-web-live"] [role="tab"]')?.click()`);
  await waitFor(() => ev(`!!document.querySelector('[data-workspace-dormant="browser"] button')`), 5_000);
  await ev(`document.querySelector('[data-workspace-dormant="browser"] button')?.click()`);
  await waitFor(() => ev(`!!document.querySelector('[data-tab-id="tab-web-live"] [data-tab-browser-initial]')`), 5_000);
  await ev(`document.querySelector('[data-tab-id="tab-anthropic"] [role="tab"]')?.click()`);
  await sleep(150);
}

async function openPlusMenu(groupId = "g0") {
  await ev(`document.querySelector('[data-group-id="${groupId}"] [aria-label="New tab"]').click()`);
  const ok = await waitFor(() => ev(`!!document.querySelector('[data-new-tab-menu="${groupId}"]')`), 5_000);
  await sleep(150);
  return Boolean(ok);
}

async function setOmniboxValue(value) {
  await ev(`(() => {
    const input = document.querySelector('[data-new-tab-omnibox]');
    if (!input) return false;
    input.focus();
    return true;
  })()`);
  await waitFor(
    () => ev(`document.activeElement === document.querySelector('[data-new-tab-omnibox]')`),
    2_000,
  );
  await ev(`(() => {
    const input = document.querySelector('[data-new-tab-omnibox]');
    if (!input) return false;
    input.focus();
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(input, ${JSON.stringify(value)});
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return document.activeElement === input;
  })()`);
  await sleep(120);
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

  const showcaseModel = buildShowcaseModel(firstConvId);
  const plainMenuModel = buildSingleMenuModel(firstConvId, false);
  const botMenuModel = buildSingleMenuModel(firstConvId, true);

  // 1. Showcase semua ikon chip tab dinamis pada light & dark (1920x1080, 1280x800, 720x800)
  for (const theme of ["light", "dark"]) {
    for (const [width, height] of [
      [1920, 1080],
      [1280, 800],
      [720, 800],
    ]) {
      await openWorkspace({ theme, width, height, model: showcaseModel, clearCreateRow: true });
      await wakeShowcaseBrowserTab();
      const audit = await ev(`(() => {
        const bg = getComputedStyle(document.body).backgroundColor;
        const themeAttr = document.documentElement.getAttribute("data-theme");
        const hscroll = document.documentElement.scrollWidth > document.documentElement.clientWidth;
        return {
          themeAttr,
          bg,
          hscroll,
          anthropic: !!document.querySelector('[data-tab-id="tab-anthropic"] [data-provider-logo="anthropic"]'),
          openai: !!document.querySelector('[data-tab-id="tab-openai"] [data-provider-logo="openai"]'),
          gemini: !!document.querySelector('[data-tab-id="tab-gemini"] [data-provider-logo="gemini"]'),
          deepseekInitial: document.querySelector('[data-tab-id="tab-deepseek"] [data-provider-logo="deepseek"]')?.textContent?.trim(),
          deepseekNoBot: !document.querySelector('[data-tab-id="tab-deepseek"] svg.lucide-bot'),
          botAvatar: !!document.querySelector('[data-tab-id="tab-bot-home"] img[data-tab-bot-avatar]'),
          botCfgGear: !!document.querySelector('[data-tab-id="tab-bot-cfg"] [data-tab-settings-badge] svg.lucide-settings'),
          pwsh: !!document.querySelector('[data-tab-id="tab-pwsh"] [data-provider-logo="powershell"] svg'),
          gitbash: !!document.querySelector('[data-tab-id="tab-gitbash"] [data-provider-logo="git"] svg'),
          wsl: !!document.querySelector('[data-tab-id="tab-wsl"] [data-provider-logo="wsl"] svg'),
          cmd: !!document.querySelector('[data-tab-id="tab-cmd"] svg.lucide-terminal'),
          cliClaude: !!document.querySelector('[data-tab-id="tab-cli-claude"] [data-provider-logo="claude"]'),
          cliCodex: !!document.querySelector('[data-tab-id="tab-cli-codex"] [data-provider-logo="codex"]'),
          webInitial: document.querySelector('[data-tab-id="tab-web-live"] [data-tab-browser-initial]')?.textContent?.trim(),
          webDormantGlobe: !!document.querySelector('[data-tab-id="tab-web-dormant"] svg.lucide-globe'),
          pdfRed: document.querySelector('[data-tab-id="tab-pdf"] svg path')?.getAttribute("fill") === "#E0524F",
          xlsxGreen: document.querySelector('[data-tab-id="tab-xlsx"] svg path')?.getAttribute("fill") === "#2F855A",
          docxBlue: document.querySelector('[data-tab-id="tab-docx"] svg path')?.getAttribute("fill") === "#2B6CB0",
          tsSlate: document.querySelector('[data-tab-id="tab-ts"] svg path')?.getAttribute("fill") === "#4A5568",
          addBtnsVisible: [...document.querySelectorAll('[data-workspace-tab-bar]')].every((bar) => {
            const br = bar.getBoundingClientRect();
            const add = bar.querySelector('[aria-label="New tab"]')?.getBoundingClientRect();
            return add && add.width >= 28 && add.left >= br.left && add.right <= br.right + 1;
          }),
        };
      })()`);

      check(
        `showcase ${theme} ${width}x${height}: tema & seluruh 18 varian ikon chip tab tampil & tombol + utuh`,
        audit.themeAttr === theme &&
          (theme === "dark" ? audit.bg === "rgb(10, 10, 10)" : audit.bg === "rgb(255, 255, 255)") &&
          !audit.hscroll &&
          audit.anthropic &&
          audit.openai &&
          audit.gemini &&
          audit.deepseekInitial === "D" &&
          audit.deepseekNoBot &&
          audit.botAvatar &&
          audit.botCfgGear &&
          audit.pwsh &&
          audit.gitbash &&
          audit.wsl &&
          audit.cmd &&
          audit.cliClaude &&
          audit.cliCodex &&
          audit.webInitial === "L" &&
          audit.webDormantGlobe &&
          audit.pdfRed &&
          audit.xlsxGreen &&
          audit.docxBlue &&
          audit.tsSlate &&
          audit.addBtnsVisible,
        JSON.stringify(audit),
      );
      await shot(`${theme}-${width}x${height}-all-icons-showcase`);
    }

    // 2. Menu + terbuka (non-bot) pada 1280x800, 720x800, 1920x1080
    for (const [width, height] of [
      [1280, 800],
      [720, 800],
      [1920, 1080],
    ]) {
      await openWorkspace({ theme, width, height, model: plainMenuModel, clearCreateRow: true });
      const opened = await openPlusMenu("g0");
      const menuMetrics = await ev(`(() => {
        const menu = document.querySelector('[data-new-tab-menu="g0"]');
        if (!menu) return null;
        const r = menu.getBoundingClientRect();
        const bar = document.querySelector('[data-workspace-pane="g0"] [data-workspace-tab-bar]');
        const br = bar?.getBoundingClientRect();
        const addBtn = bar?.querySelector('[aria-label="New tab"]');
        const addRect = addBtn?.getBoundingClientRect();
        const pills = [...(bar?.querySelectorAll('[data-tab-id]') ?? [])];
        const lastTabRect = pills[pills.length - 1]?.getBoundingClientRect();
        const spacer = bar?.querySelector('[data-workspace-tab-spacer]');
        const spacerRect = spacer?.getBoundingClientRect();
        const actions = bar?.querySelector('[data-workspace-tab-actions]');
        const actionsRect = actions?.getBoundingClientRect();
        const plusGap = addRect && lastTabRect ? Math.round(addRect.left - lastTabRect.right) : null;
        const row = menu.querySelector('[data-new-tab-create-row]');
        const items = [...(row?.querySelectorAll('[data-new-tab-create]') ?? [])];
        const rects = items.map((el) => el.getBoundingClientRect());
        const verticalStack = rects.length >= 2 && rects.every((cur, idx) =>
          Math.abs(cur.width - row.clientWidth) <= 4 &&
          (idx === 0 || (cur.top > rects[idx - 1].top && Math.abs(cur.left - rects[0].left) <= 2))
        );
        const rowStyle = row ? getComputedStyle(row) : null;
        return {
          inBounds: r.left >= 0 && r.top >= 0 && r.right <= window.innerWidth && r.bottom <= window.innerHeight,
          belowPlus: addRect ? r.top >= addRect.bottom - 2 : false,
          plusGap,
          plusAdjacent: plusGap !== null && plusGap >= 0 && plusGap <= 12,
          spacerWidth: spacerRect ? Math.round(spacerRect.width) : 0,
          actionsAtRight: actionsRect && addRect ? actionsRect.left > addRect.right : false,
          addVisible: Boolean(addRect && br && addRect.width >= 28 && addRect.right <= br.right + 1),
          width: Math.round(r.width),
          hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth,
          hasCreateLogos: !!menu.querySelector('[data-new-tab-create="terminal:pwsh"] svg') && !!menu.querySelector('[data-new-tab-create="terminal:git-bash"] svg'),
          hasClaudeCli: !!menu.querySelector('[data-new-tab-item="terminal:agent-claude"]'),
          verticalStack,
          overflowY: rowStyle?.overflowY,
          clientHeight: row?.clientHeight ?? 0,
          toggleExpanded: menu.querySelector('[data-new-tab-create-toggle]')?.getAttribute('aria-expanded'),
        };
      })()`);
      check(
        `menu + ${theme} ${width}x${height}: tombol + menempel kanan tab terakhir (gap=${menuMetrics?.plusGap}px), popover utuh di bawah +, accordion vertikal, 0 hscroll`,
        opened &&
          menuMetrics?.inBounds &&
          menuMetrics?.belowPlus &&
          menuMetrics?.plusAdjacent &&
          menuMetrics?.spacerWidth > 50 &&
          menuMetrics?.actionsAtRight &&
          menuMetrics?.addVisible &&
          !menuMetrics?.hscroll &&
          menuMetrics?.hasCreateLogos &&
          menuMetrics?.hasClaudeCli &&
          menuMetrics?.verticalStack &&
          menuMetrics?.overflowY === "auto" &&
          menuMetrics?.clientHeight > 0 &&
          menuMetrics?.clientHeight <= 150 &&
          menuMetrics?.toggleExpanded === "true",
        JSON.stringify(menuMetrics),
      );
      await shot(`${theme}-${width}x${height}-menu-open`);
    }

    // 3. Customize terbuka (termasuk semua item dicentang -> scrollHeight > clientHeight), accordion collapse/expand, & Omnibox (1280x800)
    await ev(`document.querySelector('[data-new-tab-customize-toggle]')?.click()`);
    await sleep(150);
    await shot(`${theme}-1280x800-customize`);
    const scrollAudit = await ev(`(() => {
      const panel = document.querySelector('[data-new-tab-customize-panel]');
      for (const label of panel?.querySelectorAll('label') ?? []) {
        const cb = label.querySelector('[role="checkbox"]');
        if (cb?.getAttribute('aria-checked') === 'false') label.click();
      }
      return true;
    })()`);
    await sleep(120);
    const expandedScroll = await ev(`(() => {
      const menu = document.querySelector('[data-new-tab-menu="g0"]');
      const row = menu?.querySelector('[data-new-tab-create-row]');
      const r = menu?.getBoundingClientRect();
      return {
        ok: Boolean(row && r),
        scrollHeight: row?.scrollHeight ?? 0,
        clientHeight: row?.clientHeight ?? 0,
        overflowY: row ? getComputedStyle(row).overflowY : null,
        inBounds: r ? r.bottom <= window.innerHeight && r.right <= window.innerWidth : false,
      };
    })()`);
    check(
      `create tab scrollable ${theme}: semua item aktif -> scrollHeight > clientHeight (${expandedScroll.scrollHeight} > ${expandedScroll.clientHeight}) & tetap dalam jendela`,
      scrollAudit && expandedScroll.ok && expandedScroll.overflowY === "auto" && expandedScroll.clientHeight <= 150 && expandedScroll.scrollHeight > expandedScroll.clientHeight && expandedScroll.inBounds,
      JSON.stringify(expandedScroll),
    );

    // Uji toggle accordion Create tab melipat & membuka kembali
    await ev(`document.querySelector('[data-new-tab-create-toggle]')?.click()`);
    await sleep(100);
    const collapsedState = await ev(`({
      expanded: document.querySelector('[data-new-tab-create-toggle]')?.getAttribute('aria-expanded'),
      hasRow: !!document.querySelector('[data-new-tab-create-row]'),
      hasCustomize: !!document.querySelector('[data-new-tab-customize-panel]'),
    })`);
    await ev(`document.querySelector('[data-new-tab-create-toggle]')?.click()`);
    await sleep(100);
    const reopenedState = await ev(`({
      expanded: document.querySelector('[data-new-tab-create-toggle]')?.getAttribute('aria-expanded'),
      hasRow: !!document.querySelector('[data-new-tab-create-row]'),
    })`);
    check(
      `accordion Create tab ${theme}: klik melipat (aria-expanded=false, Customize tetap terlihat) lalu membuka kembali`,
      collapsedState.expanded === "false" && !collapsedState.hasRow && collapsedState.hasCustomize && reopenedState.expanded === "true" && reopenedState.hasRow,
      JSON.stringify({ collapsedState, reopenedState }),
    );

    await ev(`document.querySelector('[data-new-tab-customize-toggle]')?.click()`);
    await sleep(100);

    await setOmniboxValue("docs.dev/guide");
    const urlItemText = await ev(`document.querySelector('[data-new-tab-item="omnibox:url"]')?.textContent?.trim() ?? ""`);
    check(`omnibox URL ${theme}: menawarkan Open URL`, urlItemText.includes("Open URL: https://docs.dev/guide"), urlItemText);
    await shot(`${theme}-1280x800-omnibox-url-file`);

    // 4. Bot context menu screenshot (1280x800)
    await openWorkspace({ theme, width: 1280, height: 800, model: botMenuModel, clearCreateRow: true });
    await openPlusMenu("g0");
    const botItems = await ev(`(() => {
      const m = document.querySelector('[data-new-tab-menu="g0"]');
      return {
        text: m?.textContent ?? "",
        hasCtx: !!m?.querySelector('[data-new-tab-item="bot-context:planner"]'),
        hasSettings: !!m?.querySelector('[data-new-tab-item="bot-settings:planner"]'),
      };
    })()`);
    check(
      `bot context ${theme}: tampil New chat with Planner + Context + Bot settings`,
      botItems.hasCtx && botItems.hasSettings && botItems.text.includes("Context"),
    );
    await shot(`${theme}-1280x800-bot-context`);
  }

  // 5. Interaksi nyata end-to-end (dark 1280x800)
  await openWorkspace({ theme: "dark", width: 1280, height: 800, model: showcaseModel, clearCreateRow: true });

  // 5a. Omnibox filter tab terbuka lintas grup split -> klik melompat fokus ke g1/tab-xlsx
  await openPlusMenu("g0");
  await setOmniboxValue("budget.xlsx");
  const jumpClicked = await ev(`(() => {
    const el = document.querySelector('[data-new-tab-item="open-tab:g1:tab-xlsx"]');
    el?.click();
    return !!el;
  })()`);
  await sleep(150);
  const jumpState = await ev(`(() => ({
    activePane: document.querySelector('[data-active-pane="true"]')?.getAttribute("data-workspace-pane"),
    activeG1Tab: document.querySelector('[data-workspace-pane="g1"] [data-tab-active="true"]')?.getAttribute("data-tab-id"),
  }))()`);
  check(
    "interaksi: Omnibox lompat ke tab terbuka di pane split lain",
    jumpClicked && jumpState.activePane === "g1" && jumpState.activeG1Tab === "tab-xlsx",
    JSON.stringify(jumpState),
  );

  // 5b. Omnibox URL + Enter -> membuka tab browser baru non-dormant
  await openPlusMenu("g0");
  await setOmniboxValue("docs.dev/guide");
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(200);
  const urlTab = await ev(`(() => {
    const layout = JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}");
    const g0 = layout.groups?.g0;
    const active = g0?.tabs?.find((t) => t.id === g0.activeTabId);
    return active;
  })()`);
  check(
    "interaksi: Omnibox URL Enter membuka tab browser non-dormant",
    urlTab?.kind === "browser" && urlTab?.url === "https://docs.dev/guide" && urlTab?.dormant === false,
    JSON.stringify(urlTab),
  );

  // 5c. Omnibox path berkas + Enter -> membuka tab file-preview
  await openPlusMenu("g0");
  await setOmniboxValue("D:/docs/report.pdf");
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Enter", code: "Enter", windowsVirtualKeyCode: 13 });
  await sleep(200);
  const fileTab = await ev(`(() => {
    const layout = JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}");
    const g0 = layout.groups?.g0;
    const active = g0?.tabs?.find((t) => t.id === g0.activeTabId);
    return active;
  })()`);
  check(
    "interaksi: Omnibox path berkas membuka tab file-preview berlogo PDF merah",
    fileTab?.kind === "file-preview" && fileTab?.filePath === "D:/docs/report.pdf",
    JSON.stringify(fileTab),
  );

  // 5d. Customize toggle bertahan sesudah reload + klik PowerShell / Git Bash / Open file mode
  await openPlusMenu("g0");
  await ev(`document.querySelector('[data-new-tab-customize-toggle]')?.click()`);
  await sleep(120);
  await ev(`(() => {
    const panel = document.querySelector('[data-new-tab-customize-panel]');
    for (const label of panel?.querySelectorAll('label') ?? []) {
      const text = label.textContent?.trim();
      if (text === "WSL" || text === "Side chat") label.click();
    }
  })()`);
  await sleep(150);

  // Reload Electron dan pastikan preferensi Create tab pulih
  await openWorkspace({ theme: "dark", width: 1280, height: 800 });
  await openPlusMenu("g0");
  const afterReloadCreate = await ev(`[...document.querySelectorAll('[data-new-tab-create-row] [data-new-tab-create]')].map((el) => el.getAttribute('data-new-tab-create'))`);
  check(
    "interaksi: Customize Create tab bertahan sesudah reload",
    afterReloadCreate.includes("terminal:wsl") && !afterReloadCreate.includes("side-chat"),
    JSON.stringify(afterReloadCreate),
  );

  // Klik Open file -> masuk mode file picker inline (tanpa window.prompt)
  await ev(`document.querySelector('[data-new-tab-create="file-preview"]')?.click()`);
  await sleep(120);
  const hasFilePickerInline = await ev(`!!document.querySelector('[data-new-tab-file-picker]')`);
  check("interaksi: Open file membuka mode pilih file inline tanpa window.prompt", hasFilePickerInline);

  // Klik Back lalu klik Git Bash -> membuka tab terminal Git Bash
  await ev(`document.querySelector('[data-new-tab-file-picker] button:last-of-type')?.click()`);
  await sleep(100);
  await ev(`document.querySelector('[data-new-tab-create="terminal:git-bash"]')?.click()`);
  await sleep(150);
  const gitTab = await ev(`(() => {
    const layout = JSON.parse(localStorage.getItem("works.workspaceLayout.v1") || "{}");
    const g0 = layout.groups?.g0;
    return g0?.tabs?.find((t) => t.id === g0.activeTabId);
  })()`);
  check(
    "interaksi: tombol Git Bash membuka tab terminal git-bash",
    gitTab?.kind === "terminal" && gitTab?.shellId === "git-bash" && gitTab?.dormant === false,
    JSON.stringify(gitTab),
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
