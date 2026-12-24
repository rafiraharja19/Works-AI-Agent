/**
 * Uji Electron nyata untuk desain baru tahap E1 (token warna dan font Geist).
 * Foto PNG per tema, lebar, dan layar; memeriksa tema, latar, font yang benar-benar dirender, titik belum dibaca,
 * tanpa gulir horizontal, dan mencatat teks yang terpotong (untuk membandingkan lebar font sebelum dan sesudah).
 *
 *   node apps/desktop/test/desain-e1-interaksi.mjs <before|after> [outDir]
 *
 * `before` hanya memotret dan mencatat; `after` juga memeriksa. Isolasi: WORKS_DATA_DIR sementara, NO_PROXY, port bebas,
 * hanya mematikan child Electron sendiri. Butuh `apps/ui/dist` yang sudah dibangun.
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
const phase = process.argv[2] === "before" ? "before" : "after";
const after = phase === "after";
const outDir = process.argv[3] ?? join(repoRoot, "docs", "design", "screenshots", "desain-e1", phase);
mkdirSync(outDir, { recursive: true });

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [
  process.env.WORKS_PYTHON,
  join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"),
  "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe",
].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");

const dataDir = mkdtempSync(join(tmpdir(), "works-desain-e1-"));
const seedScript = join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py");
for (const flags of [[], ["--demo"], ["--gerbang"]]) {
  execFileSync(python, ["-I", seedScript, "--data-dir", dataDir, ...flags], { stdio: "pipe", env: { ...process.env, WORKS_DATA_DIR: dataDir } });
}
const previewFile = join(dataDir, "preview-sample.ts");
writeFileSync(previewFile, 'export function parseDate(value: string): Date | null {\n  if (!value) return null;\n  return new Date(`${value}T00:00:00Z`);\n}\n');

const port = await freePort();
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, NO_PROXY: "127.0.0.1,localhost" };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

let page;
const ev = (expr) => page.evaluate(expr);
const failures = [];
const truncated = {};
const check = (name, ok, detail = "") => {
  if (ok) return;
  failures.push(`${name}${detail ? ` — ${detail}` : ""}`);
  console.log(`GAGAL ${name}${detail ? ` — ${detail}` : ""}`);
};
const shot = async (name) => {
  const { data } = await page.send("Page.captureScreenshot", { format: "png" });
  writeFileSync(join(outDir, `${name}.png`), Buffer.from(data, "base64"));
};
async function waitFor(fn, label, timeout = 25_000) {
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
  throw new Error(`timeout menunggu ${label}`);
}

/** Tema kontras tinggi = preferensi OS (`prefers-contrast: more`), jalur yang benar-benar dipakai aplikasi. */
const THEMES = {
  light: { theme: "light", contrast: false },
  dark: { theme: "dark", contrast: false },
  "tasku-light": { theme: "tasku-light", contrast: false },
  "light-contrast": { theme: "light", contrast: true },
  "dark-contrast": { theme: "dark", contrast: true },
};

async function open({ themeKey, width = 1280, hash, ready, layout = null }) {
  const { theme, contrast } = THEMES[themeKey];
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
  await page.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-contrast", value: contrast ? "more" : "no-preference" }] });
  await ev(`(() => {
    for (const key of Object.keys(localStorage)) if (key.startsWith("works.workspaceLayout")) localStorage.removeItem(key);
    localStorage.setItem("works.theme", ${JSON.stringify(theme)});
    window.works.desktop.setTheme(${JSON.stringify(theme)});
    localStorage.setItem("works.sidebarCollapsed", "0");
    localStorage.setItem("works.activeTeamId.v1", "umum");
    ${layout ? `localStorage.setItem("works.workspaceLayout.v1:umum", ${JSON.stringify(JSON.stringify(layout))});` : ""}
    window.__worksReloading = true;
    location.hash = ${JSON.stringify(hash)};
  })()`);
  await page.send("Page.reload");
  await waitFor(() => ev(`!window.__worksReloading && document.readyState === "complete" && !!document.querySelector(${JSON.stringify(ready)})`), `${ready} di ${hash}`);
  await waitForStableBox(page, ready);
  await waitFor(() => ev(`document.fonts.status === "loaded"`), "font");
  await sleep(600); // transisi masuk dan data yang menyusul dari API
}

