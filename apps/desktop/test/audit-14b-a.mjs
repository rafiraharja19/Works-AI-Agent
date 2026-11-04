/**
 * Audit retroaktif 14b kelompok A (qf, 10a, S2-7, 10a-R, 10e): pengukuran + tangkapan layar Electron nyata, terang dan gelap, 1280x800.
 * Data seed SEMENTARA (WORKS_DATA_DIR sementara), port debug acak, fokus diemulasi (aman bila ada sesi paralel). Hanya membaca/memotret.
 *   node test/audit-14b-a.mjs <direktori-keluaran>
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
const outDir = process.argv[2] ?? join(here, "out", "audit-a");
mkdirSync(outDir, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
const dataDir = mkdtempSync(join(tmpdir(), "works-audit-a-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });
let page;
const ev = (e) => page.evaluate(e);
const report = {};
const shot = async (n) => writeFileSync(join(outDir, `${n}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
async function waitFor(fn, timeout = 20000) {
  const end = Date.now() + timeout;
  while (Date.now() < end) {
    try {
      const v = await fn();
      if (v) return v;
    } catch {
      /* ulangi */
    }
    await sleep(150);
  }
  return null;
}
async function key(k, { ctrl = false, shift = false, code = k, vk = 0, text } = {}) {
  const modifiers = (ctrl ? 2 : 0) | (shift ? 8 : 0);
  await page.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", modifiers, key: k, code, windowsVirtualKeyCode: vk, text });
  await page.send("Input.dispatchKeyEvent", { type: "keyUp", modifiers, key: k, code, windowsVirtualKeyCode: vk });
}
const mouse = (type, x, y, buttons = 1) => page.send("Input.dispatchMouseEvent", { type, x, y, button: type === "mouseMoved" && !buttons ? "none" : "left", buttons, clickCount: 1 });
const center = (sel) => ev(`(() => { const el = ${sel}; if (!el) return null; el.scrollIntoView?.({ block: "nearest" }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; })()`);
async function click(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await mouse("mousePressed", c.x, c.y);
  await mouse("mouseReleased", c.x, c.y, 0);
  return true;
}
async function hover(sel) {
  const c = await center(sel);
  if (!c) return false;
  await mouse("mouseMoved", c.x, c.y, 0);
  await sleep(350);
  return true;
}
const CONV = `(async () => { const r = await fetch(window.works.apiBase + "/api/conversations?limit=100", { headers: { Authorization: "Bearer " + window.works.token } }); const b = await r.json(); return b.conversations.find((c) => c.title === "Audit · ASCII diagram")?.id; })()`;
async function go(hash) {
  await ev(`location.hash = ${JSON.stringify(hash)}`);
  await page.send("Page.reload");
  await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("main, [data-composer-controls], aside")`));
  await sleep(1200);
}
const PNG = [137, 80, 78, 71, 13, 10, 26, 10, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 0, 1, 0, 0, 0, 1, 8, 6, 0, 0, 0, 31, 21, 196, 137, 0, 0, 0, 13, 73, 68, 65, 84, 120, 156, 99, 248, 255, 255, 63, 0, 5, 254, 2, 254, 167, 53, 129, 132, 0, 0, 0, 0, 73, 69, 78, 68, 174, 66, 96, 130];

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await page.send("Emulation.setFocusEmulationEnabled", { enabled: true });
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60000);
  await page.send("Emulation.setDeviceMetricsOverride", { width: 1280, height: 800, deviceScaleFactor: 1, mobile: false });
  const convId = await ev(CONV);
  report.convId = convId;
  const css = await ev(`fetch(document.querySelector('link[rel=stylesheet]').href).then(r=>r.text())`);
  for (const theme of ["light", "dark"]) {
    const R = (report[theme] = {});
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}))`);
    await go(`#/chat?c=${convId}`);
    await shot(`10a-chat-${theme}`);
    R.chat = await ev(`(() => {
      const grp = document.querySelector("[data-message-time]")?.closest("[class*='group/user-message']"); const u = grp && [...grp.querySelectorAll("div")].find((d) => /rounded-2xl/.test(d.className));
      const cs = u && getComputedStyle(u);
      const bot = document.querySelector(".chat-prose p");
      return {
        userFound: !!u, userBg: cs?.backgroundColor, userRadius: cs?.borderRadius, userW: u && Math.round(u.getBoundingClientRect().width), viewW: window.innerWidth,
        botFont: bot ? getComputedStyle(bot).fontFamily.slice(0, 60) : null, bodyLeadingVar: getComputedStyle(document.documentElement).getPropertyValue("--chat-body-leading"), botLeading: bot ? getComputedStyle(bot).lineHeight + "/" + getComputedStyle(bot).fontSize : null,
        thumbs: document.querySelectorAll('[aria-label*="Good response" i], [aria-label*="Bad response" i], [aria-label*="helpful" i]').length,
        actionLabels: [...document.querySelectorAll("[data-message-actions] button")].map((b) => b.getAttribute("aria-label") || b.textContent.trim()),
        disclaimer: /mistakes/i.test(document.body.innerText), toasts: document.querySelectorAll("[data-sonner-toast]").length,
        aiPill: [...document.querySelectorAll("span")].some((s) => s.textContent.trim() === "Works" && /rounded-full/.test(s.className)),
      };
    })()`);
    await hover(`document.querySelector("[data-message-time]")?.closest("[class*='group/user-message']")`);
    R.userHover = await ev(`[...document.querySelectorAll("button")].filter((b) => /^(Edit|Copy)/i.test(b.getAttribute("aria-label") || "")).map((b) => b.getAttribute("aria-label"))`);
    await shot(`10a-hover-user-${theme}`);
    await hover(`document.querySelector("[data-message-actions]")?.parentElement`);
    await shot(`10a-hover-bot-${theme}`);
    await click(`[...document.querySelectorAll("[data-message-actions] button")].find((b) => /copy/i.test(b.getAttribute("aria-label") || ""))`);
    await sleep(500);
    R.afterCopy = await ev(`({ toasts: document.querySelectorAll("[data-sonner-toast]").length, toaster: !!document.querySelector("[data-sonner-toaster]"), labels: [...document.querySelectorAll("[data-message-actions] button")].map((b) => b.getAttribute("aria-label")) })`);
    await shot(`10e-setelah-salin-${theme}`);
    await click(`document.querySelector("[data-composer-controls] button[aria-label^='Model']")`);
    await sleep(900);
    R.modelMenu = await ev(`(() => { const m = document.querySelector("[role=menu], [role=dialog], [data-radix-popper-content-wrapper]"); return m ? m.innerText.slice(0, 500) : null; })()`);
    await shot(`10a-model-${theme}`);
    await key("Escape", { code: "Escape", vk: 27 });
    await sleep(600);
    await click(`[...document.querySelectorAll("[data-composer-controls] button")].find((b) => /Work mode/.test(b.getAttribute("aria-label") || ""))`);
    await sleep(900);
    R.modeMenu = await ev(`(() => { const m = document.querySelector("[role=menu]"); return m ? m.innerText.slice(0, 400) : null; })()`);
    await shot(`10a-R-mode-${theme}`);
    await key("Escape", { code: "Escape", vk: 27 });
    await sleep(600);
    R.focus = await ev(`(() => { const b = document.querySelector("[data-composer-controls] button"); b.focus(); const cs = getComputedStyle(b); return { outline: cs.outlineStyle + " " + cs.outlineWidth, shadow: cs.boxShadow }; })()`);
    await hover(`[...document.querySelectorAll("[data-composer-controls] button")].find((b) => /Attach/.test(b.getAttribute("aria-label") || ""))`);
    await hover(`[...document.querySelectorAll("button")].find((x) => /hover:scale/.test(x.className) && x.offsetParent)`);
    R.buttonHover = await ev(`(() => { const b = [...document.querySelectorAll("button")].find((x) => /hover:scale/.test(x.className) && x.offsetParent); const cs = getComputedStyle(b); return { transform: cs.transform, shadow: cs.boxShadow.slice(0, 80) }; })()`);
    await go("#/chat");
    for (let i = 0; i < 3; i++) {
      await key("o", { ctrl: true, shift: true, code: "KeyO", vk: 79 });
      await sleep(900);
      if (await ev(`document.querySelectorAll("[data-message-time]").length === 0`)) break;
    }
    await sleep(500);
    await shot(`10a-R-landing-${theme}`);
    R.landing = await ev(`(() => { const c = document.querySelector("[data-composer-controls]"), e = document.querySelector("[data-composer-input]"); const cm = document.querySelector(".composer-shell"); const cs = getComputedStyle(cm); return { editorAbove: e.getBoundingClientRect().bottom <= c.getBoundingClientRect().top + 1, controls: [...c.querySelectorAll("button")].map((b) => b.getAttribute("aria-label") || b.textContent.trim()), composerRadius: cs.borderRadius, composerShadow: cs.boxShadow, composerBorder: cs.borderTopWidth + " " + cs.borderTopColor, composerW: Math.round(cm.getBoundingClientRect().width), disclaimer: /mistakes|dapat keliru/i.test(document.body.innerText) }; })()`);
    await ev(`(() => { const dt = new DataTransfer(); const add = (n, t, b) => dt.items.add(new File([b], n, { type: t })); add("foto.png", "image/png", new Uint8Array(${JSON.stringify(PNG)})); add("laporan.pdf", "application/pdf", new Uint8Array([37, 80, 68, 70])); add("catatan.md", "text/markdown", "# Judul\\nbaris dua\\nbaris tiga\\nbaris empat\\nbaris lima\\nbaris enam\\nbaris tujuh"); add("data.zip", "application/zip", new Uint8Array([80, 75, 3, 4])); document.querySelector("[data-chat-composer]").dispatchEvent(new DragEvent("drop", { dataTransfer: dt, bubbles: true, cancelable: true })); })()`);
    await sleep(1500);
    R.tiles = await ev(`[...document.querySelectorAll("[data-attachment-kind]")].map((t) => { const r = t.getBoundingClientRect(); return { w: Math.round(r.width), h: Math.round(r.height), kind: t.getAttribute("data-attachment-kind"), text: t.innerText.slice(0, 40) }; })`);
    await shot(`10e-lampiran-${theme}`);
    R.chips = await ev(`[...document.querySelectorAll("button.min-h-7, button[aria-pressed]")].map((b) => ({ t: b.textContent.trim(), h: Math.round(b.getBoundingClientRect().height) })).slice(0, 8)`);
    await go("#/settings");
    await sleep(1500);
    R.primaryButtons = await ev(`[...document.querySelectorAll("button")].filter((b) => /bg-primary/.test(b.className) && b.offsetParent).slice(0, 6).map((b) => { const c = getComputedStyle(b); return { t: b.textContent.trim().slice(0, 24), fg: c.color, bg: c.backgroundColor, fs: c.fontSize }; })`);
    await shot(`qf-settings-${theme}`);
    R.tokens = await ev(`(() => { const s = getComputedStyle(document.documentElement); const g = (n) => s.getPropertyValue(n).trim(); return { destructiveText: g("--destructive-text"), destructive: g("--destructive"), bg: g("--bg"), bgElev: g("--bg-elev"), primary: g("--primary"), primaryFg: g("--primary-foreground"), accentGlow: g("--accent-glow") }; })()`);
    R.s27 = [];
    for (let i = 0; i < 8; i++) {
      await go("#/chat");
      await sleep(600);
      R.s27.push(await ev(`({ empty: /No conversations yet/i.test(document.body.innerText), rows: document.querySelectorAll("aside a, aside li").length })`));
    }
    await shot(`s2-7-sidebar-${theme}`);
  }
  report.cssHasAccentGlow = /--accent-glow/.test(css);
  report.cssFocusOutline = (css.match(/:focus-visible[^{]*\{[^}]*\}/g) || []).slice(0, 6);
} catch (e) {
  report.error = e.stack?.split("\n").slice(0, 4).join(" | ");
} finally {
  writeFileSync(join(outDir, "hasil.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  electron.kill();
  process.exit(0);
}
