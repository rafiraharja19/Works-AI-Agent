/**
 * Uji interaksi G1 (N14b-24 sidebar sesuai mockup, N14b-25 ikon kanal, N14b-36 panah scrollbar) di Electron nyata lewat CDP.
 * Data seed SEMENTARA. Terang/gelap, expanded/rail, 1280 px, skala 125%, lebar 1000 dan 600.
 *
 *   node test/g1-sidebar-interaksi.mjs <label> [uiDir]   (label = sebelum | sesudah; uiDir = hasil `npm run build` di apps/ui)
 *   G1_OUT=<folder> menentukan folder screenshot.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const label = process.argv[2] ?? "sesudah";
const uiDir = process.argv[3];
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-g1-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
// Seed hanya berisi percakapan Desktop: pindahkan beberapa ke kanal lain agar filter dan ikon kanal tampil.
const CHANNELS = ["desktop", "desktop", "desktop", "desktop", "whatsapp", "whatsapp", "telegram", "telegram", "email"];
const pyChannels = [
  "import sqlite3, sys",
  "c = sqlite3.connect(sys.argv[1] + '/works.db')",
  "ids = [r[0] for r in c.execute('select id from conversations order by updated_at desc limit 9')]",
  "for k, ch in zip(ids, sys.argv[2:]): c.execute('update conversations set origin_channel=? where id=?', (ch, k))",
  "c.commit()",
].join("\n");
execFileSync(python, ["-I", "-c", pyChannels, dataDir, ...CHANNELS], { stdio: "inherit" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (uiDir) env.WORKS_UI_DIR = uiDir;
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.G1_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
let page;
async function waitFor(fn, timeout = 20_000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const value = await fn();
      if (value) return value;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
const ev = (expression) => page.evaluate(expression);
const shot = async (name) => writeFileSync(join(outDir, `G1-${label}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));

const MEASURE = `(() => {
  const aside = document.querySelector("aside[data-sidebar-mode]");
  if (!aside) return null;
  const h = (el) => el ? Math.round(el.getBoundingClientRect().height * 100) / 100 : null;
  const fs = (el) => el ? getComputedStyle(el).fontSize : null;
  const nav = [...aside.querySelectorAll("nav a, nav button")].filter((el) => el.querySelector("svg"));
  const row = aside.querySelector("[class*='history-row']");
  const grp = aside.querySelector("[data-channel-group] button");
  const day = aside.querySelector("[data-sidebar-recents] p.font-semibold");
  const logo = aside.querySelector("span[aria-hidden=true].bg-primary");
  const chan = [...aside.querySelectorAll("[data-channel-group]")].map((s) => { const svgs = s.querySelectorAll("button svg"); const svg = svgs[1] ?? null; return { id: s.dataset.channelGroup, w: svg ? svg.getBoundingClientRect().width : null, cls: svg ? String(svg.getAttribute("class")) : null }; });
  return {
    width: Math.round(aside.getBoundingClientRect().width),
    navH: nav.map(h), navFont: nav[0] ? fs(nav[0]) : null,
    rowH: h(row), rowFont: row ? fs(row) : null,
    grpFont: fs(grp), dayFont: fs(day), logo: !!logo, logoText: logo?.textContent ?? null,
    plus: !!aside.querySelector("nav svg.lucide-plus"), pen: !!aside.querySelector("svg.lucide-square-pen"),
    chan,
  };
})()`;

async function suite(theme, mode, { width = 1280, scale = 1 } = {}) {
  const tag = `${theme}-${mode}-${width}${scale !== 1 ? "-x" + scale : ""}`;
  console.log(`\n== ${tag} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: scale, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sidebarRail", ${JSON.stringify(mode === "rail" ? "1" : "0")}), localStorage.removeItem("works.sidebarCollapsed"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("aside[data-sidebar-mode]") && document.readyState === "complete"`));
  await sleep(1200);
  if (mode === "expanded" && width >= 900) await waitFor(() => ev(`!!document.querySelector("[class*='history-row']")`), 8000);
  const m = await ev(MEASURE);
  console.log("  ", JSON.stringify(m));
  await shot(tag);
  return m;
}

async function click(selectorExpr) {
  const rect = await ev(`(() => { const el = ${selectorExpr}; if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
  if (!rect) return false;
  for (const [type, buttons] of [["mouseMoved", 0], ["mousePressed", 1], ["mouseReleased", 0]]) await page.send("Input.dispatchMouseEvent", { type, x: rect.x, y: rect.y, button: type === "mouseMoved" ? "none" : "left", buttons, clickCount: 1 });
  return true;
}
const byText = (sel, text) => `[...document.querySelectorAll(${JSON.stringify(sel)})].find((e) => e.textContent.trim().startsWith(${JSON.stringify(text)}))`;

async function relocated(theme) {
  console.log(`
== pindahan ${theme} ==`);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), localStorage.setItem("works.sidebarRail", "0"), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
  await ev(`location.hash = "#/chat"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.querySelector("aside[data-sidebar-mode]") && document.readyState === "complete"`));
  await sleep(1200);
  check(`${theme}: sidebar tanpa chevron "More chat options"`, await ev(`!document.querySelector("aside [aria-label='More chat options']")`));
  check(`${theme}: New chat hanya ikon +`, await ev(`(() => { const b = ${byText("aside nav button", "New chat")}; return !!b && !!b.querySelector("svg.lucide-plus"); })()`));
  await click(`document.querySelector("[aria-label='Chat actions']")`);
  check(`${theme}: menu ⋯ memuat New incognito chat`, Boolean(await waitFor(() => ev(`!!${byText("[role=menuitem]", "New incognito chat")}`), 5000)));
  await shot(`${theme}-menu-incognito`);
  await click(byText("[role=menuitem]", "New incognito chat"));
  await sleep(600);
  await click(`document.querySelector("[aria-label='Chat actions']")`);
  check(`${theme}: setelah dipilih, menu berlabel Leave incognito chat`, Boolean(await waitFor(() => ev(`!!${byText("[role=menuitem]", "Leave incognito chat")}`), 5000)));
  await click(byText("[role=menuitem]", "Leave incognito chat"));
  await sleep(400);
  await ev(`location.hash = "#/settings?section=data"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete"`));
  await sleep(1500);
  check(`${theme}: Settings › Data memuat kartu Archived chats`, Boolean(await waitFor(() => ev(`!!${byText("section h2, h2", "Archived chats")}`), 8000)));
  await shot(`${theme}-settings-data`);
  await click(byText("button", "Open archived chats"));
  check(`${theme}: dialog Archived chats terbuka dari Settings`, Boolean(await waitFor(() => ev(`!!document.querySelector("[role=dialog]") && /archived/i.test(document.querySelector("[role=dialog]").textContent)`), 8000)));
  await shot(`${theme}-archived-dialog`);
  await key("Escape");
}
async function key(name) {
  await page.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: name, code: name, windowsVirtualKeyCode: 27 });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", key: name, code: name, windowsVirtualKeyCode: 27 });
}

try {
  page = await waitFor(async () => connectPage(port), 60_000);
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => undefined);
  await waitFor(() => ev(`document.readyState === "complete" && !!window.works`), 60_000);
  if (label === "sesudah") {
    for (const theme of ["light", "dark"]) {
      const e = await suite(theme, "expanded");
      check(`${theme} expanded: lebar 280`, e?.width === 280, String(e?.width));
      check(`${theme} expanded: baris navigasi 34 px`, Boolean(e?.navH?.length) && e.navH.includes(34), JSON.stringify(e?.navH));
      check(`${theme} expanded: baris riwayat 30 px teks 13 px`, e?.rowH === 30 && e?.rowFont === "13px", `${e?.rowH}/${e?.rowFont}`);
      check(`${theme} expanded: label grup 12 px`, e?.grpFont === "12px" || e?.dayFont === "12px", `${e?.grpFont}/${e?.dayFont}`);
      check(`${theme} expanded: logo W, ikon +, tanpa SquarePen`, Boolean(e?.logo) && e.logoText === "W" && e.plus && !e.pen);
      check(`${theme} expanded: ikon kanal 14 px icon-sm`, e?.chan.filter((c) => c.w).every((c) => c.w === 14 && c.cls.includes("icon-sm")), JSON.stringify(e?.chan));
      const r = await suite(theme, "rail");
      check(`${theme} rail: lebar 56`, r?.width === 56, String(r?.width));
      check(`${theme} rail: logo W`, Boolean(r?.logo));
    }
    for (const [w, s] of [[1280, 1.25], [1000, 1], [600, 1]]) await suite("light", "expanded", { width: w, scale: s });
    await suite("dark", "expanded", { width: 1000 });
    for (const theme of ["light", "dark"]) await relocated(theme);
  } else {
    for (const theme of ["light", "dark"]) for (const mode of ["expanded", "rail"]) await suite(theme, mode);
  }
  // N14b-36: panah scrollbar (skala 125%)
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1.25, mobile: false });
  await ev(`location.hash = "#/settings?section=models"`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete"`));
  await sleep(1500);
  const sb = await ev(`(() => [...document.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 4 || e.scrollWidth > e.clientWidth + 4).slice(0, 8).map((e) => ({ tag: e.tagName, cls: String(e.className).slice(0, 40), btn: getComputedStyle(e, "::-webkit-scrollbar-button").display, sbw: getComputedStyle(e).scrollbarWidth })))()`);
  console.log("  scrollbar:", JSON.stringify(sb));
  await shot("scrollbar-settings");
} catch (error) {
  check("tidak ada galat skrip", false, String(error?.stack || error));
} finally {
  electron.kill();
}
const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} OK`);
process.exit(failed.length ? 1 : 0);