/** Teks satu baris yang terpotong (elipsis atau overflow tersembunyi). */
const truncatedText = () =>
  ev(`[...document.querySelectorAll("body *")].filter((el) => {
    if (!el.textContent.trim() || el.closest(".sr-only, pre, .xterm")) return false;
    const s = getComputedStyle(el);
    if (s.overflowX === "visible" || el.clientWidth <= 1 || s.visibility === "hidden") return false;
    if ([...el.children].some((child) => getComputedStyle(child).display !== "inline")) return false;
    return el.scrollWidth > el.clientWidth + 1 && el.getBoundingClientRect().height > 0;
  }).map((el) => el.textContent.trim().slice(0, 60))`);

/** Keluarga font yang benar-benar dipakai Chromium untuk menggambar elemen (bukan sekadar nilai CSS). */
async function renderedFonts(selector) {
  const { root } = await page.send("DOM.getDocument", { depth: -1 });
  // Teks berwarna (blok kode) berada di span anak, dan Chromium hanya melaporkan font untuk teks langsung.
  const { nodeIds } = await page.send("DOM.querySelectorAll", { nodeId: root.nodeId, selector: `${selector}, ${selector} *` });
  const families = new Set();
  for (const nodeId of nodeIds.slice(0, 40)) {
    const { fonts } = await page.send("CSS.getPlatformFontsForNode", { nodeId });
    fonts.forEach((font) => families.add(font.familyName));
  }
  return [...families];
}

async function inspect(themeKey, name, width) {
  const label = `${themeKey}-${name}-${width}`;
  truncated[label] = await truncatedText();
  await shot(label);
  if (!after) return;
  const { theme } = THEMES[themeKey];
  const state = await ev(`(() => {
    const root = document.documentElement;
    const token = (name) => getComputedStyle(root).getPropertyValue(name).trim();
    const probe = document.createElement("div");
    document.body.append(probe);
    const rgb = (value) => { probe.style.color = value; return getComputedStyle(probe).color; };
    const bg = (selector) => { const el = document.querySelector(selector); return el ? getComputedStyle(el).backgroundColor : null; };
    const unread = document.querySelector('[data-conv-dot="unread"]');
    const out = {
      theme: root.getAttribute("data-theme"),
      overflowX: root.scrollWidth - root.clientWidth,
      shell: rgb(token("--shell")), chatBg: rgb(token("--chat-bg")), chatFg: rgb(token("--chat-fg")), blue: rgb(token("--status-info-text")),
      sidebar: bg("#app-sidebar"), sidebarVisible: (document.querySelector("#app-sidebar")?.getBoundingClientRect().width ?? 0) > 0,
      chat: bg("[data-chat-canvas]"),
      prose: document.querySelector(".chat-prose") ? getComputedStyle(document.querySelector(".chat-prose")).color : null,
      dot: unread ? getComputedStyle(unread.querySelector(".status-icon__dot")).backgroundColor : null,
      dotWeight: unread ? getComputedStyle(unread.parentElement.querySelector("button")).fontWeight : null,
    };
    probe.remove();
    return out;
  })()`);
  check(`${label}: tema`, theme === "dark" ? state.theme === null || state.theme === "dark" : state.theme === theme, String(state.theme));
  check(`${label}: tanpa gulir horizontal`, state.overflowX <= 0, `${state.overflowX}px`);
  if (state.sidebarVisible) check(`${label}: latar sidebar = --shell`, state.sidebar === state.shell, `${state.sidebar} vs ${state.shell}`);
  if (state.chat) check(`${label}: latar chat = --chat-bg`, state.chat === state.chatBg, `${state.chat} vs ${state.chatBg}`);
  if (state.prose) check(`${label}: teks chat = --chat-fg`, state.prose === state.chatFg, `${state.prose} vs ${state.chatFg}`);
  if (state.dot) check(`${label}: belum dibaca biru dan tebal`, state.dot === state.blue && state.dotWeight === "600", `${state.dot} ${state.dotWeight}`);
}

