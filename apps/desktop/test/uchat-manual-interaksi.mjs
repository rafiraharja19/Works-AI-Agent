/**
 * Uji interaksi manual 22U U-chat di Electron nyata lewat CDP, terang dan gelap, 720/1280/1920.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Butuh `npx vite build` di apps/ui; UCHAT_OUT = folder tangkapan layar.
 */
import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { connectPage, listTargets } from "./cdp.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const desktopDir = join(here, "..");
const repoRoot = join(desktopDir, "..", "..");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan");
const dataDir = mkdtempSync(join(tmpdir(), "works-uchat-"));
const manual = join(repoRoot, "services", "agent", "scripts", "manual");
execFileSync(python, ["-I", join(manual, "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
execFileSync(python, ["-I", join(manual, "seed_p9_9a.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
if (env.WORKS_UI_DIR === undefined) env.WORKS_UI_DIR = join(repoRoot, "apps", "ui", "dist");
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok });
  console.log(`  ${ok ? "OK   " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
const outDir = process.env.UCHAT_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
let page;
let theme = "light";
let width = 1280;
async function waitFor(fn, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(200);
  }
  return null;
}
const ev = (e) => page.evaluate(e);
const shot = async (name) => writeFileSync(join(outDir, `${theme}-${width}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
async function clickAt(x, y) {
  await mouse("mouseMoved", x, y, 0);
  await mouse("mousePressed", x, y);
  await mouse("mouseReleased", x, y, 0);
}
const rectOf = (pick) => ev(`(() => { const el = (${pick}); if (!el) return null; el.scrollIntoView({ block: "center" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
const clickEl = async (pick) => {
  const r = await rectOf(pick);
  if (!r) return false;
  await clickAt(r.x, r.y);
  await sleep(400);
  return true;
};
const byLabel = (l) => `document.querySelector('[aria-label="${l}"]')`;
const byText = (sel, re) => `[...document.querySelectorAll('${sel}')].find((e) => ${re}.test(e.textContent.trim()))`;
const key = (k, code, mods = 0) => page.send("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: k.length === 1 ? k.toUpperCase().charCodeAt(0) : 27, modifiers: mods });
const go = async (hash) => {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await sleep(1500);
  await waitFor(() => ev(`document.readyState === "complete" && document.body.innerText.length > 20`));
};
const chrome = () => ev(`({ header: !!document.querySelector("header"), sidebar: !!document.querySelector("aside, nav"), ph: document.querySelector("[data-placeholder]")?.getAttribute("data-placeholder") ?? "" })`);

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await waitFor(() => ev("typeof window.works === 'object' && !!window.works.apiBase"), 90000);
  const convs = await waitFor(() => ev(`fetch(window.works.apiBase + "/api/conversations", { headers: { Authorization: "Bearer " + window.works.token } }).then((r) => r.json())`), 120000);
  if (!convs) console.log("DBG", await ev(`JSON.stringify({ base: window.works.apiBase, tok: !!window.works.token })`), await ev(`fetch(window.works.apiBase + "/health").then((r) => r.status).catch((e) => String(e))`));
  const list = Array.isArray(convs) ? convs : (convs.conversations ?? []);
  const convId = list[0]?.id;
  check("seed punya percakapan", !!convId, String(list.length));
  for (theme of ["light", "dark"]) {
    console.log(`\n== ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", "${theme}"), window.works.desktop.setTheme("${theme}"))`);
    for (width of [720, 1280, 1920]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
      await go("#/chat");
      if (width < 800) await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false }); // sidebar tersembunyi di 720: buka landing di 1280, lalu ciutkan
      await clickEl(`document.querySelector('[aria-label="New chat"]') || ${byText("button, a", "/^New chat$/")}`);
      await waitFor(() => ev(`!!document.querySelector("[data-landing-chips]")`), 5000);
      if (width < 800) {
        await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
        await sleep(800);
      }
      const before = await chrome();
      await shot("landing");
      const chips = await ev(`[...document.querySelectorAll("[data-landing-chips] button")].map((b) => b.textContent)`);
      check(`${theme}/${width}: 4 chip landing`, chips?.length === 4, JSON.stringify(chips));
      if (width === 1280) {
        await clickEl(byText("[data-landing-chips] button", "/Draft an email/"));
        const txt = await ev(`document.querySelector('[role=textbox]')?.textContent ?? document.querySelector("textarea")?.value ?? ""`);
        check(`${theme}: klik chip mengisi composer`, /Draft an email about/.test(txt), txt);
        await shot("landing-chip-terisi");
      }
      await page.send("Page.reload");
      await sleep(1500);
      const after = await chrome();
      check(`${theme}/${width}: header, sidebar, placeholder ada sebelum dan sesudah muat ulang`, before.header && after.header && before.sidebar && after.sidebar && !!before.ph && !!after.ph, after.ph);
    }
    width = 1280;
    await page.send("Emulation.setDeviceMetricsOverride", { width, height: 800, deviceScaleFactor: 1, mobile: false });
    await go(`#/chat?c=${convId}`);
    await waitFor(() => ev(`!!${byLabel("Chat actions")}`));
    await clickEl(byLabel("Chat actions"));
    const items = await ev(`[...document.querySelectorAll('[role^=menuitem]')].map((i) => i.textContent.trim())`);
    const seps = await ev(`document.querySelectorAll('[role=menu] [role=separator]').length`);
    check(`${theme}: menu Chat actions ${items.length} butir, ${seps} pemisah`, items.length >= 10 && seps >= 3, items.join(" | "));
    await shot("menu-chat-actions");
    await clickEl(byText("[role=menuitem]", "/^Export/"));
    await waitFor(() => ev(`!!document.querySelector('[role=dialog]')`));
    const d1 = await ev(`document.querySelector('[role=dialog]').innerText`);
    check(`${theme}: ekspor terlipat, bawaan seluruh chat`, /Whole chat/.test(d1) && !(await ev(`!!document.querySelector('[role=dialog] input[type=number]')`)));
    await shot("ekspor-terlipat");
    await clickEl(byText("[role=dialog] button", "/Choose a range/"));
    check(`${theme}: Choose a range membuka dua kolom`, (await ev(`document.querySelectorAll('[role=dialog] input[type=number]').length`)) === 2);
    await shot("ekspor-rentang");
    await key("Escape", "Escape");
    await sleep(500);
    if (!(await ev(`!!document.querySelector("[data-session-rail]")`))) await clickEl(`document.querySelector("[data-rail-toggle]")`);
    await sleep(800);
    const rail = await ev(`[...document.querySelectorAll("[data-session-rail] section")].map((s) => s.getAttribute("aria-label") + ": " + (s.querySelector("button")?.innerText ?? "").replace(/\\n/g, " · "))`);
    check(`${theme}: rail tampil`, rail.length > 0, rail.join(" | "));
    check(`${theme}: rail tanpa "Auto · Auto"`, !rail.some((r) => /Auto\s*·\s*Auto/.test(r)));
    await shot("rail");
    await clickEl(`document.querySelector('[data-session-rail] section[aria-label="Context"] button')`);
    await shot("rail-context");
    await key("k", "KeyK", 2);
    await sleep(700);
    const modal = await ev(`(() => { const d = document.querySelector('[role=dialog]'); return d ? { modal: d.getAttribute("aria-modal"), ph: d.querySelector("input")?.placeholder } : null; })()`);
    check(`${theme}: modal Search`, modal?.modal === "true" && modal?.ph === "Search chats and memories…", JSON.stringify(modal));
    await shot("modal-search");
    await key("Escape", "Escape");
    await sleep(400);
    const badge = await ev(`document.querySelector("[data-mode-badge]")?.textContent ?? null`);
    check(`${theme}: lencana mode (manual = tidak ada)`, badge === null || /Plan|Auto/.test(badge), String(badge));
    await shot("toolbar");
  }
} catch (e) {
  console.log("GALAT", e);
  results.push({ name: "skrip", ok: false });
} finally {
  const failed = results.filter((r) => !r.ok).length;
  console.log(`\n${results.length - failed}/${results.length} lulus`);
  try {
    electron.kill();
  } catch {
    /* sudah mati */
  }
  process.exit(failed ? 1 : 0);
}
