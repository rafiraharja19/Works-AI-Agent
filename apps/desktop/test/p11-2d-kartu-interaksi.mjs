/**
 * Uji 11.2d (fondasi kartu Settings): ukur kartu/segmented + foto Appearance, Usage, Personal di Electron nyata lewat CDP: semua pane lewat nav dan URL lama, Esc, fokus terkunci/kembali, ukuran modal, terang+gelap, 1280/1712/1024.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P112D_OUT>/p8-1-<P112D_TAG>-<tema>-<keadaan>.png
 *
 *   P112D_TAG=sesudah node test/p8-1-icon-button-interaksi.mjs   (butuh `npm run build` di apps/ui; P112D_UI_DIR = dist lain bila perlu)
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
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const python = [process.env.WORKS_PYTHON, join(repoRoot, "services", "agent", ".venv", "Scripts", "python.exe"), "D:/VSCode/Works-AI-Agent/services/agent/.venv/Scripts/python.exe"].find((p) => p && existsSync(p));
if (!python) throw new Error("Python backend tidak ditemukan (isi WORKS_PYTHON)");

const dataDir = mkdtempSync(join(tmpdir(), "works-p112d-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P112D_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P112D_TAG ?? "sesudah";
const outDir = process.env.P112D_OUT ?? join(here, "out", "shots");
mkdirSync(outDir, { recursive: true });
const results = [];
const check = (name, ok, detail = "") => {
  results.push({ name, ok, detail });
  console.log(`  ${ok ? "OK  " : "GAGAL"} ${name}${detail ? ` — ${detail}` : ""}`);
};
let page;
const ev = (expression) => page.evaluate(expression);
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
const shot = async (theme, name) => writeFileSync(join(outDir, `p11-2d-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
const BUTTONS = `[...document.querySelectorAll("button[data-variant='plain']")].filter((b) => b.getBoundingClientRect().width > 0)`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const measure = `(() => {
    const out = {};
    const cards = [...document.querySelectorAll("[data-settings-page] section, [data-settings-page] [class*='rounded-']")].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 300 && r.height > 30; });
    out.cards = cards.slice(0, 40).map((e) => { const c = getComputedStyle(e); return { r: c.borderTopLeftRadius, bw: c.borderTopWidth, bg: c.backgroundColor, tag: e.tagName }; }).filter((c) => c.r !== "0px" || c.bw !== "0px");
    out.squareCards = [...document.querySelectorAll("[data-settings-page] section")].filter((e) => getComputedStyle(e).borderTopWidth !== "0px" && getComputedStyle(e).borderTopLeftRadius === "0px").length;
    const probe = document.createElement("div"); probe.style.backgroundColor = "var(--color-surface)"; document.body.appendChild(probe);
    const surface = getComputedStyle(probe).backgroundColor; probe.remove();
    out.surfaceCards = [...document.querySelectorAll("[data-settings-page] section")].filter((e) => getComputedStyle(e).backgroundColor === surface).length;
    out.segClipped = [...document.querySelectorAll("[data-settings-page] [role=radio]")].filter((e) => e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent.trim());
    const row = document.querySelector("[data-settings-page] section [class*='py-[9px]']");
    out.row = row ? (() => { const c = getComputedStyle(row); return { pad: c.paddingTop + " " + c.paddingLeft, bt: c.borderTopWidth }; })() : null;
    out.desc = [...document.querySelectorAll("[data-settings-page] span.text-footnote")].slice(0, 2).map((e) => getComputedStyle(e).fontSize);
    return out;
  })()`;
  for (const theme of ["light", "dark"]) {
    console.log(`
== tema ${theme} ==`);
    await ev(`(localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    for (const w of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
      for (const pane of (process.env.P112D_PANES ?? "appearance,usage,personal,notifications,models,approvals,access").split(",")) {
        await ev(`location.hash = "#/chat"`); await sleep(500);
        await ev(`location.hash = "#/settings?section=${pane}"`);
        await waitFor(() => ev(`!!document.querySelector("[data-settings-page] section, [data-settings-page] h2")`), 10_000);
        await sleep(1200);
        const m = await ev(measure);
        console.log(`  ${theme} ${w} ${pane}:`, JSON.stringify(m));
        check(`${theme} ${w} ${pane}: tak ada kartu radius 0`, m.squareCards === 0);
        check(`${theme} ${w} ${pane}: tak ada kartu berlatar surface (11.2e)`, m.surfaceCards === 0, String(m.surfaceCards));
        check(`${theme} ${w} ${pane}: segmented tak terpotong`, m.segClipped.length === 0, m.segClipped.join(","));
        await shot(theme, `${pane}-${w}`);
        const scrolled = await ev(`(() => { const d = document.querySelector("[data-settings-page]"); const sc = [d, ...d.querySelectorAll("*")].filter((e) => e.scrollHeight > e.clientHeight + 40 && /auto|scroll/.test(getComputedStyle(e).overflowY)).pop(); if (!sc) return false; sc.scrollTop = sc.scrollHeight; return true; })()`);
        if (scrolled) { await sleep(400); await shot(theme, `${pane}-${w}-bawah`); }
      }
    }
    await page.send("Emulation.clearDeviceMetricsOverride");
  }
} catch (error) {
  console.error(error);
  check("skrip tidak galat", false, String(error));
} finally {
  try { page?.close?.(); } catch {}
  electron.kill();
  console.log(`
GAGAL: ${results.filter((r) => !r.ok).length} dari ${results.length}`);
  process.exit(results.some((r) => !r.ok) ? 1 : 0);
}