const SCREENS = [
  { name: "landing", hash: () => "#/chat", ready: "[data-chat-page]", newChat: true },
  { name: "nav", hash: (ids) => `#/chat?c=${ids.code}`, ready: ".chat-prose pre", openNav: true, only: 720 },
  { name: "chat-code", hash: (ids) => `#/chat?c=${ids.code}`, ready: ".chat-prose pre" },
  { name: "chat-card", hash: (ids) => `#/chat?c=${ids.card}`, ready: "[data-question-card]" },
  { name: "rail", hash: (ids) => `#/chat?c=${ids.rail}`, ready: ".chat-prose", rail: true },
  { name: "settings", hash: () => "#/settings?section=appearance", ready: "[data-settings-page]" },
  { name: "inbox", hash: () => "#/inbox", ready: "main h1" },
  { name: "tasks", hash: () => "#/tasks?tab=scheduled", ready: "main h1" },
  { name: "knowledge", hash: () => "#/knowledge?tab=memory", ready: "main h1" },
];

/** Tema utama memotret semua layar; tema lain cukup layar yang memuat sidebar, chat, dan Settings. */
const plan = [];
for (const themeKey of Object.keys(THEMES)) {
  if (!after && themeKey.endsWith("contrast")) continue;
  const main = themeKey === "light" || themeKey === "dark";
  for (const screen of SCREENS) {
    if (screen.only) {
      if (main) plan.push({ themeKey, screen, width: screen.only });
      continue;
    }
    if (main || ["landing", "chat-code", "settings"].includes(screen.name) || (themeKey === "tasku-light" && screen.rail)) plan.push({ themeKey, screen, width: 1280 });
    if (main && ["landing", "chat-code", "settings"].includes(screen.name)) plan.push({ themeKey, screen, width: 720 });
  }
}

const tab = (id, extra) => ({ id, isPinned: false, color: null, status: "idle", ...extra });
const layoutOf = (extra) => ({
  version: 1,
  root: { type: "leaf", groupId: "g0" },
  groups: { g0: { id: "g0", tabs: [extra], activeTabId: extra.id, recentTabIds: [extra.id] } },
  activeGroupId: "g0",
  preset: "1",
  filledGroupId: null,
});
const TAB_SCREENS = [
  { name: "tab-terminal", tab: tab("tab-term", { kind: "terminal", title: "Command prompt", shellId: "cmd", dormant: true }), ready: "[data-workspace-tab-bar]" },
  { name: "tab-browser", tab: tab("tab-web", { kind: "browser", title: "Works browser", url: "works://new-tab", dormant: false }), ready: "[data-workspace-tab-bar]" },
  { name: "tab-file", tab: tab("tab-file", { kind: "file-preview", title: "preview-sample.ts", filePath: previewFile }), ready: "[data-workspace-tab-bar]" },
];

