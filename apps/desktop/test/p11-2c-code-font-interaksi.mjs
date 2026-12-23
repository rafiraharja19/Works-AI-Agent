/**
 * Uji 11.2c (Code font Combobox) di Electron nyata dengan jendela terlihat: izin local-fonts, daftar font monospace terpasang, memilih font mengubah --font-code, PNG terang+gelap 1280/1712.
 * Data seed SEMENTARA (WORKS_DATA_DIR). Foto: <P112C_OUT>/p11-2c-<P112C_TAG>-<tema>-<keadaan>.png
 *
 *   P112C_TAG=sesudah node test/p11-2c-code-font-interaksi.mjs   (butuh `npm run build` di apps/ui; P112C_UI_DIR = dist lain bila perlu)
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

const dataDir = mkdtempSync(join(tmpdir(), "works-p112c-"));
execFileSync(python, ["-I", join(repoRoot, "services", "agent", "scripts", "manual", "seed_ui_audit.py"), "--data-dir", dataDir], { stdio: "pipe" });
const port = 19000 + Math.floor(Math.random() * 900);
const env = { ...process.env, WORKS_DATA_DIR: dataDir, WORKS_DEBUG_PORT: String(port), WORKS_PYTHON: python, WORKS_UI_DIR: process.env.P112C_UI_DIR ?? join(repoRoot, "apps", "ui", "dist") };
delete env.ELECTRON_RUN_AS_NODE;
const electron = spawn(createRequire(import.meta.url)("electron"), [desktopDir], { env, stdio: "ignore" });

const tag = process.env.P112C_TAG ?? "sesudah";
const outDir = process.env.P112C_OUT ?? join(here, "out", "shots");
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
const shot = async (theme, name) => writeFileSync(join(outDir, `p11-2c-${tag}-${theme}-${name}.png`), Buffer.from((await page.send("Page.captureScreenshot", { format: "png" })).data, "base64"));
const move = (x, y) => page.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", buttons: 0 });
const BUTTONS = `[...document.querySelectorAll("button[data-variant='plain']")].filter((b) => b.getBoundingClientRect().width > 0)`;

try {
  await waitFor(async () => (await listTargets(port)).some((t) => t.url.startsWith("app://works/")), 90_000);
  page = await connectPage(port);
  await page.send("Runtime.enable");
  await page.send("Page.enable");
  await waitFor(() => ev(`typeof window.works === "object" && !!window.works.apiBase`), 60_000);
  const open = `(async () => { const c = document.querySelector('[data-settings-page] [role=combobox][aria-label="Code font"]'); c.scrollIntoView({ block: "center" }); await new Promise((r) => setTimeout(r, 200)); c.click(); await new Promise((r) => setTimeout(r, 800)); return true; })()`;
  const names = `[...document.querySelectorAll("[role=listbox] [role=option]")].map((o) => o.textContent.trim())`;
  check("queryLocalFonts tersedia", await ev(`typeof window.queryLocalFonts === "function"`));
  for (const theme of ["light", "dark"]) {
    console.log(`
== tema ${theme} ==`);
    await ev(`(localStorage.removeItem("works.appearance"), localStorage.setItem("works.theme", ${JSON.stringify(theme)}), window.works.desktop.setTheme(${JSON.stringify(theme)}), location.hash = "#/")`);
    await page.send("Page.reload");
    await waitFor(() => ev(`document.readyState === "complete" && !!document.querySelector("button")`), 30_000);
    await sleep(1500);
    for (const w of [1280, 1712]) {
      await page.send("Emulation.setDeviceMetricsOverride", { width: w, height: 900, deviceScaleFactor: 1, mobile: false });
      await ev(`location.hash = "#/chat"`); await sleep(500);
      await ev(`location.hash = "#/settings?section=appearance"`);
      await waitFor(() => ev(`!!document.querySelector('[data-settings-page] [role=combobox][aria-label="Code font"]')`), 10_000);
      await sleep(1200);
      await ev(open);
      const list = await waitFor(async () => { const n = await ev(names); return n.length > 1 ? n : null; }, 10_000);
      if (!list) console.log("  dbg", JSON.stringify(await ev(`({ exp: document.querySelector('[role=combobox][aria-label="Code font"]')?.getAttribute("aria-expanded"), opts: document.querySelectorAll("[role=option]").length, err: window.__lfErr, focus: document.hasFocus(), qlf: typeof window.queryLocalFonts, txt: document.querySelector('[role=combobox][aria-label="Code font"]')?.textContent })`)), JSON.stringify(await ev(`window.queryLocalFonts().then((f) => f.length).catch((e) => String(e))`)));
      console.log(`  ${theme} ${w}:`, JSON.stringify(list));
      check(`${theme} ${w}: Default di urutan pertama`, list?.[0] === "Default (JetBrains Mono)");
      check(`${theme} ${w}: ada font monospace terpasang (Consolas/Cascadia/Courier)`, !!list?.some((n) => /Consolas|Cascadia|Courier|Lucida Console/.test(n)));
      check(`${theme} ${w}: font proporsional tersaring`, !list?.some((n) => /^(Arial|Segoe UI|Times New Roman|Calibri)$/.test(n)));
      check(`${theme} ${w}: baris opsi berpratinjau font`, await ev(`[...document.querySelectorAll("[role=option] span")].some((s) => /Consolas|Cascadia/.test(s.style.fontFamily))`));
      await shot(theme, `combobox-${w}`);
      if (w === 1280) {
        const pick = list.find((n) => /Consolas/.test(n)) ?? list[1];
        await ev(`[...document.querySelectorAll("[role=option]")].find((o) => o.textContent.trim() === ${JSON.stringify(pick)}).click()`);
        await sleep(500);
        const got = await ev(`({ v: document.documentElement.style.getPropertyValue("--font-code-user"), a: document.documentElement.getAttribute("data-code-font"), f: getComputedStyle(document.documentElement).getPropertyValue("--font-code").trim(), btn: document.querySelector('[role=combobox][aria-label="Code font"]').textContent })`);
        check(`${theme}: memilih ${pick} memasang --font-code-user`, got.v === `"${pick}"` && got.a !== null, JSON.stringify(got));
        check(`${theme}: --font-code memakai font pilihan`, got.f.startsWith(`"${pick}"`), got.f);
        check(`${theme}: tombol menampilkan font pilihan`, got.btn === pick, got.btn);
        await ev(`document.querySelector('[role=combobox][aria-label="Code font"]').click()`); await sleep(500);
        await shot(theme, "terpilih-1280");
        await page.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Escape", code: "Escape" });
        await sleep(300);
        // nilai lama yang tidak terpasang tetap terbaca
        await ev(`(localStorage.setItem("works.appearance", JSON.stringify({ codeFont: "Font Hantu" })), location.reload())`);
        await waitFor(() => ev(`document.readyState === "complete"`), 20_000);
        await sleep(1500);
        await ev(`location.hash = "#/settings?section=appearance"`);
        await waitFor(() => ev(`!!document.querySelector('[data-settings-page] [role=combobox][aria-label="Code font"]')`), 10_000);
        await sleep(1000);
        await ev(open);
        const lama = await ev(names);
        check(`${theme}: nilai lama tak terpasang tampil '(not installed)'`, lama.includes("Font Hantu (not installed)"), JSON.stringify(lama.slice(-2)));
        await ev(`(localStorage.removeItem("works.appearance"), location.reload())`);
        await waitFor(() => ev(`document.readyState === "complete"`), 20_000);
        await sleep(1500);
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