try {
  page = await waitForPage(port, { timeout: 90_000 });
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  for (const domain of ["Runtime.enable", "Page.enable", "DOM.enable", "CSS.enable"]) await page.send(domain);
  const runtimeErrors = [];
  page.on(({ method, params }) => {
    if (method === "Runtime.exceptionThrown") runtimeErrors.push(params?.exceptionDetails?.text || "exception");
  });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), "window.works", 60_000);
  const conversations = await ev(`(async () => (await (await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } })).json()).conversations)()`);
  const idOf = (title) => {
    const row = conversations.find((item) => item.title === title);
    if (!row) throw new Error(`percakapan seed tidak ada: ${title}`);
    return row.id;
  };
  const ids = { code: idOf("Gerbang · Explain 3 giliran"), card: idOf("AskUser · persetujuan kode"), rail: idOf("Gerbang · subagen warna violet") };

  for (const { themeKey, screen, width } of process.env.E1_TABS_ONLY ? [] : plan) {
    try {
      await open({ themeKey, width, hash: screen.hash(ids), ready: screen.ready });
      if (screen.newChat) {
        for (const type of ["keyDown", "keyUp"]) await page.send("Input.dispatchKeyEvent", { type, modifiers: 2, key: "n", code: "KeyN", windowsVirtualKeyCode: 78 });
        await waitFor(() => ev(`!!document.querySelector("[data-chat-landing]")`), "layar awal", 8_000);
        await waitForStableBox(page, "[data-chat-landing]");
      }
      if (screen.openNav) {
        await ev(`document.querySelector('button[aria-label="Open navigation"]')?.click()`);
        await waitFor(() => ev(`!!document.querySelector('[role="dialog"][aria-label="Main navigation"]')`), "overlay navigasi", 8_000);
        await waitForStableBox(page, '[role="dialog"][aria-label="Main navigation"]');
      }
      if (screen.rail) {
        await ev(`document.querySelector('[data-rail-toggle][aria-pressed="false"]')?.click()`);
        await waitFor(() => ev(`!!document.querySelector("[data-session-rail]")`), "session rail", 8_000);
        await waitForStableBox(page, "[data-session-rail]");
      }
      await inspect(themeKey, screen.name, width);
    } catch (error) {
      check(`${themeKey}-${screen.name}-${width}`, false, error.message);
    }
  }

  for (const themeKey of process.env.E1_TABS_ONLY ? ["light"] : ["light", "dark", "tasku-light"]) {
    for (const screen of TAB_SCREENS) {
      try {
        await open({ themeKey, hash: "#/chat", ready: screen.ready, layout: layoutOf(screen.tab) });
        if (screen.name === "tab-terminal") {
          await waitFor(() => ev(`(() => { const button = document.querySelector('[data-workspace-dormant="terminal"] button'); button?.click(); return !!button; })()`), "tombol terminal", 8_000);
          await waitFor(() => ev(`/[A-Z]:[^>]*>/.test(document.querySelector(".xterm-rows")?.innerText ?? "")`), "prompt terminal").catch(async (error) => {
            throw new Error(`${error.message}; status=${await ev(`document.querySelector("[data-terminal-pane]")?.getAttribute("data-terminal-status")`)}; teks=${await ev(`document.querySelector("[data-terminal-pane]")?.innerText.slice(-200)`)}`);
          });
        }
        await inspect(themeKey, screen.name, 1280);
      } catch (error) {
        await shot(`gagal-${themeKey}-${screen.name}`);
        check(`${themeKey}-${screen.name}`, false, error.message);
      }
    }
  }

  if (after) {
    await open({ themeKey: "light", hash: `#/chat?c=${ids.code}`, ready: ".chat-prose pre" });
    for (const [selector, expected] of [["#app-sidebar .nav-label", "Geist"], ["#app-sidebar [data-recent-chat] button", "Geist"], [".chat-prose p", "Source Serif"], [".chat-prose pre code", "JetBrains"]]) {
      const fonts = await renderedFonts(selector);
      console.log(`font ${selector}: ${fonts.join(", ")}`);
      check(`font dirender ${selector}`, fonts.some((family) => family.includes(expected)), fonts.join(", "));
    }
    const headings = await ev(`getComputedStyle(document.body).fontFamily`);
    console.log(`body font-family: ${headings}`);

    // Baris aktif dan baris yang disorot: dua keadaan yang tidak tertangkap oleh layar diam.
    for (const themeKey of ["light", "dark", "tasku-light"]) {
      await open({ themeKey, hash: `#/chat?c=${ids.code}`, ready: ".chat-prose pre" });
      const row = (id) => `document.querySelector('[data-recent-chat="${id}"]')`;
      const token = (name) => ev(`(() => { const p = document.createElement("div"); document.body.append(p); p.style.color = getComputedStyle(document.documentElement).getPropertyValue("${name}"); const c = getComputedStyle(p).color; p.remove(); return c; })()`);
      const bg = (id) => ev(`getComputedStyle(${row(id)}).backgroundColor`);
      const point = await ev(`(() => { const el = ${row(ids.rail)}; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.x + 24, y: r.y + r.height / 2 }; })()`);
      await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
      const hover = await token("--shell-hover");
      await waitFor(async () => (await bg(ids.rail)) === hover, "warna sorotan", 4_000).catch(() => {});
      check(`${themeKey}: baris disorot = --shell-hover`, (await bg(ids.rail)) === hover, `${await bg(ids.rail)} vs ${hover}`);
      check(`${themeKey}: baris aktif = --shell-selected`, (await bg(ids.code)) === (await token("--shell-selected")), await bg(ids.code));
      await shot(`${themeKey}-hover-1280`);
    }
  }
  if (after) {
    // Kartu rail tema terang: diam vs disorot, dan rail melayang di jendela sempit.
    const openRail = async () => {
      await ev(`document.querySelector('[data-rail-toggle][aria-pressed="false"]')?.click()`);
      await waitFor(() => ev(`!!document.querySelector("[data-session-rail]")`), "session rail", 8_000);
      await waitForStableBox(page, "[data-session-rail]");
      await sleep(600);
    };
    const railColors = () =>
      ev(`(() => {
        const p = document.createElement("div"); document.body.append(p);
        const rgb = (name) => { p.style.color = getComputedStyle(document.documentElement).getPropertyValue(name); return getComputedStyle(p).color; };
        const card = document.querySelector('[data-rail-slot] section');
        const head = card.querySelector("button");
        const out = { shell: rgb("--shell"), selected: rgb("--shell-selected"), card: getComputedStyle(card).backgroundColor, head: getComputedStyle(head).backgroundColor };
        p.remove();
        return out;
      })()`);
    for (const [name, width] of [["rail-hover", 1280], ["rail-floating", 720]]) {
      await open({ themeKey: "light", width, hash: `#/chat?c=${ids.rail}`, ready: ".chat-prose" });
      await openRail();
      if (name === "rail-hover") {
        const point = await ev(`(() => { const r = document.querySelector('[data-rail-slot] section button').getBoundingClientRect(); return { x: r.x + 40, y: r.y + r.height / 2 }; })()`);
        await page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: point.x, y: point.y });
        await sleep(400);
      }
      const colors = await railColors();
      check(`light-${name}: kartu rail = --shell`, colors.card === colors.shell, `${colors.card} vs ${colors.shell}`);
      if (name === "rail-hover") check("light-rail-hover: sorotan = --shell-selected", colors.head === colors.selected, `${colors.head} vs ${colors.selected}`);
      await shot(`light-${name}-${width}`);
    }
  }
  check("tanpa exception renderer", runtimeErrors.length === 0, runtimeErrors.slice(0, 3).join(" | "));
} catch (error) {
  check("skrip selesai", false, error.stack);
} finally {
  writeFileSync(join(outDir, "..", `truncated-${phase}.json`), `${JSON.stringify(truncated, null, 1)}\n`);
  page?.close();
  await killProcessTree(electron);
  try {
    rmSync(dataDir, { recursive: true, force: true, maxRetries: 10, retryDelay: 500 });
  } catch {
    /* backend masih memegang folder sementara */
  }
}
console.log(`${phase}: ${Object.keys(truncated).length} layar, ${failures.length} kegagalan`);
process.exit(failures.length ? 1 : 0);
